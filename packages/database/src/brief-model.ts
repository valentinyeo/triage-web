import {
  BriefClientSchema,
  BriefItemSchema,
  BriefMarkSchema,
  BriefRunSchema,
  BriefSourceHealthSchema,
} from "@triage-web/core";
import { Schema } from "effect";

export {
  BriefClientSchema as BriefClientRowSchema,
  BriefMarkSchema as BriefMarkRowSchema,
  BriefRunSchema as BriefRunRowSchema,
  BriefSectionSchema,
  BriefSlotSchema,
  BriefSourceHealthSchema,
  BriefSourceKindSchema,
  BriefSourceStatusSchema,
  BriefSyncStateSchema,
  BriefMarkKindSchema,
} from "@triage-web/core";

export type {
  BriefClient as BriefClientRow,
  BriefMark as BriefMarkRow,
  BriefRun as BriefRunRow,
  BriefSection,
  BriefSlot,
  BriefSourceHealth,
  BriefSourceKind,
  BriefSourceStatus,
  BriefSyncState,
  BriefMarkKind,
} from "@triage-web/core";

export const StoredSourcesSchema = Schema.fromJsonString(
  Schema.Array(BriefSourceHealthSchema)
);

export const BriefItemRowSchema = Schema.Struct({
  ...BriefItemSchema.fields,
  runId: Schema.String,
});

export type BriefItemRow = typeof BriefItemRowSchema.Type;

export const BriefSnapshotSchema = Schema.Struct({
  clients: Schema.Array(BriefClientSchema),
  items: Schema.Array(BriefItemRowSchema),
  marks: Schema.Array(BriefMarkSchema),
  run: Schema.NullOr(BriefRunSchema),
});

export type BriefSnapshot = typeof BriefSnapshotSchema.Type;

export const PublishedBriefSchema = Schema.Struct({
  itemCount: Schema.Int,
  runId: Schema.String,
});

export type PublishedBrief = typeof PublishedBriefSchema.Type;
