import { Schema } from "effect";

export const SourceSchema = Schema.Literals([
  "calendar",
  "case",
  "fireflies",
  "hypertask",
  "mail",
  "slack",
  "todo",
  "whatsapp",
]);

export type Source = typeof SourceSchema.Type;

export const BandSchema = Schema.Literals(["likely", "sure", "unsure"]);

export type Band = typeof BandSchema.Type;

export const TurnSchema = Schema.Literals(["me", "seen", "them"]);

export type Turn = typeof TurnSchema.Type;

export const CategorySchema = Schema.Literals([
  "meeting",
  "money",
  "newsletter_promo",
  "notification",
  "person_waiting",
  "product_alert",
  "receipt",
  "security",
]);

export type Category = typeof CategorySchema.Type;

export const MessageSchema = Schema.Struct({
  f: Schema.String,
  t: Schema.String,
  x: Schema.String,
});

export type Message = typeof MessageSchema.Type;

export const JudgementSchema = Schema.Struct({
  band: BandSchema,
  category: CategorySchema,
  confidence: Schema.Finite,
  needs_reply: Schema.Finite,
  noise: Schema.Finite,
  score: Schema.Finite,
  why: Schema.String,
});

export type Judgement = typeof JudgementSchema.Type;

export const InboxItemSchema = Schema.Struct({
  account: Schema.String,
  from: Schema.String,
  full: Schema.optional(Schema.NullOr(Schema.Array(MessageSchema))),
  judgement: JudgementSchema,
  last_message_at: Schema.String,
  source: SourceSchema,
  subject: Schema.String,
  text: Schema.optional(Schema.NullOr(Schema.String)),
  thread_id: Schema.String,
  unread: Schema.NullOr(Schema.Boolean),
  url: Schema.String,
});

export type InboxItem = typeof InboxItemSchema.Type;

export const RankedRowSchema = Schema.Struct({
  account: Schema.String,
  band: BandSchema,
  category: CategorySchema,
  confidence: Schema.Finite,
  from: Schema.String,
  full: Schema.optional(Schema.NullOr(Schema.Array(MessageSchema))),
  last_message_at: Schema.String,
  needs_reply: Schema.Finite,
  noise: Schema.Finite,
  score: Schema.Finite,
  source: SourceSchema,
  subject: Schema.String,
  text: Schema.optional(Schema.NullOr(Schema.String)),
  thread_id: Schema.String,
  unread: Schema.NullOr(Schema.Boolean),
  url: Schema.String,
  why: Schema.String,
});

export type RankedRow = typeof RankedRowSchema.Type;

export const AccountErrorSchema = Schema.Struct({
  account: Schema.String,
  error: Schema.String,
});

export type AccountError = typeof AccountErrorSchema.Type;

export const RankedFileSchema = Schema.Struct({
  errors: Schema.Array(AccountErrorSchema),
  items: Schema.Array(RankedRowSchema),
});

export type RankedFile = typeof RankedFileSchema.Type;

export const toInboxItems = (file: RankedFile): readonly InboxItem[] =>
  file.items.map((row): InboxItem => ({
    account: row.account,
    from: row.from,
    full: row.full,
    judgement: {
      band: row.band,
      category: row.category,
      confidence: row.confidence,
      needs_reply: row.needs_reply,
      noise: row.noise,
      score: row.score,
      why: row.why,
    },
    last_message_at: row.last_message_at,
    source: row.source,
    subject: row.subject,
    text: row.text,
    thread_id: row.thread_id,
    unread: row.unread,
    url: row.url,
  }));

export const TopicSummaryPersonSchema = Schema.Struct({
  item: Schema.Int,
  name: Schema.String,
  said: Schema.String,
});

export type TopicSummaryPerson = typeof TopicSummaryPersonSchema.Type;

export const TopicSummarySchema = Schema.Struct({
  due: Schema.String,
  new: Schema.String,
  next_action: Schema.String,
  people: Schema.Array(TopicSummaryPersonSchema),
  sources: Schema.Array(Schema.Int),
  what: Schema.String,
  who_waits: Schema.String,
  why_now: Schema.String,
});

export type TopicSummary = typeof TopicSummarySchema.Type;

export const TopicMemberSchema = Schema.Struct({
  account: Schema.String,
  act: Schema.Finite,
  due: Schema.NullOr(Schema.String),
  from: Schema.String,
  full: Schema.NullOr(Schema.Array(MessageSchema)),
  i: Schema.Int,
  know: Schema.Finite,
  last_message_at: Schema.String,
  new: Schema.Boolean,
  score: Schema.Finite,
  source: SourceSchema,
  subject: Schema.String,
  text: Schema.NullOr(Schema.String),
  thread_id: Schema.String,
  turn: TurnSchema,
  u: Schema.Int,
  url: Schema.String,
});

export type TopicMember = typeof TopicMemberSchema.Type;

