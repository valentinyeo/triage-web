import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { InboxFeedbackPort, RankedInboxError } from "@triage-web/core";
import type { TierChange } from "@triage-web/core";
import { drizzle } from "drizzle-orm/sql-js";
import { Effect } from "effect";
import type { Database as SqlDatabase } from "sql.js";

import { makeDrizzleBriefStore } from "../src/brief-store.js";
import { inboxFeedbackLayer } from "../src/ranked.js";
import type { FeedbackSql, SqlStatement } from "../src/ranked.js";
import { openLocalDatabase } from "./local-database.js";

const storageFailed = () =>
  new RankedInboxError({ code: "ranked_storage_failed" });

const sqlJsFeedback = (database: SqlDatabase): FeedbackSql => {
  const rowsOf = (entry: SqlStatement) => {
    const prepared = database.prepare(entry.sql);
    const rows = [];

    try {
      prepared.bind([...entry.values]);

      while (prepared.step()) {
        rows.push(prepared.getAsObject());
      }
    } finally {
      prepared.free();
    }

    return rows;
  };

  return {
    all: (entry) =>
      Effect.try({ catch: storageFailed, try: () => rowsOf(entry) }),
    batch: (entries) =>
      Effect.try({
        catch: storageFailed,
        try: () => {
          database.exec("BEGIN");

          try {
            for (const entry of entries) {
              rowsOf(entry);
            }

            database.exec("COMMIT");
          } catch (error) {
            database.exec("ROLLBACK");
            throw error;
          }
        },
      }),
  };
};

const localFeedback = Effect.gen(function* openFeedback() {
  const database = yield* openLocalDatabase;

  const port = yield* InboxFeedbackPort.pipe(
    Effect.provide(inboxFeedbackLayer(sqlJsFeedback(database)))
  );

  return { brief: makeDrizzleBriefStore(drizzle(database)), database, port };
});

const change = (
  overrides: Partial<TierChange["override"]> = {},
  rule: TierChange["rule"] = null,
  createdAt = "2026-12-01T09:00:00.000Z"
): TierChange => ({
  correction: {
    account: "work",
    chosenTier: overrides.tier ?? "now",
    createdAt,
    headline: "VAT payment failed",
    id: `${createdAt}:mail:wise`,
    itemId: overrides.itemId ?? "mail:wise",
    predictedTier: "soon",
    ruleId: rule?.id ?? null,
    sender: "Wise",
    source: "mail",
  },
  override: {
    account: "work",
    itemId: "mail:wise",
    previousTier: "soon",
    sender: "Wise",
    source: "mail",
    tier: "now",
    updatedAt: createdAt,
    ...overrides,
  },
  rule,
});

const sortedEntries = (numbers: ReadonlyMap<string, number>) =>
  [...numbers].toSorted(([left], [right]) => left.localeCompare(right));

const wiseRule = {
  createdAt: "2026-12-01T09:00:00.000Z",
  id: "rule:sender:wise",
  label: "Always Now for Wise",
  matchKey: "sender:wise",
  scope: "sender",
  tier: "now",
} satisfies TierChange["rule"];

