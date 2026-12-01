import { and, desc, eq, isNull, or } from "drizzle-orm";
import type { SQLJsDatabase } from "drizzle-orm/sql-js";
import { Context, Effect, Layer, Schema } from "effect";

import {
  BriefClientRowSchema,
  BriefItemRowSchema,
  BriefMarkRowSchema,
  BriefRunRowSchema,
  BriefSnapshotSchema,
  StoredSourcesSchema,
} from "./brief-model.js";
import type {
  BriefClientRow,
  BriefItemRow,
  BriefMarkRow,
  BriefRunRow,
  BriefSnapshot,
  PublishedBrief,
} from "./brief-model.js";
import { DatabaseError } from "./model.js";
import type { DatabaseOperation } from "./model.js";
import {
  BriefClients,
  BriefItems,
  BriefMarks,
  BriefRuns,
} from "./schema/d1.js";

export interface BriefStoreOperations {
  readonly clearMark: (itemId: string) => Effect.Effect<boolean, DatabaseError>;
  readonly getLatest: Effect.Effect<BriefSnapshot, DatabaseError>;
  readonly publishRun: (
    run: BriefRunRow,
    items: readonly BriefItemRow[]
  ) => Effect.Effect<PublishedBrief, DatabaseError>;
  readonly setMark: (mark: BriefMarkRow) => Effect.Effect<void, DatabaseError>;
  readonly upsertClients: (
    clients: readonly BriefClientRow[]
  ) => Effect.Effect<number, DatabaseError>;
}

export class BriefStore extends Context.Service<
  BriefStore,
  BriefStoreOperations
>()("@triage-web/database/BriefStore") {}

export const briefFailure = (operation: DatabaseOperation) => () =>
  new DatabaseError({ cause: new Error("brief storage failed"), operation });

export const SOURCES = Schema.encodeSync(StoredSourcesSchema);

export const runRowOf = (run: BriefRunRow) => ({
  clearedCount: run.clearedCount,
  clearedSummary: run.clearedSummary,
  id: run.id,
  publishedAt: run.publishedAt,
  slot: run.slot,
  sourcesJson: SOURCES(run.sources),
  windowEnd: run.windowEnd,
  windowStart: run.windowStart,
});

export const itemRowOf = (runId: string, item: BriefItemRow) => ({
  account: item.account,
  badge: item.badge,
  clientSlug: item.clientSlug,
  detail: item.detail,
  headline: item.headline,
  id: item.id,
  occurredAt: item.occurredAt,
  position: item.position,
  runId,
  section: item.section,
  source: item.source,
  url: item.url,
});

export const markRowOf = (mark: BriefMarkRow) => ({
  account: mark.account,
  deferUntil: mark.deferUntil,
  itemId: mark.itemId,
  kind: mark.kind,
  syncError: mark.syncError,
  syncState: mark.syncState,
  updatedAt: mark.updatedAt,
});

export const clientRowOf = (client: BriefClientRow) => ({
  checkedSummary: client.checkedSummary,
  name: client.name,
  position: client.position,
  slug: client.slug,
});

export const makeDrizzleBriefStore = (
  db: SQLJsDatabase
): BriefStoreOperations => {
  const write = <A>(
    operation: DatabaseOperation,
    run: () => A
  ): Effect.Effect<A, DatabaseError> =>
    Effect.try({ catch: briefFailure(operation), try: run });

  const publishRun = (run: BriefRunRow, items: readonly BriefItemRow[]) =>
    Effect.gen(function* publish() {
      yield* write("record", () => {
        db.insert(BriefRuns)
          .values(runRowOf(run))
          .onConflictDoUpdate({
            set: runRowOf(run),
            target: BriefRuns.id,
          })
          .run();
      });

      yield* write("record", () => {
        db.delete(BriefItems).where(eq(BriefItems.runId, run.id)).run();
      });

      if (items.length > 0) {
        yield* write("record", () => {
          db.insert(BriefItems)
            .values(items.map((item) => itemRowOf(run.id, item)))
            .run();
        });
      }

      return {
        itemCount: items.length,
        runId: run.id,
      };
    });

  const getLatest = Effect.gen(function* latest() {
    const [runRow = undefined] = yield* write("listRecent", () =>
      db
        .select()
        .from(BriefRuns)
        .orderBy(desc(BriefRuns.publishedAt), desc(BriefRuns.id))
        .limit(1)
        .all()
    );

    const run =
      runRow === undefined
        ? null
        : yield* Schema.decodeUnknownEffect(BriefRunRowSchema)({
            clearedCount: runRow.clearedCount,
            clearedSummary: runRow.clearedSummary,
            id: runRow.id,
            publishedAt: runRow.publishedAt,
            slot: runRow.slot,
            sources: runRow.sourcesJson,
            windowEnd: runRow.windowEnd,
            windowStart: runRow.windowStart,
          }).pipe(Effect.mapError(briefFailure("listRecent")));

    const items = yield* Schema.decodeUnknownEffect(
      Schema.Array(BriefItemRowSchema)
    )(
      yield* write("listRecent", () =>
        db.select().from(BriefItems).orderBy(BriefItems.position).all()
      )
    ).pipe(Effect.mapError(briefFailure("listRecent")));

    const marks = yield* Schema.decodeUnknownEffect(
      Schema.Array(BriefMarkRowSchema)
    )(
      yield* write("listRecent", () => db.select().from(BriefMarks).all())
    ).pipe(Effect.mapError(briefFailure("listRecent")));

    const clients = yield* Schema.decodeUnknownEffect(
      Schema.Array(BriefClientRowSchema)
    )(
      yield* write("listRecent", () =>
        db.select().from(BriefClients).orderBy(BriefClients.position).all()
      )
    ).pipe(Effect.mapError(briefFailure("listRecent")));

    return yield* Schema.decodeUnknownEffect(BriefSnapshotSchema)({
      clients,
      items,
      marks,
      run,
    }).pipe(Effect.mapError(briefFailure("listRecent")));
  });

  const setMark = (mark: BriefMarkRow) =>
    write("record", () => {
      db.insert(BriefMarks)
        .values(markRowOf(mark))
        .onConflictDoUpdate({
          set: markRowOf(mark),
          target: BriefMarks.itemId,
        })
        .run();
    });

  const clearMark = (itemId: string) =>
    Effect.gen(function* clearOneMark() {
      yield* write("record", () => {
        db.delete(BriefMarks)
          .where(
            and(
              eq(BriefMarks.itemId, itemId),
              or(
                isNull(BriefMarks.syncState),
                eq(BriefMarks.syncState, "failed")
              )
            )
          )
          .run();
      });

      const remaining = yield* write("record", () =>
        db
          .select({ itemId: BriefMarks.itemId })
          .from(BriefMarks)
          .where(eq(BriefMarks.itemId, itemId))
          .all()
      );

      return remaining.length === 0;
    });

  const upsertClients = (clients: readonly BriefClientRow[]) =>
    Effect.suspend(() =>
      clients.length === 0
        ? Effect.succeed(0)
        : write("record", () => {
            db.insert(BriefClients)
              .values(clients.map(clientRowOf))
              .onConflictDoUpdate({
                set: {
                  checkedSummary: BriefClients.checkedSummary,
                  name: BriefClients.name,
                  position: BriefClients.position,
                },
                target: BriefClients.slug,
              })
              .run();
          }).pipe(Effect.map(() => clients.length))
    );

  return {
    clearMark,
    getLatest,
    publishRun,
    setMark,
    upsertClients,
  };
};

export const briefStoreLayer = (operations: BriefStoreOperations) =>
  Layer.succeed(BriefStore, operations);
