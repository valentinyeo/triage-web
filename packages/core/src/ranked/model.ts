import { Schema } from "effect";

import { BriefMarkSchema, BriefSourceStatusSchema } from "../brief/model.js";
import { SourceSchema } from "../inbox/model.js";

export const TierSchema = Schema.Literals(["now", "soon", "fyi", "noise"]);

export type Tier = typeof TierSchema.Type;

export const ActiveTierSchema = Schema.Literals(["now", "soon", "fyi"]);

export type ActiveTier = typeof ActiveTierSchema.Type;

export const activeTiers: readonly ActiveTier[] = ["now", "soon", "fyi"];

export const RuleScopeSchema = Schema.Literals(["sender", "channel"]);

export type RuleScope = typeof RuleScopeSchema.Type;

export const InboxRuleSchema = Schema.Struct({
  createdAt: Schema.String,
  id: Schema.String,
  label: Schema.String,
  matchKey: Schema.String,
  scope: RuleScopeSchema,
  tier: TierSchema,
});

export type InboxRule = typeof InboxRuleSchema.Type;

export const AppliedRuleSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  scope: RuleScopeSchema,
  tier: TierSchema,
});

export type AppliedRule = typeof AppliedRuleSchema.Type;

export const TierOverrideSchema = Schema.Struct({
  account: Schema.String,
  itemId: Schema.String,
  previousTier: TierSchema,
  sender: Schema.String,
  source: SourceSchema,
  tier: TierSchema,
  updatedAt: Schema.String,
});

export type TierOverride = typeof TierOverrideSchema.Type;

export const InboxCorrectionSchema = Schema.Struct({
  account: Schema.String,
  chosenTier: TierSchema,
  createdAt: Schema.String,
  headline: Schema.String,
  id: Schema.String,
  itemId: Schema.String,
  predictedTier: TierSchema,
  ruleId: Schema.NullOr(Schema.String),
  sender: Schema.String,
  source: SourceSchema,
});

export type InboxCorrection = typeof InboxCorrectionSchema.Type;

export const FeedbackSnapshotSchema = Schema.Struct({
  corrections: Schema.Array(InboxCorrectionSchema),
  overrides: Schema.Array(TierOverrideSchema),
  rules: Schema.Array(InboxRuleSchema),
});

export type FeedbackSnapshot = typeof FeedbackSnapshotSchema.Type;

export const TierChangeSchema = Schema.Struct({
  correction: InboxCorrectionSchema,
  override: TierOverrideSchema,
  rule: Schema.NullOr(InboxRuleSchema),
});

export type TierChange = typeof TierChangeSchema.Type;

export const ThreadMessageSchema = Schema.Struct({
  context: Schema.optional(Schema.NullOr(Schema.String)),
  sender: Schema.String,
  sentAt: Schema.String,
  text: Schema.String,
});

export type ThreadMessage = typeof ThreadMessageSchema.Type;

export const ArchiveReasonSchema = Schema.Literals([
  "archived",
  "done",
  "noise",
  "rule",
]);

export type ArchiveReason = typeof ArchiveReasonSchema.Type;

export const IncidentSummarySchema = Schema.Struct({
  bullets: Schema.Array(Schema.String),
  due: Schema.NullOr(Schema.String),
  headline: Schema.String,
  whoWaits: Schema.NullOr(Schema.String),
});

export type IncidentSummary = typeof IncidentSummarySchema.Type;

export const ProjectBadgeSchema = Schema.Struct({
  bg: Schema.NullOr(Schema.String),
  fg: Schema.NullOr(Schema.String),
  icon: Schema.NullOr(Schema.String),
  label: Schema.String,
});

export type ProjectBadge = typeof ProjectBadgeSchema.Type;

