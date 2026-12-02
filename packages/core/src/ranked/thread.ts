import type { Message, Source } from "../inbox/model.js";
import { normalizeMatchValue } from "./model.js";
import type { ThreadMessage } from "./model.js";

export interface MessageSource {
  readonly from: string;
  readonly full?: readonly Message[] | null | undefined;
  readonly last_message_at: string;
  readonly text?: string | null | undefined;
}

export interface ThreadMember extends MessageSource {
  readonly source: Source;
  readonly subject: string;
}

interface Sourced {
  readonly context: string;
  readonly message: ThreadMessage;
  readonly second: string;
  readonly source: Source;
}

const sourceNames = {
  calendar: "Calendar",
  case: "Case",
  fireflies: "Fireflies",
  hypertask: "Hypertask",
  mail: "Mail",
  slack: "Slack",
  todo: "Todo",
  whatsapp: "WhatsApp",
} satisfies Record<Source, string>;

const maxSubject = 40;

const shorten = (value: string): string => {
  const subject = value.trim().replaceAll(/\s+/gu, " ");

  if (subject.length <= maxSubject) {
    return subject;
  }

  const cut = subject.slice(0, maxSubject);
  const space = cut.lastIndexOf(" ");
  const kept = space > maxSubject / 2 ? cut.slice(0, space) : cut;

  return `${kept.trimEnd()}…`;
};

const contextOf = (member: Pick<ThreadMember, "source" | "subject">) => {
  const subject = shorten(member.subject);
  const name = sourceNames[member.source];

  if (subject === "") {
    return name;
  }

  return member.source === "slack" ? subject : `${name} · ${subject}`;
};

const secondOf = (sentAt: string): string => {
  const millis = Date.parse(sentAt);

  return Number.isNaN(millis)
    ? sentAt.trim()
    : String(Math.floor(millis / 1000));
};

export const messagesOf = (source: MessageSource): readonly ThreadMessage[] => {
  if (source.full !== null && source.full !== undefined) {
    return source.full.map((message) => ({
      sender: message.f,
      sentAt: message.t,
      text: message.x,
    }));
  }

  const text = source.text ?? "";

  return text.trim() === ""
    ? []
    : [{ sender: source.from, sentAt: source.last_message_at, text }];
};

const sourcedOf = (member: ThreadMember): readonly Sourced[] => {
  const context = contextOf(member);

  return messagesOf(member).map((message) => ({
    context,
    message,
    second: secondOf(message.sentAt),
    source: member.source,
  }));
};

const isDuplicate = (left: Sourced, right: Sourced): boolean => {
  if (left.second !== right.second) {
    return false;
  }

  const todoMatchesSlack =
    (left.source === "todo" && right.source === "slack") ||
    (left.source === "slack" && right.source === "todo");

  return (
    todoMatchesSlack ||
    normalizeMatchValue(left.message.text) ===
      normalizeMatchValue(right.message.text)
  );
};

const richer = (kept: Sourced, next: Sourced): Sourced => {
  if ((kept.source === "todo") !== (next.source === "todo")) {
    return kept.source === "todo" ? next : kept;
  }

  return next.message.text.trim().length > kept.message.text.trim().length
    ? next
    : kept;
};

const dedupe = (messages: readonly Sourced[]): readonly Sourced[] => {
  const kept: Sourced[] = [];

  for (const next of messages) {
    const index = kept.findIndex((message) => isDuplicate(message, next));
    const current = kept[index];

    if (current === undefined) {
      kept.push(next);
    } else {
      kept[index] = richer(current, next);
    }
  }

  return kept;
};

const bySentAt = (left: Sourced, right: Sourced) =>
  left.message.sentAt.localeCompare(right.message.sentAt);

export const memberThread = (
  members: readonly ThreadMember[]
): readonly ThreadMessage[] => {
  const messages = dedupe(members.flatMap(sourcedOf)).toSorted(bySentAt);
  const labelled = new Set(messages.map((message) => message.context)).size > 1;

  return messages.map((sourced) =>
    labelled
      ? { ...sourced.message, context: sourced.context }
      : sourced.message
  );
};