export const TopicSchema = Schema.Struct({
  account: Schema.String,
  act: Schema.optional(Schema.Finite),
  band: Schema.optional(BandSchema),
  case: Schema.optional(Schema.String),
  category: Schema.optional(CategorySchema),
  confidence: Schema.optional(Schema.Finite),
  due: Schema.optional(Schema.NullOr(Schema.String)),
  due_why: Schema.optional(Schema.String),
  from: Schema.String,
  i: Schema.optional(Schema.Int),
  know: Schema.optional(Schema.Finite),
  last_message_at: Schema.String,
  members: Schema.optional(Schema.NullOr(Schema.Array(TopicMemberSchema))),
  mine: Schema.optional(Schema.Finite),
  needs_reply: Schema.optional(Schema.Finite),
  noise: Schema.NullOr(Schema.Finite),
  score: Schema.Finite,
  source: SourceSchema,
  subject: Schema.String,
  summary: Schema.optional(Schema.NullOr(TopicSummarySchema)),
  tag: Schema.String,
  thread_id: Schema.String,
  turn: Schema.optional(Schema.NullOr(TurnSchema)),
  u: Schema.optional(Schema.Int),
  unread: Schema.NullOr(Schema.Boolean),
  url: Schema.String,
  why: Schema.optional(Schema.NullOr(Schema.String)),
});

export type Topic = typeof TopicSchema.Type;

export const TagBadgeSchema = Schema.Struct({
  bg: Schema.optional(Schema.NullOr(Schema.String)),
  fg: Schema.optional(Schema.NullOr(Schema.String)),
  icon: Schema.optional(Schema.NullOr(Schema.String)),
});

export type TagBadge = typeof TagBadgeSchema.Type;

export const PrioritiesFileSchema = Schema.Struct({
  items: Schema.Array(TopicSchema),
});

export type PrioritiesFile = typeof PrioritiesFileSchema.Type;

export const TodoSchema = Schema.Struct({
  account: Schema.String,
  deliverable: Schema.optional(Schema.Finite),
  from: Schema.String,
  full: Schema.Array(MessageSchema),
  last_message_at: Schema.String,
  source: SourceSchema,
  subject: Schema.String,
  text: Schema.NullOr(Schema.String),
  thread_id: Schema.String,
  url: Schema.String,
});

export type Todo = typeof TodoSchema.Type;

export const TodosFileSchema = Schema.Struct({
  account: Schema.String,
  error: Schema.NullOr(Schema.String),
  items: Schema.Array(TodoSchema),
});

export type TodosFile = typeof TodosFileSchema.Type;

export const LabelRecordSchema = Schema.Struct({
  account: Schema.String,
  at: Schema.String,
  label: Schema.String,
  thread_id: Schema.String,
});

export type LabelRecord = typeof LabelRecordSchema.Type;

export const ArchiveRecordSchema = Schema.Struct({
  account: Schema.String,
  at: Schema.String,
  thread_id: Schema.String,
});

export type ArchiveRecord = typeof ArchiveRecordSchema.Type;

export const LabelsFileSchema = Schema.Struct({
  archive: Schema.Array(ArchiveRecordSchema),
  labels: Schema.Array(LabelRecordSchema),
});

export type LabelsFile = typeof LabelsFileSchema.Type;

export const LabelActionSchema = Schema.Struct({
  account: Schema.String,
  at: Schema.String,
  kind: Schema.Literals(["label"]),
  label: Schema.String,
  thread_id: Schema.String,
});

export type LabelAction = typeof LabelActionSchema.Type;

export const ArchiveActionSchema = Schema.Struct({
  account: Schema.String,
  at: Schema.String,
  kind: Schema.Literals(["archive"]),
  thread_id: Schema.String,
});

export type ArchiveAction = typeof ArchiveActionSchema.Type;

export const ActionSchema = Schema.Union([
  LabelActionSchema,
  ArchiveActionSchema,
]);

export type Action = typeof ActionSchema.Type;

export const RunSchema = Schema.Struct({
  cost_usd: Schema.Finite,
  error: Schema.optional(Schema.String),
  id: Schema.String,
  stage: Schema.optional(Schema.String),
  state: Schema.Literals(["failed", "ok"]),
});

export type Run = typeof RunSchema.Type;

export const SourceHealthSchema = Schema.Struct({
  account: Schema.String,
  reason: Schema.optional(Schema.String),
  source: SourceSchema,
  state: Schema.Literals(["failed", "ok"]),
});

export type SourceHealth = typeof SourceHealthSchema.Type;

export const RunFileSchema = Schema.Struct({
  run: RunSchema,
  sources: Schema.Array(SourceHealthSchema),
});

export type RunFile = typeof RunFileSchema.Type;

export interface SavedRun {
  readonly labels: LabelsFile;
  readonly priorities: PrioritiesFile;
  readonly ranked: RankedFile;
  readonly run: RunFile;
  readonly todos: TodosFile;
}

export interface InboxSnapshot {
  readonly actions: readonly Action[];
  readonly items: readonly InboxItem[];
  readonly run: Run;
  readonly sources: readonly SourceHealth[];
  readonly todos: readonly Todo[];
  readonly topics: readonly Topic[];
}

export const toActions = (file: LabelsFile): readonly Action[] => [
  ...file.labels.map((label): Action => ({
    account: label.account,
    at: label.at,
    kind: "label",
    label: label.label,
    thread_id: label.thread_id,
  })),
  ...file.archive.map((archive): Action => ({
    account: archive.account,
    at: archive.at,
    kind: "archive",
    thread_id: archive.thread_id,
  })),
];
