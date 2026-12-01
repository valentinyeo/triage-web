import { Schema } from "effect";

export const BriefSlotSchema = Schema.Literals([
  "morning",
  "midday",
  "evening",
  "manual",
]);

export type BriefSlot = typeof BriefSlotSchema.Type;

export const BriefSectionSchema = Schema.Literals([
  "act_now",
  "needs_reply",
  "client",
  "schedule",
]);

export type BriefSection = typeof BriefSectionSchema.Type;

export const BriefSourceKindSchema = Schema.Literals([
  "mail",
  "slack",
  "whatsapp",
  "calendar",
]);

export type BriefSourceKind = typeof BriefSourceKindSchema.Type;

export const BriefSourceStatusSchema = Schema.Literals(["ok", "skip", "fail"]);

export type BriefSourceStatus = typeof BriefSourceStatusSchema.Type;

export const BriefMarkKindSchema = Schema.Literals(["done", "defer", "archive"]);

export type BriefMarkKind = typeof BriefMarkKindSchema.Type;

export const BriefSyncStateSchema = Schema.Literals([
  "queued",
  "synced",
  "failed",
]);

export type BriefSyncState = typeof BriefSyncStateSchema.Type;

export const BriefSourceHealthSchema = Schema.Struct({
  account: Schema.String,
  count: Schema.NullOr(Schema.Int),
  reason: Schema.NullOr(Schema.String),
  source: BriefSourceKindSchema,
  status: BriefSourceStatusSchema,
});

export type BriefSourceHealth = typeof BriefSourceHealthSchema.Type;

export const BriefSourcesSchema = Schema.Array(BriefSourceHealthSchema);

export const StoredSourcesSchema = Schema.fromJsonString(BriefSourcesSchema);

export const BriefRunRowSchema = Schema.Struct({
  clearedCount: Schema.Int,
  clearedSummary: Schema.String,
  id: Schema.String,
  publishedAt: Schema.String,
  slot: BriefSlotSchema,
  sources: BriefSourcesSchema,
  windowEnd: Schema.String,
  windowStart: Schema.String,
});

export type BriefRunRow = typeof BriefRunRowSchema.Type;


export const BriefItemRowSchema = Schema.Struct({
  account: Schema.String,
  badge: Schema.NullOr(Schema.String),
  clientSlug: Schema.NullOr(Schema.String),
  detail: Schema.String,
  headline: Schema.String,
  id: Schema.String,
  occurredAt: Schema.String,
  position: Schema.Int,
  runId: Schema.String,
  section: BriefSectionSchema,
  source: BriefSourceKindSchema,
  url: Schema.NullOr(Schema.String),
});

export type BriefItemRow = typeof BriefItemRowSchema.Type;

export const BriefMarkRowSchema = Schema.Struct({
  account: Schema.NullOr(Schema.String),
  deferUntil: Schema.NullOr(Schema.String),
  itemId: Schema.String,
  kind: BriefMarkKindSchema,
  syncError: Schema.NullOr(Schema.String),
  syncState: Schema.NullOr(BriefSyncStateSchema),
  updatedAt: Schema.String,
});

export type BriefMarkRow = typeof BriefMarkRowSchema.Type;

export const BriefClientRowSchema = Schema.Struct({
  checkedSummary: Schema.String,
  name: Schema.String,
  position: Schema.Int,
  slug: Schema.String,
});

export type BriefClientRow = typeof BriefClientRowSchema.Type;

export const BriefSnapshotSchema = Schema.Struct({
  clients: Schema.Array(BriefClientRowSchema),
  items: Schema.Array(BriefItemRowSchema),
  marks: Schema.Array(BriefMarkRowSchema),
  run: Schema.NullOr(BriefRunRowSchema),
});

export type BriefSnapshot = typeof BriefSnapshotSchema.Type;

export const PublishedBriefSchema = Schema.Struct({
  itemCount: Schema.Int,
  runId: Schema.String,
});

export type PublishedBrief = typeof PublishedBriefSchema.Type;
