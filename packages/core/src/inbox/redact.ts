import {
  BandSchema,
  CategorySchema,
  SourceSchema,
  TurnSchema,
} from "./model.js";
import type {
  AccountError,
  ArchiveRecord,
  LabelRecord,
  Message,
  RankedRow,
  Run,
  SavedRun,
  SourceHealth,
  Todo,
  Topic,
  TopicMember,
  TopicSummary,
  TopicSummaryPerson,
} from "./model.js";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/u;

const PHONE = /^\+?[\d][\d\s().-]{6,}\d$/u;

const OWNER = new Set(["Valentin", "Valentin Yeo"]);

const alias = (
  aliases: Map<string, string>,
  label: (position: number) => string,
  value: string
): string => {
  const existing = aliases.get(value);

  if (existing !== undefined) {
    return existing;
  }

  const created = label(aliases.size + 1);

  aliases.set(value, created);

  return created;
};

class Redactor {
  private readonly accounts = new Map<string, string>();

  private readonly groups = new Map<string, string>();

  private readonly people = new Map<string, string>();

  private readonly prose = new Map<string, string>();

  private readonly threads = new Map<string, string>();

  private readonly urls = new Map<string, string>();

  account(value: string): string {
    if (EMAIL.test(value)) {
      return alias(
        this.accounts,
        (position) => `account${position}@example.invalid`,
        value
      );
    }

    if (value.endsWith(".slack.com")) {
      return alias(
        this.accounts,
        (position) => `workspace${position}.slack.com`,
        value
      );
    }

    return value;
  }

  person(value: string): string {
    const trimmed = value.trim();

    if (trimmed.length === 0) {
      return "";
    }

    const parts = trimmed.split(/,\s*/u);

    if (parts.length > 1) {
      return parts.map((part) => this.person(part)).join(", ");
    }

    if (EMAIL.test(trimmed)) {
      return alias(
        this.people,
        (position) => `person${position}@example.invalid`,
        trimmed
      );
    }

    if (PHONE.test(trimmed)) {
      return alias(
        this.people,
        (position) => `+1555000${String(position).padStart(4, "0")}`,
        trimmed
      );
    }

    if (OWNER.has(trimmed)) {
      return "Owner";
    }

    return alias(this.people, (position) => `Person ${position}`, trimmed);
  }

  text(kind: string, value: string): string {
    if (value.length === 0) {
      return "";
    }

    return alias(
      this.prose,
      (position) => `${kind} ${position} (redacted)`,
      `${kind}\u0000${value}`
    );
  }

  thread(value: string): string {
    return alias(this.threads, (position) => `thread-${position}`, value);
  }

  url(value: string): string {
    return alias(
      this.urls,
      (position) => `https://example.invalid/${position}`,
      value
    );
  }

  group(value: string): string {
    return alias(this.groups, (position) => `group-${position}`, value);
  }
}

const redactMessage = (redactor: Redactor, message: Message): Message => ({
  f: redactor.person(message.f),
  t: message.t,
  x: redactor.text("text", message.x),
});

const redactFull = (
  redactor: Redactor,
  full: readonly Message[] | null
): readonly Message[] | null =>
  full === null
    ? null
    : full.map((message) => redactMessage(redactor, message));

const redactRow = (redactor: Redactor, row: RankedRow): RankedRow => ({
  account: redactor.account(row.account),
  band: row.band,
  category: row.category,
  confidence: row.confidence,
  from: redactor.person(row.from),
  full: row.full === undefined ? undefined : redactFull(redactor, row.full),
  last_message_at: row.last_message_at,
  needs_reply: row.needs_reply,
  noise: row.noise,
  score: row.score,
  source: row.source,
  subject: redactor.text("subject", row.subject),
  text:
    row.text === undefined || row.text === null
      ? row.text
      : redactor.text("text", row.text),
  thread_id: redactor.thread(row.thread_id),
  unread: row.unread,
  url: redactor.url(row.url),
  why: redactor.text("why", row.why),
});

const redactAccountError = (
  redactor: Redactor,
  error: AccountError
): AccountError => ({
  account: redactor.account(error.account),
  error: redactor.text("error", error.error),
});

const redactSummaryPerson = (
  redactor: Redactor,
  person: TopicSummaryPerson
): TopicSummaryPerson => ({
  item: person.item,
  name: redactor.person(person.name),
  said: redactor.text("said", person.said),
});

