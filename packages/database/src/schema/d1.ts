import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const bandValues = sql`('likely', 'sure', 'unsure')`;

const categoryValues = sql`('meeting', 'money', 'newsletter_promo', 'notification', 'person_waiting', 'product_alert', 'receipt', 'security')`;

const turnValues = sql`('me', 'seen', 'them')`;

const healthValues = sql`('failed', 'ok')`;

export const RunLogs = sqliteTable(
  "run_logs",
  {
    capability: text("capability").notNull(),
    failureTag: text("failure_tag"),
    id: text("id").primaryKey().notNull(),
    outcome: text("outcome").notNull(),
    personId: text("person_id").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    index("run_logs_person_recent_idx").on(
      table.personId,
      table.recordedAt,
      table.id
    ),
    check(
      "run_logs_outcome_check",
      sql`${table.outcome} IN ('Succeeded', 'Failed')`
    ),
    check(
      "run_logs_failure_tag_check",
      sql`(${table.outcome} = 'Succeeded' AND ${table.failureTag} IS NULL) OR (${table.outcome} = 'Failed' AND ${table.failureTag} IS NOT NULL)`
    ),
  ]
);

export const InboxBatches = sqliteTable("inbox_batches", {
  body: text("body").notNull(),
  seq: integer("seq").primaryKey({ autoIncrement: true }),
});

export const Runs = sqliteTable(
  "runs",
  {
    costUsd: real("cost_usd").notNull(),
    error: text("error"),
    id: text("id").primaryKey().notNull(),
    stage: text("stage"),
    state: text("state").notNull(),
  },
  (table) => [check("runs_state_check", sql`${table.state} IN ${healthValues}`)]
);

export const SourceHealth = sqliteTable(
  "source_health",
  {
    account: text("account").notNull(),
    reason: text("reason"),
    source: text("source").notNull(),
    state: text("state").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.source, table.account] }),
    check("source_health_state_check", sql`${table.state} IN ${healthValues}`),
  ]
);

export const InboxItems = sqliteTable(
  "inbox_items",
  {
    account: text("account").notNull(),
    band: text("band").notNull(),
    category: text("category").notNull(),
    confidence: real("confidence").notNull(),
    id: text("id").primaryKey().notNull(),
    lastMessageAt: text("last_message_at").notNull(),
    needsReply: real("needs_reply").notNull(),
    noise: real("noise").notNull(),
    score: real("score").notNull(),
    sender: text("sender").notNull(),
    source: text("source").notNull(),
    subject: text("subject").notNull(),
    threadId: text("thread_id").notNull(),
    unread: integer("unread", { mode: "boolean" }),
    url: text("url").notNull(),
    why: text("why").notNull(),
  },
  (table) => [
    uniqueIndex("inbox_items_thread_idx").on(
      table.source,
      table.account,
      table.threadId
    ),
    check("inbox_items_band_check", sql`${table.band} IN ${bandValues}`),
    check(
      "inbox_items_category_check",
      sql`${table.category} IN ${categoryValues}`
    ),
  ]
);

export const Messages = sqliteTable(
  "messages",
  {
    account: text("account").notNull(),
    body: text("body").notNull(),
    position: integer("position").notNull(),
    sender: text("sender").notNull(),
    sentAt: text("sent_at").notNull(),
    source: text("source").notNull(),
    threadId: text("thread_id").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.source, table.account, table.threadId, table.position],
    }),
  ]
);

export const Topics = sqliteTable(
  "topics",
  {
    account: text("account").notNull(),
    act: real("act"),
    band: text("band"),
    caseRef: text("case_ref"),
    category: text("category"),
    confidence: real("confidence"),
    due: text("due"),
    dueWhy: text("due_why"),
    id: text("id").primaryKey().notNull(),
    importance: integer("importance"),
    know: real("know"),
    lastMessageAt: text("last_message_at").notNull(),
    mine: real("mine"),
    needsReply: real("needs_reply"),
    noise: real("noise"),
    score: real("score").notNull(),
    sender: text("sender").notNull(),
    source: text("source").notNull(),
    subject: text("subject").notNull(),
    tag: text("tag").notNull(),
    threadId: text("thread_id").notNull(),
    turn: text("turn"),
    unread: integer("unread", { mode: "boolean" }),
    urgency: integer("urgency"),
    url: text("url").notNull(),
    why: text("why"),
  },
  (table) => [
    uniqueIndex("topics_thread_idx").on(
      table.source,
      table.account,
      table.threadId
    ),
    check("topics_band_check", sql`${table.band} IN ${bandValues}`),
    check("topics_category_check", sql`${table.category} IN ${categoryValues}`),
    check("topics_turn_check", sql`${table.turn} IN ${turnValues}`),
  ]
);

