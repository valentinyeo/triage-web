import type { D1Database } from "@cloudflare/workers-types";
import {
  InboxCorrectionSchema,
  InboxFeedbackPort,
  InboxRuleSchema,
  RankedInboxError,
  TierOverrideSchema,
  uniqueItemIds,
} from "@triage-web/core";
import type { TierChange } from "@triage-web/core";
import { Effect, Layer, Schema } from "effect";

export type SqlValue = string | number | null;

export interface SqlStatement {
  readonly sql: string;
  readonly values: readonly SqlValue[];
}

export interface FeedbackSql {
  readonly all: (
    statement: SqlStatement
  ) => Effect.Effect<readonly unknown[], RankedInboxError>;
  readonly batch: (
    statements: readonly SqlStatement[]
  ) => Effect.Effect<void, RankedInboxError>;
}

export const RECENT_CORRECTION_LIMIT = 20;

const storageFailed = () =>
  new RankedInboxError({ code: "ranked_storage_failed" });

const statement = (sql: string, values: readonly SqlValue[] = []) => ({
  sql,
  values,
});

const selectOverrides = statement(
  "SELECT item_id AS itemId, tier, previous_tier AS previousTier, sender, source, account, updated_at AS updatedAt FROM inbox_tier_overrides ORDER BY updated_at, item_id"
);

const selectRules = statement(
  "SELECT id, scope, match_key AS matchKey, label, tier, created_at AS createdAt FROM inbox_rules ORDER BY created_at, id"
);

const selectCorrections = statement(
  "SELECT id, item_id AS itemId, source, account, sender, headline, predicted_tier AS predictedTier, chosen_tier AS chosenTier, rule_id AS ruleId, created_at AS createdAt FROM inbox_corrections ORDER BY created_at DESC, id DESC LIMIT ?",
  [RECENT_CORRECTION_LIMIT]
);

const IncidentNumberRowSchema = Schema.Struct({
  incidentNumber: Schema.Int,
  itemId: Schema.String,
});

const decodeIncidentNumbers = Schema.decodeUnknownEffect(
  Schema.Array(IncidentNumberRowSchema)
);

const insertIncidentNumbers = (ids: string, createdAt: string) =>
  statement(
    "INSERT OR IGNORE INTO inbox_incident_numbers (item_id, created_at) SELECT value, ? FROM json_each(?) WHERE value NOT IN (SELECT item_id FROM inbox_incident_numbers) ORDER BY key",
    [createdAt, ids]
  );

const selectIncidentNumbers = (ids: string) =>
  statement(
    "SELECT item_id AS itemId, incident_number AS incidentNumber FROM inbox_incident_numbers WHERE item_id IN (SELECT value FROM json_each(?))",
    [ids]
  );

const decodeOverrides = Schema.decodeUnknownEffect(
  Schema.Array(TierOverrideSchema)
);

const decodeRules = Schema.decodeUnknownEffect(Schema.Array(InboxRuleSchema));

const decodeCorrections = Schema.decodeUnknownEffect(
  Schema.Array(InboxCorrectionSchema)
);

const tierStatements = (change: TierChange): readonly SqlStatement[] => {
  const { correction, override, rule } = change;

  return [
    statement(
      "INSERT INTO inbox_tier_overrides (item_id, tier, previous_tier, sender, source, account, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (item_id) DO UPDATE SET tier = excluded.tier, previous_tier = excluded.previous_tier, sender = excluded.sender, source = excluded.source, account = excluded.account, updated_at = excluded.updated_at",
      [
        override.itemId,
        override.tier,
        override.previousTier,
        override.sender,
        override.source,
        override.account,
        override.updatedAt,
      ]
    ),
    ...(rule === null
      ? []
      : [
          statement(
            "INSERT INTO inbox_rules (id, scope, match_key, label, tier, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (match_key) DO UPDATE SET label = excluded.label, tier = excluded.tier",
            [
              rule.id,
              rule.scope,
              rule.matchKey,
              rule.label,
              rule.tier,
              rule.createdAt,
            ]
          ),
        ]),
    statement(
      "INSERT INTO inbox_corrections (id, item_id, source, account, sender, headline, predicted_tier, chosen_tier, rule_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        correction.id,
        correction.itemId,
        correction.source,
        correction.account,
        correction.sender,
        correction.headline,
        correction.predictedTier,
        correction.chosenTier,
        correction.ruleId,
        correction.createdAt,
      ]
    ),
  ];
};

export const inboxFeedbackLayer = (sql: FeedbackSql) =>
  Layer.succeed(
    InboxFeedbackPort,
    InboxFeedbackPort.of({
      clearTier: (itemId) =>
        sql.batch([
          statement("DELETE FROM inbox_tier_overrides WHERE item_id = ?", [
            itemId,
          ]),
        ]),
      deleteRule: (ruleId) =>
        sql
          .all(
            statement("DELETE FROM inbox_rules WHERE id = ? RETURNING id", [
              ruleId,
            ])
          )
          .pipe(Effect.map((rows) => rows.length > 0)),
      ensureIncidentNumbers: (itemIds, createdAt) => {
        const ordered = uniqueItemIds(itemIds);

        if (ordered.length === 0) {
          return Effect.succeed(new Map<string, number>());
        }

        const ids = JSON.stringify(ordered);

        return sql.batch([insertIncidentNumbers(ids, createdAt)]).pipe(
          Effect.andThen(sql.all(selectIncidentNumbers(ids))),
          Effect.flatMap(decodeIncidentNumbers),
          Effect.mapError(storageFailed),
          Effect.map(
            (rows) =>
              new Map(rows.map((row) => [row.itemId, row.incidentNumber]))
          )
        );
      },
      getFeedback: Effect.gen(function* readFeedback() {
        const overrides = yield* sql
          .all(selectOverrides)
          .pipe(
            Effect.flatMap(decodeOverrides),
            Effect.mapError(storageFailed)
          );

        const rules = yield* sql
          .all(selectRules)
          .pipe(Effect.flatMap(decodeRules), Effect.mapError(storageFailed));

        const corrections = yield* sql
          .all(selectCorrections)
          .pipe(
            Effect.flatMap(decodeCorrections),
            Effect.mapError(storageFailed)
          );

        return { corrections, overrides, rules };
      }),
      recordTier: (change) => sql.batch(tierStatements(change)),
    })
  );

const D1RowsSchema = Schema.Struct({
  results: Schema.Array(Schema.Unknown),
});

export const d1FeedbackSql = (
  database: Pick<D1Database, "batch" | "prepare">
): FeedbackSql => {
  const prepared = (entry: SqlStatement) =>
    database.prepare(entry.sql).bind(...entry.values);

  return {
    all: (entry) =>
      Effect.tryPromise({
        catch: storageFailed,
        try: () => prepared(entry).all(),
      }).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(D1RowsSchema)),
        Effect.map((result) => result.results),
        Effect.mapError(storageFailed)
      ),
    batch: (entries) =>
      Effect.tryPromise({
        catch: storageFailed,
        try: () => database.batch(entries.map(prepared)),
      }).pipe(Effect.asVoid),
  };
};

export const inboxFeedbackD1Layer = (
  database: Pick<D1Database, "batch" | "prepare">
) => inboxFeedbackLayer(d1FeedbackSql(database));
