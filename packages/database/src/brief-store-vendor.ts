import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Drizzle from "@alchemy.run/drizzle";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { Effect, Layer, Schema } from "effect";

import {
  BriefClientRowSchema,
  BriefItemRowSchema,
  BriefMarkRowSchema,
  BriefRunRowSchema,
  BriefSnapshotSchema,
  StoredSourcesSchema,
} from "./brief-model.js";
import { briefFailure } from "./brief-store.js";
import type {
  BriefClientRow,
  BriefItemRow,
  BriefMarkRow,
  BriefRunRow,
} from "./brief-model.js";
import { briefStoreLayer } from "./brief-store.js";
import { DatabaseError } from "./model.js";
import type { DatabaseOperation } from "./model.js";
import {
  BriefClients,
  BriefItems,
  BriefMarks,
  BriefRuns,
} from "./schema/d1.js";
import type { DatabaseVendorResource } from "./vendor.js";

const sourcesOf = Schema.encodeSync(StoredSourcesSchema);

const runValues = (run: BriefRunRow) => ({
  clearedCount: run.clearedCount,
  clearedSummary: run.clearedSummary,
  id: run.id,
  publishedAt: run.publishedAt,
  slot: run.slot,
  sourcesJson: sourcesOf(run.sources),
  windowEnd: run.windowEnd,
  windowStart: run.windowStart,
});

const itemValues = (runId: string, item: BriefItemRow) => ({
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

const markValues = (mark: BriefMarkRow) => ({
  account: mark.account,
  deferUntil: mark.deferUntil,
  itemId: mark.itemId,
  kind: mark.kind,
  syncError: mark.syncError,
  syncState: mark.syncState,
  updatedAt: mark.updatedAt,
});

const clientValues = (client: BriefClientRow) => ({
  checkedSummary: client.checkedSummary,
  name: client.name,
  position: client.position,
  slug: client.slug,
});

export const BriefStoreLayer = (vendor: DatabaseVendorResource) =>
  Layer.unwrap(
    Effect.gen(function* buildD1BriefStore() {
      const client = yield* Cloudflare.D1.QueryDatabase(vendor.database);

      const db = yield* Drizzle.D1(client);

      const write = <A, E>(
        operation: DatabaseOperation,
        run: Effect.Effect<A, E>
      ) =>
        run.pipe(
          Effect.mapError((cause) => new DatabaseError({ cause, operation })),
          Effect.provide(RuntimeContext.RuntimeContext.phantom)
        );

      return briefStoreLayer({
        clearMark: (itemId) =>
          Effect.gen(function* clearOneMark() {
            yield* write(
              "record",
              db
                .delete(BriefMarks)
                .where(
                  and(
                    eq(BriefMarks.itemId, itemId),
                    or(
                      isNull(BriefMarks.syncState),
                      eq(BriefMarks.syncState, "failed")
                    )
                  )
                )
            );

            const remaining = yield* write(
              "record",
              db
                .select({ itemId: BriefMarks.itemId })
                .from(BriefMarks)
                .where(eq(BriefMarks.itemId, itemId))
            );

            return remaining.length === 0;
          }),
        getLatest: Effect.gen(function* latest() {
          const runRows = yield* write(
            "listRecent",
            db
              .select()
              .from(BriefRuns)
              .orderBy(desc(BriefRuns.publishedAt), desc(BriefRuns.id))
              .limit(1)
          );

          const [runRow = undefined] = runRows;

          const run =
            runRow === undefined
              ? null
              : yield* Schema.decodeEffect(BriefRunRowSchema)({
                  clearedCount: runRow.clearedCount,
                  clearedSummary: runRow.clearedSummary,
                  id: runRow.id,
                  publishedAt: runRow.publishedAt,
                  slot: runRow.slot,
                  sources: Schema.decodeSync(StoredSourcesSchema)(
                    runRow.sourcesJson
                  ),
                  windowEnd: runRow.windowEnd,
                  windowStart: runRow.windowStart,
                }).pipe(Effect.mapError(briefFailure("listRecent")));

          const items = yield* write(
            "listRecent",
            db.select().from(BriefItems).orderBy(BriefItems.position)
          ).pipe(
            Effect.flatMap(
              Schema.decodeEffect(Schema.Array(BriefItemRowSchema))
            ),
            Effect.mapError(briefFailure("listRecent"))
          );

          const marks = yield* write(
            "listRecent",
            db.select().from(BriefMarks)
          ).pipe(
            Effect.flatMap(
              Schema.decodeEffect(Schema.Array(BriefMarkRowSchema))
            ),
            Effect.mapError(briefFailure("listRecent"))
          );

          const clients = yield* write(
            "listRecent",
            db.select().from(BriefClients).orderBy(BriefClients.position)
          ).pipe(
            Effect.flatMap(
              Schema.decodeEffect(Schema.Array(BriefClientRowSchema))
            ),
            Effect.mapError(briefFailure("listRecent"))
          );

          return yield* Schema.decodeEffect(BriefSnapshotSchema)({
            clients,
            items,
            marks,
            run,
          }).pipe(Effect.mapError(briefFailure("listRecent")));
        }),
        publishRun: (run, items) =>
          Effect.gen(function* publish() {
            yield* write(
              "record",
              db
                .insert(BriefRuns)
                .values(runValues(run))
                .onConflictDoUpdate({
                  set: runValues(run),
                  target: BriefRuns.id,
                })
            );

            yield* write(
              "record",
              db.delete(BriefItems).where(eq(BriefItems.runId, run.id))
            );

            if (items.length > 0) {
              yield* write(
                "record",
                db
                  .insert(BriefItems)
                  .values(items.map((item) => itemValues(run.id, item)))
              );
            }

            return { itemCount: items.length, runId: run.id };
          }),
        setMark: (mark) =>
          write(
            "record",
            db
              .insert(BriefMarks)
              .values(markValues(mark))
              .onConflictDoUpdate({
                set: markValues(mark),
                target: BriefMarks.itemId,
              })
          ).pipe(Effect.asVoid),
        upsertClients: (clients) =>
          clients.length === 0
            ? Effect.succeed(0)
            : write(
                "record",
                db
                  .insert(BriefClients)
                  .values(clients.map(clientValues))
                  .onConflictDoUpdate({
                    set: {
                      checkedSummary: BriefClients.checkedSummary,
                      name: BriefClients.name,
                      position: BriefClients.position,
                    },
                    target: BriefClients.slug,
                  })
              ).pipe(Effect.map(() => clients.length)),
      });
    })
  );
