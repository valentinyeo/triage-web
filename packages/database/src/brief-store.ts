import type { BriefArchiveSync } from "@triage-web/core";
import {
  and,
  asc,
  desc,
  eq,
  isNotNull,
  isNull,
  like,
  ne,
  notLike,
  or,
} from "drizzle-orm";
import type { SQLJsDatabase } from "drizzle-orm/sql-js";
import { Context, Effect, Layer, Schema } from "effect";

import {
  BriefClientRowSchema,
  BriefItemRowSchema,
  BriefMarkRowSchema,
  BriefRunRowSchema,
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
  readonly listQueuedArchives: Effect.Effect<
    readonly BriefMarkRow[],
    DatabaseError
  >;
  readonly publishRun: (
    run: BriefRunRow,
    items: readonly BriefItemRow[]
  ) => Effect.Effect<PublishedBrief, DatabaseError>;
  readonly recordArchiveSync: (
    sync: BriefArchiveSync
  ) => Effect.Effect<boolean, DatabaseError>;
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
  new DatabaseError({ cause: "brief_storage_failed", operation });

export const clearableMark = (itemId: string) =>
  and(
    eq(BriefMarks.itemId, itemId),
    or(
      ne(BriefMarks.kind, "archive"),
      isNull(BriefMarks.syncState),
      ne(BriefMarks.syncState, "synced"),
      notLike(BriefMarks.itemId, "mail:%"),
      isNull(BriefMarks.account),
      eq(BriefMarks.account, "")
    )
  );

export const queuedMailArchive = and(
  eq(BriefMarks.kind, "archive"),
  eq(BriefMarks.syncState, "queued"),
  like(BriefMarks.itemId, "mail:%"),
  isNotNull(BriefMarks.account),
  ne(BriefMarks.account, "")
);

export const queuedArchiveOrder = [
  asc(BriefMarks.updatedAt),
  asc(BriefMarks.itemId),
];

export const syncableArchive = (sync: BriefArchiveSync) =>
  and(
    eq(BriefMarks.itemId, sync.itemId),
    eq(BriefMarks.kind, "archive"),
    eq(BriefMarks.syncState, "queued"),
    sync.expectedUpdatedAt === undefined
      ? undefined
      : eq(BriefMarks.updatedAt, sync.expectedUpdatedAt)
  );

export const archiveSyncValues = (sync: BriefArchiveSync) => ({
  syncError: sync.syncError,
  syncState: sync.syncState,
  updatedAt: sync.updatedAt,
});

export const decodeMarkRows = Schema.decodeUnknownEffect(
  Schema.Array(BriefMarkRowSchema)
);

const write = <A>(operation: DatabaseOperation, run: () => A) =>
  Effect.try({ catch: briefFailure(operation), try: run });

export const makeDrizzleBriefStore = (
  db: SQLJsDatabase
): BriefStoreOperations => ({
  clearMark: (itemId) =>
    write("record", () => {
      db.delete(BriefMarks).where(clearableMark(itemId)).run();

      return (
        db.select().from(BriefMarks).where(eq(BriefMarks.itemId, itemId)).all()
          .length === 0
      );
    }),
  getLatest: Effect.gen(function* latest() {
    const [runRow] = yield* write("listRecent", () =>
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
            ...runRow,
            sources: yield* Schema.decodeEffect(StoredSourcesSchema)(
              runRow.sourcesJson
            ).pipe(Effect.mapError(briefFailure("listRecent"))),
          }).pipe(Effect.mapError(briefFailure("listRecent")));

    const items =
      run === null
        ? []
        : yield* write("listRecent", () =>
            db
              .select()
              .from(BriefItems)
              .where(eq(BriefItems.runId, run.id))
              .orderBy(BriefItems.position)
              .all()
          ).pipe(
            Effect.flatMap(
              Schema.decodeUnknownEffect(Schema.Array(BriefItemRowSchema))
            ),
            Effect.mapError(briefFailure("listRecent"))
          );

    const marks = yield* write("listRecent", () =>
      db.select().from(BriefMarks).all()
    ).pipe(
      Effect.flatMap(
        Schema.decodeUnknownEffect(Schema.Array(BriefMarkRowSchema))
      ),
      Effect.mapError(briefFailure("listRecent"))
    );

    const clients = yield* write("listRecent", () =>
      db.select().from(BriefClients).orderBy(BriefClients.position).all()
    ).pipe(
      Effect.flatMap(
        Schema.decodeUnknownEffect(Schema.Array(BriefClientRowSchema))
      ),
      Effect.mapError(briefFailure("listRecent"))
    );

    return { clients, items, marks, run };
  }),
  listQueuedArchives: write("listRecent", () =>
    db
      .select()
      .from(BriefMarks)
      .where(queuedMailArchive)
      .orderBy(...queuedArchiveOrder)
      .all()
  ).pipe(
    Effect.flatMap(decodeMarkRows),
    Effect.mapError(briefFailure("listRecent"))
  ),
  publishRun: (run, items) =>
    Effect.gen(function* publish() {
      const sourcesJson = yield* Schema.encodeEffect(StoredSourcesSchema)(
        run.sources
      ).pipe(Effect.mapError(briefFailure("record")));

      const row = {
        clearedCount: run.clearedCount,
        clearedSummary: run.clearedSummary,
        id: run.id,
        publishedAt: run.publishedAt,
        slot: run.slot,
        sourcesJson,
        windowEnd: run.windowEnd,
        windowStart: run.windowStart,
      };

      return yield* write("record", () =>
        db.transaction((tx) => {
          tx.insert(BriefRuns)
            .values(row)
            .onConflictDoUpdate({ set: row, target: BriefRuns.id })
            .run();
          tx.delete(BriefItems).where(eq(BriefItems.runId, run.id)).run();

          if (items.length > 0) {
            tx.insert(BriefItems)
              .values(items.map((item) => ({ ...item, runId: run.id })))
              .run();
          }

          return { itemCount: items.length, runId: run.id };
        })
      );
    }),
  recordArchiveSync: (sync) =>
    write(
      "record",
      () =>
        db
          .update(BriefMarks)
          .set(archiveSyncValues(sync))
          .where(syncableArchive(sync))
          .returning({ itemId: BriefMarks.itemId })
          .all().length > 0
    ),
  setMark: (mark) =>
    write("record", () => {
      db.insert(BriefMarks)
        .values(mark)
        .onConflictDoUpdate({ set: mark, target: BriefMarks.itemId })
        .run();
    }),
  upsertClients: (clients) =>
    write("record", () =>
      db.transaction((tx) => {
        for (const client of clients) {
          tx.insert(BriefClients)
            .values(client)
            .onConflictDoUpdate({ set: client, target: BriefClients.slug })
            .run();
        }

        return clients.length;
      })
    ),
});

export const briefStoreLayer = (operations: BriefStoreOperations) =>
  Layer.succeed(BriefStore, operations);
