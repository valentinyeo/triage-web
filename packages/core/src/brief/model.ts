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

export const BriefMarkKindSchema = Schema.Literals([
  "done",
  "defer",
  "archive",
]);

export type BriefMarkKind = typeof BriefMarkKindSchema.Type;

export const BriefSyncStateSchema = Schema.Literals([
  "queued",
  "synced",
  "failed",
]);

export type BriefSyncState = typeof BriefSyncStateSchema.Type;

export const BriefArchiveSyncStateSchema = Schema.Literals([
  "synced",
  "failed",
]);

export type BriefArchiveSyncState = typeof BriefArchiveSyncStateSchema.Type;

export const BriefSourceHealthSchema = Schema.Struct({
  account: Schema.String,
  count: Schema.NullOr(Schema.Int),
  reason: Schema.NullOr(Schema.String),
  source: BriefSourceKindSchema,
  status: BriefSourceStatusSchema,
});

export type BriefSourceHealth = typeof BriefSourceHealthSchema.Type;

export const BriefItemSchema = Schema.Struct({
  account: Schema.String,
  badge: Schema.NullOr(Schema.String),
  clientSlug: Schema.NullOr(Schema.String),
  detail: Schema.String,
  headline: Schema.String,
  id: Schema.String,
  occurredAt: Schema.String,
  position: Schema.Int,
  section: BriefSectionSchema,
  source: BriefSourceKindSchema,
  url: Schema.NullOr(Schema.String),
});

export type BriefItem = typeof BriefItemSchema.Type;

export const BriefRunSchema = Schema.Struct({
  clearedCount: Schema.Int,
  clearedSummary: Schema.String,
  id: Schema.String,
  publishedAt: Schema.String,
  slot: BriefSlotSchema,
  sources: Schema.Array(BriefSourceHealthSchema),
  windowEnd: Schema.String,
  windowStart: Schema.String,
});

export type BriefRun = typeof BriefRunSchema.Type;

export const BriefMarkSchema = Schema.Struct({
  account: Schema.NullOr(Schema.String),
  deferUntil: Schema.NullOr(Schema.String),
  itemId: Schema.String,
  kind: BriefMarkKindSchema,
  syncError: Schema.NullOr(Schema.String),
  syncState: Schema.NullOr(BriefSyncStateSchema),
  updatedAt: Schema.String,
});

export type BriefMark = typeof BriefMarkSchema.Type;

export const BriefArchiveSyncSchema = Schema.Struct({
  expectedUpdatedAt: Schema.optional(Schema.String),
  itemId: Schema.String,
  syncError: Schema.NullOr(Schema.String),
  syncState: BriefArchiveSyncStateSchema,
  updatedAt: Schema.String,
});

export type BriefArchiveSync = typeof BriefArchiveSyncSchema.Type;

export const BriefClientSchema = Schema.Struct({
  checkedSummary: Schema.String,
  name: Schema.String,
  position: Schema.Int,
  slug: Schema.String,
});

export type BriefClient = typeof BriefClientSchema.Type;

export const ClientBriefSectionSchema = Schema.Struct({
  client: BriefClientSchema,
  items: Schema.Array(BriefItemSchema),
});

export type ClientBriefSection = typeof ClientBriefSectionSchema.Type;

export const CurrentBriefViewSchema = Schema.Struct({
  actNow: Schema.Array(BriefItemSchema),
  actNowOverflow: Schema.Int,
  activeMarks: Schema.Array(BriefMarkSchema),
  clients: Schema.Array(ClientBriefSectionSchema),
  failedArchives: Schema.Array(BriefMarkSchema),
  hasFailedSource: Schema.Boolean,
  needsReply: Schema.Array(BriefItemSchema),
  run: Schema.NullOr(BriefRunSchema),
  schedule: Schema.Array(BriefItemSchema),
});

export type CurrentBriefView = typeof CurrentBriefViewSchema.Type;

export const BriefSnapshotSchema = Schema.Struct({
  clients: Schema.Array(BriefClientSchema),
  items: Schema.Array(BriefItemSchema),
  marks: Schema.Array(BriefMarkSchema),
  run: Schema.NullOr(BriefRunSchema),
});

export type BriefSnapshot = typeof BriefSnapshotSchema.Type;

export const BriefErrorCodeSchema = Schema.Literals([
  "invalid_brief_item",
  "invalid_mark",
  "brief_storage_failed",
]);

export type BriefErrorCode = typeof BriefErrorCodeSchema.Type;

export class BriefError extends Schema.TaggedError<
  BriefError,
  { readonly brand: unique symbol }
>()("BriefError", {
  code: BriefErrorCodeSchema,
}) {}
