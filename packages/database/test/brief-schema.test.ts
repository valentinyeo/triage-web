import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/sql-js";
import { Effect, Schema } from "effect";

import type {
  BriefItemRow,
  BriefMarkRow,
  BriefRunRow,
} from "../src/brief-model.js";
import { makeDrizzleBriefStore } from "../src/brief-store.js";
import { DatabaseError } from "../src/model.js";
import {
  BriefClients,
  BriefItems,
  BriefMarks,
  BriefRuns,
} from "../src/schema/d1.js";
import { openLocalDatabase } from "./local-database.js";

const expectedTables = [
  "brief_clients",
  "brief_items",
  "brief_marks",
  "brief_runs",
  "run_logs",
];

const storedRowError = (cause: unknown) =>
  new DatabaseError({ cause, operation: "record" });

const publishedRun: BriefRunRow = {
  clearedCount: 2,
  clearedSummary: "Two newsletters cleared",
  id: "run-1",
  publishedAt: "2026-12-01T07:00:00.000Z",
  slot: "morning",
  sources: [
    {
      account: "work",
      count: 3,
      reason: null,
      source: "mail",
      status: "ok",
    },
  ],
  windowEnd: "2026-12-01T07:00:00.000Z",
  windowStart: "2026-11-30T19:00:00.000Z",
};

const briefItem = (id: string, position: number): BriefItemRow => ({
  account: "work",
  badge: null,
  clientSlug: null,
  detail: "detail",
  headline: `headline ${id}`,
  id,
  occurredAt: "2026-11-30T21:00:00.000Z",
  position,
  runId: "run-1",
  section: "act_now",
  source: "mail",
  url: null,
});

const briefMark = (overrides: Partial<BriefMarkRow> = {}): BriefMarkRow => ({
  account: null,
  deferUntil: null,
  itemId: "item-1",
  kind: "archive",
  syncError: null,
  syncState: "failed",
  updatedAt: "2026-12-01T08:00:00.000Z",
  ...overrides,
});

it.layer(NodeServices.layer)("brief D1 schema", (test) => {
  test.effect("runs every migration on a fresh local database", () =>
    Effect.scoped(
      Effect.gen(function* migrates() {
        const database = yield* openLocalDatabase;

        const names = yield* Effect.sync(() =>
          database
            .exec("SELECT name FROM sqlite_master WHERE type = 'table'")
            .flatMap((result) => result.values.flat().map(String))
            .filter((name) => !name.startsWith("sqlite_"))
            .toSorted()
        );

        expect(names).toEqual(expect.arrayContaining(expectedTables));
      })
    )
  );

  test.effect("rejects values that break a literal check constraint", () =>
    Effect.scoped(
      Effect.gen(function* checkConstraints() {
        const database = yield* openLocalDatabase;

        const rejected = (statement: string) =>
          Effect.sync(() => {
            try {
              database.exec(statement);

              return false;
            } catch {
              return true;
            }
          });

        const outcomes = {
          badMarkKind: yield* rejected(
            "INSERT INTO brief_marks (item_id, kind, updated_at) VALUES ('i', 'snooze', 't')"
          ),
          badSection: yield* rejected(
            "INSERT INTO brief_items (id, run_id, section, source, account, headline, detail, occurred_at, position) VALUES ('i', 'r', 'later', 'mail', 'a', 'h', 'd', 't', 0)"
          ),
          badSlot: yield* rejected(
            "INSERT INTO brief_runs (id, slot, window_start, window_end, published_at, cleared_count, cleared_summary, sources_json) VALUES ('r', 'night', 'a', 'b', 'c', 0, 's', '[]')"
          ),
          badSource: yield* rejected(
            "INSERT INTO brief_items (id, run_id, section, source, account, headline, detail, occurred_at, position) VALUES ('i', 'r', 'act_now', 'fax', 'a', 'h', 'd', 't', 0)"
          ),
          badSyncState: yield* rejected(
            "INSERT INTO brief_marks (item_id, kind, sync_state, updated_at) VALUES ('i', 'done', 'pending', 't')"
          ),
          clientSectionWantsSlug: yield* rejected(
            "INSERT INTO brief_items (id, run_id, section, source, account, headline, detail, occurred_at, position) VALUES ('i', 'r', 'client', 'mail', 'a', 'h', 'd', 't', 0)"
          ),
          deferNeedsUntil: yield* rejected(
            "INSERT INTO brief_marks (item_id, kind, updated_at) VALUES ('i', 'defer', 't')"
          ),
        };

        expect(outcomes).toEqual({
          badMarkKind: true,
          badSection: true,
          badSlot: true,
          badSource: true,
          badSyncState: true,
          clientSectionWantsSlug: true,
          deferNeedsUntil: true,
        });
      })
    )
  );
});

