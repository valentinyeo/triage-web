import { defineContract } from "@triage-web/capability/contract";
import { implement } from "@triage-web/capability/implement";
import { DateTime, Effect, Random, Schema } from "effect";

import { BriefPort } from "../brief/port.js";
import { SourceSchema } from "../inbox/model.js";
import { InboxStore } from "../inbox/store.js";
import { mergeRankedInbox } from "./merge.js";
import {
  InboxRuleSchema,
  RankedInboxError,
  RankedInboxSchema,
  TierSchema,
  normalizeMatchValue,
  ruleIdOf,
  ruleLabelFor,
  ruleMatchKey,
} from "./model.js";
import type { InboxRule, Tier } from "./model.js";
import { InboxFeedbackPort } from "./port.js";

const storageFailed = () =>
  new RankedInboxError({ code: "ranked_storage_failed" });

const invalidRule = Effect.fail(new RankedInboxError({ code: "invalid_rule" }));

const nowIso = DateTime.nowAsDate.pipe(
  Effect.map((date) => date.toISOString())
);

export const getRankedInboxContract = defineContract("getRankedInbox", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read every incident ranked into Now, Soon, and FYI",
  failure: RankedInboxError,
  http: { method: "GET", path: "/inbox/feed" },
  input: Schema.Struct({}),
  output: RankedInboxSchema,
});

export const getRankedInbox = implement(getRankedInboxContract, () =>
  Effect.gen(function* readRankedInbox() {
    const inbox = yield* InboxStore;
    const briefPort = yield* BriefPort;
    const feedbackPort = yield* InboxFeedbackPort;

    const snapshot = yield* inbox
      .snapshot()
      .pipe(Effect.orElseSucceed(() => ({ data: null, seq: 0 })));

    const brief = yield* briefPort.getLatest.pipe(
      Effect.mapError(storageFailed)
    );

    const feedback = yield* feedbackPort.getFeedback;

    return mergeRankedInbox({
      batch: snapshot.data,
      brief,
      feedback,
      nowIso: yield* nowIso,
    });
  })
);

export const RuleChoiceSchema = Schema.Literals(["once", "sender", "channel"]);

export type RuleChoice = typeof RuleChoiceSchema.Type;

export const TierActionSchema = Schema.Literals([
  "now",
  "soon",
  "fyi",
  "noise",
  "undo",
]);

export type TierAction = typeof TierActionSchema.Type;

export const SetIncidentTierInputSchema = Schema.Struct({
  account: Schema.String,
  channel: Schema.optional(Schema.NullOr(Schema.String)),
  headline: Schema.String,
  itemId: Schema.String,
  previousTier: TierSchema,
  ruleLabel: Schema.optional(Schema.String),
  ruleMatchKey: Schema.optional(Schema.String),
  ruleScope: Schema.optional(RuleChoiceSchema),
  sender: Schema.String,
  source: SourceSchema,
  tier: TierActionSchema,
});

export type SetIncidentTierInput = typeof SetIncidentTierInputSchema.Type;

export const setIncidentTierContract = defineContract("setIncidentTier", {
  annotations: { idempotent: true, readOnly: false },
  description: "Move one incident to a tier, optionally for good",
  failure: RankedInboxError,
  http: { method: "POST", path: "/inbox/tier" },
  input: SetIncidentTierInputSchema,
  output: Schema.Struct({
    itemId: Schema.String,
    rule: Schema.NullOr(InboxRuleSchema),
    tier: Schema.NullOr(TierSchema),
  }),
});

const ruleFor = (
  input: SetIncidentTierInput,
  tier: Tier,
  createdAt: string
): Effect.Effect<InboxRule | null, RankedInboxError> => {
  const scope = input.ruleScope ?? "once";

  if (scope === "once") {
    return Effect.succeed(null);
  }

  const fallback = scope === "sender" ? input.sender : (input.channel ?? "");
  const value = input.ruleMatchKey ?? fallback;

  if (normalizeMatchValue(value) === "") {
    return invalidRule;
  }

  const matchKey = ruleMatchKey(scope, value);
  const label = input.ruleLabel?.trim() ?? "";

  return Effect.succeed({
    createdAt,
    id: ruleIdOf(matchKey),
    label: label === "" ? ruleLabelFor(tier, value) : label,
    matchKey,
    scope,
    tier,
  });
};

export const setIncidentTier = implement(setIncidentTierContract, (input) =>
  Effect.gen(function* setTier() {
    const port = yield* InboxFeedbackPort;
    const { tier } = input;

    if (tier === "undo") {
      yield* port.clearTier(input.itemId);

      return { itemId: input.itemId, rule: null, tier: null };
    }

    const updatedAt = yield* nowIso;
    const rule = yield* ruleFor(input, tier, updatedAt);
    const suffix = yield* Random.nextIntBetween(0, 1_679_616);

    yield* port.recordTier({
      correction: {
        account: input.account,
        chosenTier: tier,
        createdAt: updatedAt,
        headline: input.headline,
        id: `${updatedAt}:${input.itemId}:${suffix.toString(36)}`,
        itemId: input.itemId,
        predictedTier: input.previousTier,
        ruleId: rule?.id ?? null,
        sender: input.sender,
        source: input.source,
      },
      override: {
        account: input.account,
        itemId: input.itemId,
        previousTier: input.previousTier,
        sender: input.sender,
        source: input.source,
        tier,
        updatedAt,
      },
      rule,
    });

    return { itemId: input.itemId, rule, tier };
  })
);

export const deleteInboxRuleContract = defineContract("deleteInboxRule", {
  annotations: { idempotent: true, readOnly: false },
  description: "Remove one permanent inbox rule",
  failure: RankedInboxError,
  http: { method: "POST", path: "/inbox/rule/delete" },
  input: Schema.Struct({ ruleId: Schema.String }),
  output: Schema.Struct({ deleted: Schema.Boolean, ruleId: Schema.String }),
});

export const deleteInboxRule = implement(
  deleteInboxRuleContract,
  ({ ruleId }) =>
    InboxFeedbackPort.use((port) => port.deleteRule(ruleId)).pipe(
      Effect.map((deleted) => ({ deleted, ruleId }))
    )
);

export const rankedCapabilities: readonly [
  typeof getRankedInbox,
  typeof setIncidentTier,
  typeof deleteInboxRule,
] = [getRankedInbox, setIncidentTier, deleteInboxRule];