export const IncidentSchema = Schema.Struct({
  account: Schema.String,
  appliedRule: Schema.NullOr(AppliedRuleSchema),
  archiveReason: Schema.NullOr(ArchiveReasonSchema),
  body: Schema.String,
  canSyncMailboxArchive: Schema.Boolean,
  channel: Schema.NullOr(Schema.String),
  deferUntil: Schema.NullOr(Schema.String),
  headline: Schema.String,
  id: Schema.String,
  incidentNumber: Schema.String,
  messages: Schema.Array(ThreadMessageSchema),
  occurredAt: Schema.String,
  overridden: Schema.Boolean,
  predictedTier: TierSchema,
  project: Schema.NullOr(ProjectBadgeSchema),
  rank: Schema.Int,
  score: Schema.Finite,
  sender: Schema.String,
  source: SourceSchema,
  summary: Schema.optional(Schema.NullOr(IncidentSummarySchema)),
  tier: TierSchema,
  url: Schema.NullOr(Schema.String),
  why: Schema.String,
});

export type Incident = typeof IncidentSchema.Type;

export const FeedSourceSchema = Schema.Struct({
  account: Schema.String,
  count: Schema.NullOr(Schema.Int),
  reason: Schema.NullOr(Schema.String),
  source: SourceSchema,
  status: BriefSourceStatusSchema,
});

export type FeedSource = typeof FeedSourceSchema.Type;

export const RankedInboxSchema = Schema.Struct({
  archived: Schema.Array(IncidentSchema),
  clearedCount: Schema.Int,
  clearedSummary: Schema.String,
  deferred: Schema.Array(IncidentSchema),
  failedArchives: Schema.Array(BriefMarkSchema),
  hasFailedSource: Schema.Boolean,
  inbox: Schema.Array(IncidentSchema),
  recentCorrections: Schema.Array(InboxCorrectionSchema),
  rules: Schema.Array(InboxRuleSchema),
  sources: Schema.Array(FeedSourceSchema),
  updatedAt: Schema.NullOr(Schema.String),
});

export type RankedInbox = typeof RankedInboxSchema.Type;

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

export const RankedInboxErrorCodeSchema = Schema.Literals([
  "invalid_rule",
  "ranked_storage_failed",
]);

export type RankedInboxErrorCode = typeof RankedInboxErrorCodeSchema.Type;

export class RankedInboxError extends Schema.TaggedError<
  RankedInboxError,
  { readonly brand: unique symbol }
>()("RankedInboxError", {
  code: RankedInboxErrorCodeSchema,
}) {}

const tierOrder = {
  fyi: 2,
  noise: 3,
  now: 0,
  soon: 1,
} satisfies Record<Tier, number>;

export const compareIncidents = (
  left: Pick<Incident, "id" | "occurredAt" | "score" | "tier">,
  right: Pick<Incident, "id" | "occurredAt" | "score" | "tier">
): number =>
  tierOrder[left.tier] - tierOrder[right.tier] ||
  right.score - left.score ||
  right.occurredAt.localeCompare(left.occurredAt) ||
  left.id.localeCompare(right.id);

export const normalizeMatchValue = (value: string): string =>
  value.trim().toLowerCase().replaceAll(/\s+/gu, " ");

export const ruleMatchKey = (scope: RuleScope, value: string): string =>
  `${scope}:${normalizeMatchValue(value)}`;

export const ruleIdOf = (matchKey: string): string => `rule:${matchKey}`;

export const tierLabels = {
  fyi: "FYI",
  noise: "Noise",
  now: "Now",
  soon: "Soon",
} satisfies Record<Tier, string>;

export const ruleLabelFor = (tier: Tier, name: string): string =>
  tier === "noise"
    ? `Always mute ${name.trim()}`
    : `Always ${tierLabels[tier]} for ${name.trim()}`;

export const formatIncidentNumber = (value: number): string => `INC-${value}`;

export const uniqueItemIds = (
  itemIds: readonly string[]
): readonly string[] => [
  ...new Set(itemIds.filter((itemId) => itemId.trim() !== "")),
];

const mailPrefix = "mail:";

export const canSyncMailboxArchive = (itemId: string, account: string) =>
  itemId.startsWith(mailPrefix) && account.trim() !== "";
