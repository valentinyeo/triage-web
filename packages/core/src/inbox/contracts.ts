import { defineContract } from "@triage-web/capability/contract";
import { Runtime, Schema } from "effect";

import {
  ActionSchema,
  InboxItemSchema,
  RunSchema,
  SourceHealthSchema,
  TagBadgeSchema,
  TodoSchema,
  TopicSchema,
} from "./model.js";

export class InboxError extends Schema.TaggedError<
  InboxError,
  { readonly brand: unique symbol }
>()("InboxError", {
  code: Schema.Literals(["storage", "invalid_cursor", "transport"]),
}) {
  override readonly [Runtime.errorReported] = false;

  override get message(): string {
    return `Inbox failed: ${this.code}`;
  }
}

export const SequenceSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0)
);

export const InboxDataSchema = Schema.Struct({
  account_tags: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  actions: Schema.Array(ActionSchema),
  items: Schema.Array(InboxItemSchema),
  run: RunSchema,
  sources: Schema.Array(SourceHealthSchema),
  tag_badges: Schema.optional(Schema.Record(Schema.String, TagBadgeSchema)),
  todos: Schema.Array(TodoSchema),
  topics: Schema.Array(TopicSchema),
});

export type InboxData = typeof InboxDataSchema.Type;

export const InboxVersionSchema = Schema.Struct({
  data: InboxDataSchema,
  seq: SequenceSchema,
});

export type InboxVersion = typeof InboxVersionSchema.Type;

export const SnapshotSchema = Schema.Struct({
  data: Schema.NullOr(InboxDataSchema),
  seq: SequenceSchema,
});

export type Snapshot = typeof SnapshotSchema.Type;

export const SyncSchema = Schema.Struct({
  changes: Schema.Array(InboxVersionSchema),
  hasMore: Schema.Boolean,
  seq: SequenceSchema,
});

export type Sync = typeof SyncSchema.Type;

export const ingestContract = defineContract("ingest", {
  annotations: { idempotent: false, readOnly: false },
  description: "Save a complete inbox run and return its sequence",
  failure: InboxError,
  input: InboxDataSchema,
  output: Schema.Struct({ itemCount: Schema.Int, seq: SequenceSchema }),
});

export const snapshotContract = defineContract("snapshot", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read the latest complete inbox run",
  failure: InboxError,
  input: Schema.Struct({}),
  output: SnapshotSchema,
});

export const syncContract = defineContract("sync", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read up to 100 complete replacement runs after a sequence",
  failure: InboxError,
  input: Schema.Struct({ since: SequenceSchema }),
  output: SyncSchema,
});