it.layer(NodeServices.layer)("brief store", (test) => {
  const localStore = Effect.gen(function* buildStore() {
    const database = yield* openLocalDatabase;
    const db = drizzle(database);

    return { db, store: makeDrizzleBriefStore(db) };
  });

  test.effect("publishes the same run twice without duplicating rows", () =>
    Effect.scoped(
      Effect.gen(function* idempotentPublish() {
        const { db, store } = yield* localStore;
        const items = [briefItem("item-1", 0), briefItem("item-2", 1)];

        const first = yield* store.publishRun(publishedRun, items);
        const second = yield* store.publishRun(publishedRun, items);

        expect(first).toEqual({ itemCount: 2, runId: "run-1" });
        expect(second).toEqual({ itemCount: 2, runId: "run-1" });

        const runRows = yield* Effect.tryPromise({
          catch: storedRowError,
          try: () => db.select().from(BriefRuns),
        });

        const itemRows = yield* Effect.tryPromise({
          catch: storedRowError,
          try: () => db.select().from(BriefItems),
        });

        expect(runRows).toHaveLength(1);
        expect(itemRows).toHaveLength(2);
      })
    )
  );

  test.effect("keeps every mark when a run is published again", () =>
    Effect.scoped(
      Effect.gen(function* keepsMarks() {
        const { db, store } = yield* localStore;

        yield* store.publishRun(publishedRun, [briefItem("item-1", 0)]);
        yield* store.setMark(briefMark({ itemId: "item-1" }));
        yield* store.publishRun(publishedRun, [briefItem("item-1", 0)]);

        const marks = yield* Effect.tryPromise({
          catch: storedRowError,
          try: () => db.select().from(BriefMarks),
        });

        expect(marks).toHaveLength(1);
        expect(marks[0]?.itemId).toBe("item-1");
      })
    )
  );

  test.effect(
    "lists queued mailbox archives oldest first and records their sync",
    () =>
      Effect.scoped(
        Effect.gen(function* queuedArchives() {
          const { db, store } = yield* localStore;

          const queued = (
            itemId: string,
            overrides: Partial<BriefMarkRow> = {}
          ) =>
            store.setMark(
              briefMark({
                account: "work",
                itemId,
                syncState: "queued",
                ...overrides,
              })
            );

          yield* queued("mail:b", { updatedAt: "2026-12-01T08:02:00.000Z" });
          yield* queued("mail:a", { updatedAt: "2026-12-01T08:01:00.000Z" });
          yield* queued("mail:empty-account", { account: "" });
          yield* queued("mail:no-account", { account: null });
          yield* queued("slack:local", { account: "yeo" });
          yield* queued("mail:deferred", {
            deferUntil: "9999-12-01T07:00:00.000Z",
            kind: "defer",
          });
          yield* queued("mail:done", { kind: "done", syncState: "synced" });

          const listed = yield* store.listQueuedArchives;

          const syncedA = yield* store.recordArchiveSync({
            itemId: "mail:a",
            syncError: null,
            syncState: "synced",
            updatedAt: "2026-12-01T09:00:00.000Z",
          });

          const undoSynced = yield* store.clearMark("mail:a");

          const failedB = yield* store.recordArchiveSync({
            itemId: "mail:b",
            syncError: "mailbox_timeout",
            syncState: "failed",
            updatedAt: "2026-12-01T09:01:00.000Z",
          });

          const afterSync = yield* store.listQueuedArchives;

          const undoFailed = yield* store.clearMark("mail:b");

          const lateSync = yield* store.recordArchiveSync({
            itemId: "mail:b",
            syncError: null,
            syncState: "synced",
            updatedAt: "2026-12-01T09:02:00.000Z",
          });

          const notArchive = yield* store.recordArchiveSync({
            itemId: "mail:deferred",
            syncError: null,
            syncState: "synced",
            updatedAt: "2026-12-01T09:03:00.000Z",
          });

          const rows = yield* Effect.tryPromise({
            catch: storedRowError,
            try: () => db.select().from(BriefMarks),
          });

          expect(listed.map((mark) => mark.itemId)).toEqual([
            "mail:a",
            "mail:b",
          ]);
          expect([syncedA, undoSynced, failedB, undoFailed]).toEqual([
            true,
            false,
            true,
            true,
          ]);
          expect(afterSync).toEqual([]);
          expect([lateSync, notArchive]).toEqual([false, false]);
          expect(rows.find((row) => row.itemId === "mail:a")).toEqual(
            expect.objectContaining({
              syncError: null,
              syncState: "synced",
              updatedAt: "2026-12-01T09:00:00.000Z",
            })
          );
          expect(rows.some((row) => row.itemId === "mail:b")).toBe(false);
          expect(rows.find((row) => row.itemId === "mail:deferred")).toEqual(
            expect.objectContaining({ kind: "defer", syncState: "queued" })
          );
        })
      )
  );

  test.effect(
    "records a sync only for the queued archive attempt it names",
    () =>
      Effect.scoped(
        Effect.gen(function* attemptToken() {
          const { db, store } = yield* localStore;

          const queued = (itemId: string, updatedAt: string) =>
            store.setMark(
              briefMark({
                account: "work",
                itemId,
                syncState: "queued",
                updatedAt,
              })
            );

          const syncAttempt = (
            itemId: string,
            expectedUpdatedAt: string,
            updatedAt: string
          ) =>
            store.recordArchiveSync({
              expectedUpdatedAt,
              itemId,
              syncError: null,
              syncState: "synced",
              updatedAt,
            });

          const syncUntokened = (itemId: string, updatedAt: string) =>
            store.recordArchiveSync({
              itemId,
              syncError: null,
              syncState: "synced",
              updatedAt,
            });

          const rows = Effect.tryPromise({
            catch: storedRowError,
            try: () => db.select().from(BriefMarks),
          });

          yield* queued("mail:race", "2026-12-01T08:00:00.000Z");

          const wrongAttempt = yield* syncAttempt(
            "mail:race",
            "2026-12-01T07:00:00.000Z",
            "2026-12-01T08:01:00.000Z"
          );

          const afterWrongAttempt = yield* rows;

          yield* queued("mail:race", "2026-12-01T08:02:00.000Z");

          const staleAttempt = yield* syncAttempt(
            "mail:race",
            "2026-12-01T08:00:00.000Z",
            "2026-12-01T08:03:00.000Z"
          );

          const afterStaleAttempt = yield* rows;

          const matchingAttempt = yield* syncAttempt(
            "mail:race",
            "2026-12-01T08:02:00.000Z",
            "2026-12-01T08:04:00.000Z"
          );

          const afterMatchingAttempt = yield* rows;

          yield* queued("mail:legacy", "2026-12-01T08:05:00.000Z");

          const untokened = yield* syncUntokened(
            "mail:legacy",
            "2026-12-01T08:06:00.000Z"
          );

          const afterUntokened = yield* rows;

          expect([wrongAttempt, staleAttempt, matchingAttempt]).toEqual([
            false,
            false,
            true,
          ]);
          expect(afterWrongAttempt).toEqual([
            expect.objectContaining({
              itemId: "mail:race",
              syncState: "queued",
              updatedAt: "2026-12-01T08:00:00.000Z",
            }),
          ]);
          expect(afterStaleAttempt).toEqual([
            expect.objectContaining({
              itemId: "mail:race",
              syncState: "queued",
              updatedAt: "2026-12-01T08:02:00.000Z",
            }),
          ]);
          expect(afterMatchingAttempt).toEqual([
            expect.objectContaining({
              itemId: "mail:race",
              syncState: "synced",
              updatedAt: "2026-12-01T08:04:00.000Z",
            }),
          ]);
          expect(untokened).toBe(true);
          expect(afterUntokened).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                itemId: "mail:legacy",
                syncState: "synced",
              }),
            ])
          );
        })
      )
  );

  test.effect(
    "undoes local marks but keeps mailbox archives already synced",
    () =>
      Effect.scoped(
        Effect.gen(function* clearMarks() {
          const { db, store } = yield* localStore;

          yield* store.setMark(briefMark({ itemId: "item-1" }));

          const clearedFailed = yield* store.clearMark("item-1");

          yield* store.setMark(
            briefMark({
              account: "work",
              itemId: "mail:item-2",
              kind: "archive",
              syncState: "synced",
            })
          );

          const clearedSynced = yield* store.clearMark("mail:item-2");

          yield* store.setMark(
            briefMark({
              account: "yeo",
              itemId: "slack:item-3",
              kind: "archive",
              syncState: "synced",
            })
          );

          const clearedLocal = yield* store.clearMark("slack:item-3");

          const remaining = yield* Effect.tryPromise({
            catch: storedRowError,
            try: () => db.select().from(BriefMarks),
          });

          expect([clearedFailed, clearedSynced, clearedLocal]).toEqual([
            true,
            false,
            true,
          ]);
          expect(remaining.map((row) => row.itemId)).toEqual(["mail:item-2"]);
        })
      )
  );

  test.effect(
    "reads back the latest run with its items, marks, and clients",
    () =>
      Effect.scoped(
        Effect.gen(function* readsLatest() {
          const { db, store } = yield* localStore;

          yield* store.publishRun(publishedRun, [briefItem("item-1", 0)]);
          yield* store.publishRun(
            {
              ...publishedRun,
              id: "run-2",
              publishedAt: "2026-12-02T07:00:00.000Z",
            },
            [
              { ...briefItem("item-1", 1), runId: "run-2" },
              { ...briefItem("item-2", 0), runId: "run-2" },
            ]
          );

          yield* store.upsertClients([
            {
              checkedSummary: "All clear",
              name: "Acme",
              position: 1,
              slug: "acme",
            },
            {
              checkedSummary: "Waiting",
              name: "Beta",
              position: 2,
              slug: "beta",
            },
          ]);

          yield* store.upsertClients([
            {
              checkedSummary: "All clear",
              name: "Acme",
              position: 0,
              slug: "acme",
            },
          ]);

          yield* store.setMark(
            briefMark({ itemId: "item-2", kind: "done", syncState: "synced" })
          );

          const snapshot = yield* store.getLatest;

          const clientRows = yield* Effect.tryPromise({
            catch: storedRowError,
            try: () =>
              db.select().from(BriefClients).orderBy(BriefClients.position),
          });

          expect(snapshot.run?.id).toBe("run-2");
          expect(snapshot.items.map((item) => item.id)).toEqual([
            "item-2",
            "item-1",
          ]);
          expect(snapshot.marks).toHaveLength(1);
          expect(snapshot.clients).toHaveLength(2);
          expect(snapshot.clients[0]?.position).toBe(0);
          expect(clientRows.map((row) => row.slug)).toEqual(["acme", "beta"]);
        })
      )
  );

  test.effect("returns an empty snapshot before the first publish", () =>
    Effect.scoped(
      Effect.gen(function* emptySnapshot() {
        const { store } = yield* localStore;

        const snapshot = yield* store.getLatest;

        expect(snapshot).toEqual({
          clients: [],
          items: [],
          marks: [],
          run: null,
        });
      })
    )
  );

  test.effect("round-trips a client item with its badge and url", () =>
    Effect.scoped(
      Effect.gen(function* roundTrips() {
        const { store } = yield* localStore;

        yield* store.publishRun(publishedRun, [
          {
            ...briefItem("item-1", 0),
            badge: "Reply",
            clientSlug: "acme",
            section: "client",
            url: "https://example.invalid/item",
          },
        ]);

        const snapshot = yield* store.getLatest;

        expect(snapshot.items[0]).toMatchObject({
          badge: "Reply",
          clientSlug: "acme",
          section: "client",
          url: "https://example.invalid/item",
        });
      })
    )
  );

  test.effect("decodes the stored sources back through its JSON schema", () =>
    Effect.scoped(
      Effect.gen(function* sources() {
        const { store } = yield* localStore;

        yield* store.publishRun(publishedRun, []);

        const snapshot = yield* store.getLatest;

        const decoded = yield* Schema.decodeEffect(
          Schema.Array(
            Schema.Struct({
              account: Schema.String,
              count: Schema.NullOr(Schema.Int),
              reason: Schema.NullOr(Schema.String),
              source: Schema.String,
              status: Schema.String,
            })
          )
        )(snapshot.run?.sources ?? []);

        expect(decoded).toEqual([
          {
            account: "work",
            count: 3,
            reason: null,
            source: "mail",
            status: "ok",
          },
        ]);
      })
    )
  );
});
