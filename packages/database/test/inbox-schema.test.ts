import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/sql-js";
import { Effect } from "effect";

import { DatabaseError } from "../src/model.js";
import {
  InboxItems,
  RankArchives,
  RankDefers,
  RankLabels,
} from "../src/schema/d1.js";
import { openLocalDatabase } from "./local-database.js";

const storedRowError = (cause: unknown) =>
  new DatabaseError({ cause, operation: "record" });

const expectedTables = [
  "brief_clients",
  "brief_items",
  "brief_marks",
  "brief_runs",
  "actions",
  "inbox_batches",
  "inbox_corrections",
  "inbox_incident_numbers",
  "inbox_items",
  "inbox_rules",
  "inbox_tier_overrides",
  "messages",
  "rank_archive",
  "rank_defer",
  "rank_label",
  "run_logs",
  "runs",
  "source_health",
  "sqlite_sequence",
  "todos",
  "topic_members",
  "topic_summaries",
  "topic_summary_people",
  "topic_summary_sources",
  "topics",
];

const safeItem = {
  account: "workspace2.slack.com",
  band: "likely",
  category: "person_waiting",
  confidence: 0.74,
  id: "slack:workspace2.slack.com:thread-146",
  lastMessageAt: "2026-11-12T16:33:12Z",
  needsReply: 0.76,
  noise: 0.28,
  score: 86.3,
  sender: "Person 4",
  source: "slack",
  subject: "subject 13 (redacted)",
  threadId: "thread-146",
  unread: null,
  url: "https://example.invalid/9",
  why: "why 445 (redacted)",
};

it.layer(NodeServices.layer)("inbox D1 schema", (test) => {
  test.effect("runs every migration on a fresh local database", () =>
    Effect.scoped(
      Effect.gen(function* migrates() {
        const database = yield* openLocalDatabase;

        const results = yield* Effect.sync(() =>
          database.exec(
            "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
          )
        );

        const names = results.flatMap((result) =>
          result.values.flat().map(String)
        );

        expect(names).toEqual([...expectedTables].toSorted());
      })
    )
  );

  test.effect("round-trips one safe saved item and the legacy rows", () =>
    Effect.scoped(
      Effect.gen(function* roundTrips() {
        const database = yield* openLocalDatabase;
        const db = drizzle(database);

        yield* Effect.tryPromise({
          catch: storedRowError,
          try: () => db.insert(InboxItems).values(safeItem).returning(),
        });

        const stored = yield* Effect.tryPromise({
          catch: storedRowError,
          try: () =>
            db.select().from(InboxItems).where(eq(InboxItems.id, safeItem.id)),
        });

        expect(stored).toEqual([safeItem]);

        const archive = {
          account: "account1@example.invalid",
          at: "2026-11-10T19:57:26.461Z",
          lastMessageAt: "2026-11-12T16:33:12Z",
          threadId: "thread-146",
        };

        yield* Effect.tryPromise({
          catch: storedRowError,
          try: () => db.insert(RankArchives).values(archive).returning(),
        });

        const archived = yield* Effect.tryPromise({
          catch: storedRowError,
          try: () =>
            db
              .select()
              .from(RankArchives)
              .where(eq(RankArchives.account, archive.account)),
        });

        expect(archived).toEqual([archive]);

        const label = {
          account: "account1@example.invalid",
          at: "2026-11-10T19:57:26.461Z",
          label: "now",
          threadId: "thread-146",
        };

        yield* Effect.tryPromise({
          catch: storedRowError,
          try: () => db.insert(RankLabels).values(label).returning(),
        });

        const labelled = yield* Effect.tryPromise({
          catch: storedRowError,
          try: () =>
            db
              .select()
              .from(RankLabels)
              .where(eq(RankLabels.account, label.account)),
        });

        expect(labelled).toEqual([label]);

        const deferred = {
          account: "account1@example.invalid",
          at: "2026-11-10T19:57:26.461Z",
          mark: "seen",
          threadId: "thread-146",
          until: "2026-11-20T09:00:00.000Z",
        };

        yield* Effect.tryPromise({
          catch: storedRowError,
          try: () => db.insert(RankDefers).values(deferred).returning(),
        });

        const deferredRows = yield* Effect.tryPromise({
          catch: storedRowError,
          try: () =>
            db
              .select()
              .from(RankDefers)
              .where(eq(RankDefers.account, deferred.account)),
        });

        expect(deferredRows).toEqual([deferred]);
      })
    )
  );
});
