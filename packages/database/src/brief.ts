import type { D1Database } from "@cloudflare/workers-types";
import type { BriefPort } from "@triage-web/core";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { Effect, Layer, Schema } from "effect";

import {
  BriefClientRowSchema,
  BriefItemRowSchema,
  BriefMarkRowSchema,
  BriefRunRowSchema,
  StoredSourcesSchema,
} from "./brief-model.js";
import { briefPortLayer } from "./brief-port.js";
import {
  archiveSyncValues,
  briefFailure,
  briefStoreLayer,
  clearableMark,
  decodeMarkRows,
  queuedArchiveOrder,
  queuedMailArchive,
  syncableArchive,
} from "./brief-store.js";
import type { DatabaseOperation } from "./model.js";
import {
  BriefClients,
  BriefItems,
  BriefMarks,
  BriefRuns,
} from "./schema/d1.js";

export const briefD1Layer = (database: D1Database): Layer.Layer<BriefPort> => {
  const d1 = drizzle(database);

  const write = <A>(
    operation: DatabaseOperation,
    query: (db: DrizzleD1Database) => PromiseLike<A>
  ) =>
    Effect.tryPromise({
      catch: briefFailure(operation),
      try: () => Promise.resolve(query(d1)),
    });

  const store = briefStoreLayer({
    clearMark: (itemId) =>
      Effect.gen(function* clearMark() {
        yield* write("record", (db) =>
          db.delete(BriefMarks).where(clearableMark(itemId))
        );

        const remaining = yield* write("record", (db) =>
          db.select().from(BriefMarks).where(eq(BriefMarks.itemId, itemId))
        );

        return remaining.length === 0;
      }),
    getLatest: Effect.gen(function* latest() {
      const [runRow] = yield* write("listRecent", (db) =>
        db
          .select()
          .from(BriefRuns)
          .orderBy(desc(BriefRuns.publishedAt), desc(BriefRuns.id))
          .limit(1)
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
          : yield* write("listRecent", (db) =>
              db
                .select()
                .from(BriefItems)
                .where(eq(BriefItems.runId, run.id))
                .orderBy(BriefItems.position)
            ).pipe(
              Effect.flatMap(
                Schema.decodeUnknownEffect(Schema.Array(BriefItemRowSchema))
              ),
              Effect.mapError(briefFailure("listRecent"))
            );

      const marks = yield* write("listRecent", (db) =>
        db.select().from(BriefMarks)
      ).pipe(
        Effect.flatMap(
          Schema.decodeUnknownEffect(Schema.Array(BriefMarkRowSchema))
        ),
        Effect.mapError(briefFailure("listRecent"))
      );

      const clients = yield* write("listRecent", (db) =>
        db.select().from(BriefClients).orderBy(BriefClients.position)
      ).pipe(
        Effect.flatMap(
          Schema.decodeUnknownEffect(Schema.Array(BriefClientRowSchema))
        ),
        Effect.mapError(briefFailure("listRecent"))
      );

      return { clients, items, marks, run };
    }),
    listQueuedArchives: write("listRecent", (db) =>
      db
        .select()
        .from(BriefMarks)
        .where(queuedMailArchive)
        .orderBy(...queuedArchiveOrder)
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

        yield* write("record", (db) =>
          db.batch([
            db
              .insert(BriefRuns)
              .values(row)
              .onConflictDoUpdate({ set: row, target: BriefRuns.id }),
            db.delete(BriefItems).where(eq(BriefItems.runId, run.id)),
            ...items.map((item) =>
              db.insert(BriefItems).values({ ...item, runId: run.id })
            ),
          ])
        );

        return { itemCount: items.length, runId: run.id };
      }),
    recordArchiveSync: (sync) =>
      write("record", (db) =>
        db
          .update(BriefMarks)
          .set(archiveSyncValues(sync))
          .where(syncableArchive(sync.itemId))
          .returning({ itemId: BriefMarks.itemId })
      ).pipe(Effect.map((rows) => rows.length > 0)),
    setMark: (mark) =>
      write("record", (db) =>
        db
          .insert(BriefMarks)
          .values(mark)
          .onConflictDoUpdate({ set: mark, target: BriefMarks.itemId })
      ).pipe(Effect.asVoid),
    upsertClients: (clients) => {
      const [first, ...rest] = clients;

      return first === undefined
        ? Effect.succeed(0)
        : write("record", (db) =>
            db.batch([
              db.insert(BriefClients).values(first).onConflictDoUpdate({
                set: first,
                target: BriefClients.slug,
              }),
              ...rest.map((client) =>
                db.insert(BriefClients).values(client).onConflictDoUpdate({
                  set: client,
                  target: BriefClients.slug,
                })
              ),
            ])
          ).pipe(Effect.as(clients.length));
    },
  });

  return briefPortLayer.pipe(Layer.provide(store));
};