const redactSummary = (
  redactor: Redactor,
  summary: TopicSummary
): TopicSummary => ({
  due: summary.due,
  new: redactor.text("new", summary.new),
  next_action: redactor.text("action", summary.next_action),
  people: summary.people.map((person) => redactSummaryPerson(redactor, person)),
  sources: summary.sources,
  what: redactor.text("what", summary.what),
  who_waits: redactor.person(summary.who_waits),
  why_now: redactor.text("why", summary.why_now),
});

const redactMember = (
  redactor: Redactor,
  member: TopicMember
): TopicMember => ({
  account: redactor.account(member.account),
  act: member.act,
  due: member.due,
  from: redactor.person(member.from),
  full: redactFull(redactor, member.full),
  i: member.i,
  know: member.know,
  last_message_at: member.last_message_at,
  new: member.new,
  score: member.score,
  source: member.source,
  subject: redactor.text("subject", member.subject),
  text: member.text === null ? null : redactor.text("text", member.text),
  thread_id: redactor.thread(member.thread_id),
  turn: member.turn,
  u: member.u,
  url: redactor.url(member.url),
});

const redactMembers = (
  redactor: Redactor,
  members: readonly TopicMember[] | null | undefined
): readonly TopicMember[] | null | undefined => {
  if (members === undefined || members === null) {
    return members;
  }

  return members.map((member) => redactMember(redactor, member));
};

const redactSummaryOrNull = (
  redactor: Redactor,
  summary: TopicSummary | null | undefined
): TopicSummary | null | undefined => {
  if (summary === undefined || summary === null) {
    return summary;
  }

  return redactSummary(redactor, summary);
};

const redactTopic = (redactor: Redactor, topic: Topic): Topic => ({
  account: redactor.account(topic.account),
  act: topic.act,
  band: topic.band,
  case:
    topic.case === undefined ? undefined : redactor.text("case", topic.case),
  category: topic.category,
  confidence: topic.confidence,
  due: topic.due,
  due_why:
    topic.due_why === undefined
      ? undefined
      : redactor.text("due", topic.due_why),
  from: redactor.person(topic.from),
  i: topic.i,
  know: topic.know,
  last_message_at: topic.last_message_at,
  members: redactMembers(redactor, topic.members),
  mine: topic.mine,
  needs_reply: topic.needs_reply,
  noise: topic.noise,
  score: topic.score,
  source: topic.source,
  subject: redactor.text("subject", topic.subject),
  summary: redactSummaryOrNull(redactor, topic.summary),
  tag: redactor.group(topic.tag),
  thread_id: redactor.thread(topic.thread_id),
  turn: topic.turn,
  u: topic.u,
  unread: topic.unread,
  url: redactor.url(topic.url),
  why:
    topic.why === undefined || topic.why === null
      ? topic.why
      : redactor.text("why", topic.why),
});

const redactTodo = (redactor: Redactor, todo: Todo): Todo => ({
  account: redactor.account(todo.account),
  deliverable: todo.deliverable,
  from: redactor.person(todo.from),
  full: todo.full.map((message) => redactMessage(redactor, message)),
  last_message_at: todo.last_message_at,
  source: todo.source,
  subject: redactor.text("subject", todo.subject),
  text: todo.text === null ? null : redactor.text("text", todo.text),
  thread_id: redactor.thread(todo.thread_id),
  url: redactor.url(todo.url),
});

const redactLabelRecord = (
  redactor: Redactor,
  label: LabelRecord
): LabelRecord => ({
  account: redactor.account(label.account),
  at: label.at,
  label: label.label,
  thread_id: redactor.thread(label.thread_id),
});

const redactArchiveRecord = (
  redactor: Redactor,
  archive: ArchiveRecord
): ArchiveRecord => ({
  account: redactor.account(archive.account),
  at: archive.at,
  thread_id: redactor.thread(archive.thread_id),
});

const redactRun = (redactor: Redactor, run: Run): Run => ({
  cost_usd: run.cost_usd,
  error:
    run.error === undefined ? undefined : redactor.text("error", run.error),
  id: run.id,
  stage:
    run.stage === undefined ? undefined : redactor.text("stage", run.stage),
  state: run.state,
});

const redactSourceHealth = (
  redactor: Redactor,
  health: SourceHealth
): SourceHealth => ({
  account: redactor.account(health.account),
  reason:
    health.reason === undefined
      ? undefined
      : redactor.text("reason", health.reason),
  source: health.source,
  state: health.state,
});