it.layer(NodeServices.layer)("inbox feedback store", (test) => {
  test.effect("saves a tier override, replaces it, and undoes it", () =>
    Effect.scoped(
      Effect.gen(function* overrides() {
        const { port } = yield* localFeedback;

        yield* port.recordTier(change());
        yield* port.recordTier(
          change({ tier: "noise" }, null, "2026-12-01T09:05:00.000Z")
        );

        const saved = yield* port.getFeedback;

        expect(saved.overrides).toEqual([
          {
            account: "work",
            itemId: "mail:wise",
            previousTier: "soon",
            sender: "Wise",
            source: "mail",
            tier: "noise",
            updatedAt: "2026-12-01T09:05:00.000Z",
          },
        ]);

        yield* port.clearTier("mail:wise");

        expect((yield* port.getFeedback).overrides).toEqual([]);
      })
    )
  );

  test.effect("saves one permanent rule per match key and deletes it", () =>
    Effect.scoped(
      Effect.gen(function* rules() {
        const { port } = yield* localFeedback;

        yield* port.recordTier(change({}, wiseRule));
        yield* port.recordTier(
          change(
            { tier: "noise" },
            { ...wiseRule, label: "Always mute Wise", tier: "noise" },
            "2026-12-01T10:00:00.000Z"
          )
        );

        const saved = yield* port.getFeedback;

        expect(saved.rules).toEqual([
          { ...wiseRule, label: "Always mute Wise", tier: "noise" },
        ]);

        const deleted = yield* port.deleteRule(wiseRule.id);
        const missing = yield* port.deleteRule(wiseRule.id);

        expect([deleted, missing]).toEqual([true, false]);
        expect((yield* port.getFeedback).rules).toEqual([]);
      })
    )
  );

  test.effect("appends every correction and returns the latest 20", () =>
    Effect.scoped(
      Effect.gen(function* corrections() {
        const { port } = yield* localFeedback;

        for (let minute = 10; minute < 35; minute += 1) {
          yield* port.recordTier(
            change(
              { itemId: `mail:item-${minute}` },
              null,
              `2026-12-01T09:${minute}:00.000Z`
            )
          );
        }

        const saved = yield* port.getFeedback;

        expect(saved.corrections).toHaveLength(20);
        expect(saved.corrections[0]).toMatchObject({
          chosenTier: "now",
          itemId: "mail:item-34",
          predictedTier: "soon",
          ruleId: null,
        });
        expect(saved.corrections.at(-1)?.itemId).toBe("mail:item-15");
      })
    )
  );

  test.effect("rolls back the whole change when one statement fails", () =>
    Effect.scoped(
      Effect.gen(function* rollsBack() {
        const { port } = yield* localFeedback;

        const first = change();

        yield* port.recordTier(first);

        const failure = yield* Effect.flip(
          port.recordTier({
            ...change({ itemId: "mail:other" }),
            correction: first.correction,
          })
        );

        const saved = yield* port.getFeedback;

        expect(failure.code).toBe("ranked_storage_failed");
        expect(saved.overrides.map((entry) => entry.itemId)).toEqual([
          "mail:wise",
        ]);
        expect(saved.corrections).toHaveLength(1);
      })
    )
  );

  test.effect(
    "gives each item one permanent number in order, with no gaps",
    () =>
      Effect.scoped(
        Effect.gen(function* incidentNumbers() {
          const { port } = yield* localFeedback;
          const createdAt = "2026-12-01T09:00:00.000Z";

          const first = yield* port.ensureIncidentNumbers(
            ["mail:older", "mail:newer", "mail:older", " "],
            createdAt
          );

          const again = yield* port.ensureIncidentNumbers(
            ["mail:newer", "mail:older"],
            "2026-12-01T10:00:00.000Z"
          );

          const later = yield* port.ensureIncidentNumbers(
            ["mail:older", "slack:fresh"],
            "2026-12-01T11:00:00.000Z"
          );

          const none = yield* port.ensureIncidentNumbers([], createdAt);

          expect(sortedEntries(first)).toEqual([
            ["mail:newer", 2],
            ["mail:older", 1],
          ]);
          expect(sortedEntries(again)).toEqual(sortedEntries(first));
          expect(sortedEntries(later)).toEqual([
            ["mail:older", 1],
            ["slack:fresh", 3],
          ]);
          expect(none.size).toBe(0);
        })
      )
  );

  test.effect("archives a Slack incident locally and can undo it", () =>
    Effect.scoped(
      Effect.gen(function* archivesSlack() {
        const { brief } = yield* localFeedback;

        yield* brief.setMark({
          account: "yeo",
          deferUntil: null,
          itemId: "slack:jonas-ops",
          kind: "archive",
          syncError: null,
          syncState: "synced",
          updatedAt: "2026-12-01T09:00:00.000Z",
        });

        const archived = yield* brief.getLatest;
        const cleared = yield* brief.clearMark("slack:jonas-ops");

        expect(archived.marks.map((mark) => mark.itemId)).toEqual([
          "slack:jonas-ops",
        ]);
        expect(cleared).toBe(true);
        expect((yield* brief.getLatest).marks).toEqual([]);
      })
    )
  );
});