export const TopicMembers = sqliteTable(
  "topic_members",
  {
    account: text("account").notNull(),
    act: real("act").notNull(),
    body: text("body"),
    due: text("due"),
    importance: integer("importance").notNull(),
    isNew: integer("is_new", { mode: "boolean" }).notNull(),
    know: real("know").notNull(),
    lastMessageAt: text("last_message_at").notNull(),
    position: integer("position").notNull(),
    score: real("score").notNull(),
    sender: text("sender").notNull(),
    source: text("source").notNull(),
    subject: text("subject").notNull(),
    threadId: text("thread_id").notNull(),
    topicId: text("topic_id").notNull(),
    turn: text("turn").notNull(),
    urgency: integer("urgency").notNull(),
    url: text("url").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.topicId, table.position] }),
    check("topic_members_turn_check", sql`${table.turn} IN ${turnValues}`),
  ]
);

export const TopicSummaries = sqliteTable("topic_summaries", {
  due: text("due").notNull(),
  newValue: text("new_value").notNull(),
  nextAction: text("next_action").notNull(),
  topicId: text("topic_id").primaryKey().notNull(),
  what: text("what").notNull(),
  whoWaits: text("who_waits").notNull(),
  whyNow: text("why_now").notNull(),
});

export const TopicSummaryPeople = sqliteTable(
  "topic_summary_people",
  {
    item: integer("item").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    said: text("said").notNull(),
    topicId: text("topic_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.topicId, table.position] })]
);

export const TopicSummarySources = sqliteTable(
  "topic_summary_sources",
  {
    item: integer("item").notNull(),
    position: integer("position").notNull(),
    topicId: text("topic_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.topicId, table.position] })]
);

export const Todos = sqliteTable(
  "todos",
  {
    account: text("account").notNull(),
    body: text("body"),
    deliverable: real("deliverable"),
    id: text("id").primaryKey().notNull(),
    lastMessageAt: text("last_message_at").notNull(),
    sender: text("sender").notNull(),
    source: text("source").notNull(),
    subject: text("subject").notNull(),
    threadId: text("thread_id").notNull(),
    url: text("url").notNull(),
  },
  (table) => [
    uniqueIndex("todos_thread_idx").on(
      table.source,
      table.account,
      table.threadId
    ),
  ]
);

export const Actions = sqliteTable(
  "actions",
  {
    account: text("account").notNull(),
    at: text("at").notNull(),
    kind: text("kind").notNull(),
    label: text("label"),
    threadId: text("thread_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.account, table.threadId] }),
    check("actions_kind_check", sql`${table.kind} IN ('archive', 'label')`),
    check(
      "actions_label_check",
      sql`(${table.kind} = 'label' AND ${table.label} IS NOT NULL) OR (${table.kind} = 'archive' AND ${table.label} IS NULL)`
    ),
  ]
);

export const RankArchives = sqliteTable(
  "rank_archive",
  {
    account: text("account").notNull(),
    at: text("at").notNull(),
    lastMessageAt: text("last_message_at").notNull(),
    threadId: text("thread_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.account, table.threadId] })]
);

export const RankLabels = sqliteTable(
  "rank_label",
  {
    account: text("account").notNull(),
    at: text("at").notNull(),
    label: text("label").notNull(),
    threadId: text("thread_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.account, table.threadId] }),
    check(
      "rank_label_label_check",
      sql`${table.label} IN ('now', 'soon', 'fyi', 'noise')`
    ),
  ]
);

export const RankDefers = sqliteTable(
  "rank_defer",
  {
    account: text("account").notNull(),
    at: text("at").notNull(),
    mark: text("mark").notNull(),
    threadId: text("thread_id").notNull(),
    until: text("until").notNull(),
  },
  (table) => [primaryKey({ columns: [table.account, table.threadId] })]
);