export const redactSavedRun = (saved: SavedRun): SavedRun => {
  const redactor = new Redactor();

  return {
    labels: {
      archive: saved.labels.archive.map((archive) =>
        redactArchiveRecord(redactor, archive)
      ),
      labels: saved.labels.labels.map((label) =>
        redactLabelRecord(redactor, label)
      ),
    },
    priorities: {
      items: saved.priorities.items.map((topic) =>
        redactTopic(redactor, topic)
      ),
    },
    ranked: {
      errors: saved.ranked.errors.map((error) =>
        redactAccountError(redactor, error)
      ),
      items: saved.ranked.items.map((row) => redactRow(redactor, row)),
    },
    run: {
      run: redactRun(redactor, saved.run.run),
      sources: saved.run.sources.map((health) =>
        redactSourceHealth(redactor, health)
      ),
    },
    todos: {
      account: redactor.account(saved.todos.account),
      error:
        saved.todos.error === null
          ? null
          : redactor.text("error", saved.todos.error),
      items: saved.todos.items.map((todo) => redactTodo(redactor, todo)),
    },
  };
};

const pushWhen = (values: string[], value: string): void => {
  if (value.length >= 3) {
    values.push(value);
  }
};

const collectMessage = (values: string[], message: Message): void => {
  pushWhen(values, message.f);
  pushWhen(values, message.x);
};

const collectAccount = (values: string[], account: string): void => {
  if (account.includes("@") || account.endsWith(".slack.com")) {
    pushWhen(values, account);
  }
};

const collectRow = (values: string[], row: RankedRow): void => {
  collectAccount(values, row.account);
  pushWhen(values, row.from);
  pushWhen(values, row.subject);
  pushWhen(values, row.url);
  pushWhen(values, row.why);
  pushWhen(values, row.text ?? "");

  for (const message of row.full ?? []) {
    collectMessage(values, message);
  }
};

const collectTopic = (values: string[], topic: Topic): void => {
  collectAccount(values, topic.account);
  pushWhen(values, topic.case ?? "");
  pushWhen(values, topic.subject);
  pushWhen(values, topic.tag);
  pushWhen(values, topic.url);

  for (const member of topic.members ?? []) {
    collectAccount(values, member.account);
    pushWhen(values, member.from);
    pushWhen(values, member.subject);
    pushWhen(values, member.url);

    if (member.text !== null) {
      pushWhen(values, member.text);
    }

    for (const message of member.full ?? []) {
      collectMessage(values, message);
    }
  }

  if (topic.summary !== null && topic.summary !== undefined) {
    pushWhen(values, topic.summary.new);
    pushWhen(values, topic.summary.what);
    pushWhen(values, topic.summary.why_now);
    pushWhen(values, topic.summary.next_action);
    pushWhen(values, topic.summary.who_waits);

    for (const person of topic.summary.people) {
      pushWhen(values, person.name);
      pushWhen(values, person.said);
    }
  }
};

export const savedRunPrivateValues = (saved: SavedRun): readonly string[] => {
  const values: string[] = [];

  for (const row of saved.ranked.items) {
    collectRow(values, row);
  }

  for (const topic of saved.priorities.items) {
    collectTopic(values, topic);
  }

  for (const todo of saved.todos.items) {
    pushWhen(values, todo.subject);
    pushWhen(values, todo.text ?? "");
    pushWhen(values, todo.from);
    pushWhen(values, todo.url);

    for (const message of todo.full) {
      collectMessage(values, message);
    }
  }

  for (const health of saved.run.sources) {
    collectAccount(values, health.account);

    if (health.reason !== undefined) {
      pushWhen(values, health.reason);
    }
  }

  for (const error of saved.ranked.errors) {
    collectAccount(values, error.account);
  }

  return [...new Set(values)];
};

const STRUCTURAL = new Set<string>([
  ...BandSchema.literals,
  ...CategorySchema.literals,
  ...SourceSchema.literals,
  ...TurnSchema.literals,
  "archive",
  "failed",
  "label",
  "ok",
]);

export const findLeaks = (
  safeJson: string,
  privateValues: readonly string[]
): readonly string[] =>
  privateValues.filter(
    (value) => !STRUCTURAL.has(value) && safeJson.includes(value)
  );
