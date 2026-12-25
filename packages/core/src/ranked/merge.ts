import { Schema } from "effect";

import { hasNewerActivity } from "../brief/merge.js";
import type {
  BriefItem,
  BriefMark,
  BriefRun,
  BriefSnapshot,
} from "../brief/model.js";
import type { InboxData } from "../inbox/contracts.js";
import type { Category, InboxItem, Source, Topic } from "../inbox/model.js";
import {
  TierSchema,
  canSyncMailboxArchive,
  compareIncidents,
  formatIncidentNumber,
  ruleMatchKey,
  uniqueItemIds,
} from "./model.js";
import type {
  AppliedRule,
  ArchiveReason,
  FeedSource,
  FeedbackSnapshot,
  Incident,
  IncidentSummary,
  InboxRule,
  ProjectBadge,
  RankedInbox,
  ThreadMessage,
  Tier,
  TierOverride,
} from "./model.js";
import { projectResolver } from "./project.js";
import type { ProjectResolver } from "./project.js";
import { memberThread, messagesOf } from "./thread.js";

export const NOW_SCORE = 70;

export const SOON_SCORE = 40;

export const NOISE_FLOOR = 0.7;

const noiseCategories = new Set<Category>(["newsletter_promo", "receipt"]);

const briefTiers = {
  act_now: "now",
  client: "soon",
  needs_reply: "soon",
  schedule: "fyi",
} satisfies Record<BriefItem["section"], Tier>;

export interface Candidate {
  readonly account: string;
  readonly body: string;
  readonly channel: string | null;
  readonly headline: string;
  readonly id: string;
  readonly messages: readonly ThreadMessage[];
  readonly occurredAt: string;
  readonly predictedTier: Tier;
  readonly project: ProjectBadge | null;
  readonly score: number;
  readonly sender: string;
  readonly source: Source;
  readonly summary: IncidentSummary | null;
  readonly upstreamArchived: boolean;
  readonly url: string | null;
  readonly why: string;
}

export interface FeedBase {
  readonly candidates: readonly Candidate[];
  readonly clearedSummary: string | null;
  readonly sources: readonly FeedSource[];
  readonly updatedAt: string | null;
}

export interface MergeRankedInboxInput {
  readonly batch: InboxData | null;
  readonly brief: BriefSnapshot;
  readonly feedback: FeedbackSnapshot;
  readonly incidentNumbers?: ReadonlyMap<string, number>;
  readonly nowIso: string;
}

export type FeedSnapshot = Pick<MergeRankedInboxInput, "batch" | "brief">;

const threadKey = (source: string, account: string, threadId: string) =>
  `${source}:${account}:${threadId}`;

const actionKey = (account: string, threadId: string) =>
  `${account}\u0000${threadId}`;

export const predictTier = (
  score: number,
  noise: number | null,
  label: Tier | null
): Tier => {
  if (label !== null) {
    return label;
  }

  if (noise !== null && noise >= NOISE_FLOOR) {
    return "noise";
  }

  if (score >= NOW_SCORE) {
    return "now";
  }

  return score >= SOON_SCORE ? "soon" : "fyi";
};

const isTier = Schema.is(TierSchema);

const bySentAt = (left: ThreadMessage, right: ThreadMessage) =>
  left.sentAt.localeCompare(right.sentAt);

const nonEmpty = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === "" ? null : value;

const bodyOf = (
  text: string | null | undefined,
  messages: readonly ThreadMessage[]
): string =>
  nonEmpty(text)?.trim() ??
  nonEmpty(
    messages.findLast((message) => nonEmpty(message.text) !== null)?.text
  )?.trim() ??
  "";

const itemMessages = (item: InboxItem | undefined): readonly ThreadMessage[] =>
  item === undefined ? [] : messagesOf(item).toSorted(bySentAt);

const trimmed = (value: string | null | undefined) =>
  nonEmpty(value)?.trim() ?? null;

const summaryOf = (topic: Topic): IncidentSummary | null => {
  const { summary } = topic;

  if (summary === null || summary === undefined) {
    return null;
  }

  const headline = trimmed(summary.why_now) ?? trimmed(summary.what) ?? "";

  const bullets = new Set(
    [summary.what, summary.new, summary.next_action].flatMap((text) => {
      const bullet = trimmed(text);

      return bullet === null || bullet === headline ? [] : [bullet];
    })
  );

  return headline === "" && bullets.size === 0
    ? null
    : {
        bullets: [...bullets],
        due: trimmed(summary.due),
        headline,
        whoWaits: trimmed(summary.who_waits),
      };
};

const conversationName = /^(?:#|dm:|group:)/iu;

const isConversation = (topic: Topic): boolean =>
  topic.source === "slack" ||
  topic.source === "whatsapp" ||
  conversationName.test(topic.subject);

const titleOf = (topic: Topic): Pick<Candidate, "channel" | "headline"> => {
  const caseTitle = topic.case === topic.subject ? null : nonEmpty(topic.case);

  return caseTitle !== null && isConversation(topic)
    ? { channel: nonEmpty(topic.subject), headline: caseTitle }
    : { channel: caseTitle, headline: topic.subject };
};

const topicCandidate = (
  topic: Topic,
  labels: ReadonlyMap<string, Tier>,
  archived: ReadonlySet<string>,
  projectFor: ProjectResolver,
  item: InboxItem | undefined
): Candidate => {
  const members = topic.members ?? [];
  const key = actionKey(topic.account, topic.thread_id);
  const thread = memberThread(members);
  const messages = thread.length > 0 ? thread : itemMessages(item);
  const { channel, headline } = titleOf(topic);

  return {
    account: topic.account,
    body: nonEmpty(topic.summary?.what) ?? bodyOf(item?.text, messages),
    channel,
    headline,
    id: threadKey(topic.source, topic.account, topic.thread_id),
    messages,
    occurredAt: topic.last_message_at,
    predictedTier: predictTier(
      topic.score,
      topic.noise,
      labels.get(key) ?? null
    ),
    project: projectFor(topic.account, topic.tag),
    score: topic.score,
    sender:
      nonEmpty(topic.from) ??
      members.map((member) => member.from).find((from) => from !== "") ??
      "",
    source: topic.source,
    summary: summaryOf(topic),
    upstreamArchived: archived.has(key),
    url: nonEmpty(topic.url),
    why: nonEmpty(topic.why) ?? "",
  };
};

const itemCandidate = (
  item: InboxItem,
  labels: ReadonlyMap<string, Tier>,
  archived: ReadonlySet<string>,
  projectFor: ProjectResolver
): Candidate => {
  const key = actionKey(item.account, item.thread_id);
  const label = labels.get(key) ?? null;
  const messages = itemMessages(item);

  return {
    account: item.account,
    body: bodyOf(item.text, messages),
    channel: null,
    headline: item.subject,
    id: threadKey(item.source, item.account, item.thread_id),
    messages,
    occurredAt: item.last_message_at,
    predictedTier:
      label === null && noiseCategories.has(item.judgement.category)
        ? "noise"
        : predictTier(item.judgement.score, item.judgement.noise, label),
    project: projectFor(item.account),
    score: item.judgement.score,
    sender: item.from,
    source: item.source,
    summary: null,
    upstreamArchived: archived.has(key),
    url: nonEmpty(item.url),
    why: item.judgement.why,
  };
};

const topicThreads = (topics: readonly Topic[]) =>
  new Set(
    topics.flatMap((topic) => [
      threadKey(topic.source, topic.account, topic.thread_id),
      ...(topic.members ?? []).map((member) =>
        threadKey(member.source, member.account, member.thread_id)
      ),
    ])
  );

export const feedFromBatch = (data: InboxData): FeedBase => {
  const labels = new Map<string, Tier>();
  const archived = new Set<string>();

  for (const action of data.actions) {
    const key = actionKey(action.account, action.thread_id);

    if (action.kind === "archive") {
      archived.add(key);
    } else if (isTier(action.label)) {
      labels.set(key, action.label);
    }
  }

  const projectFor = projectResolver(data);
  const covered = topicThreads(data.topics);

  const itemsByThread = new Map(
    data.items.map((item) => [
      threadKey(item.source, item.account, item.thread_id),
      item,
    ])
  );

  const topics = data.topics.map((topic) =>
    topicCandidate(
      topic,
      labels,
      archived,
      projectFor,
      itemsByThread.get(threadKey(topic.source, topic.account, topic.thread_id))
    )
  );

  const items = data.items.flatMap((item) =>
    covered.has(threadKey(item.source, item.account, item.thread_id))
      ? []
      : [itemCandidate(item, labels, archived, projectFor)]
  );

  return {
    candidates: [...topics, ...items],
    clearedSummary: null,
    sources: data.sources.map((source) => ({
      account: source.account,
      count: null,
      reason: source.reason ?? null,
      source: source.source,
      status: source.state === "failed" ? "fail" : "ok",
    })),
    updatedAt: null,
  };
};

const briefCandidate =
  (clientNames: ReadonlyMap<string, string>) =>
  (item: BriefItem): Candidate => ({
    account: item.account,
    body: "",
    channel: item.clientSlug,
    headline: item.headline,
    id: item.id,
    messages: [],
    occurredAt: item.occurredAt,
    predictedTier: briefTiers[item.section],
    project: null,
    score: Math.max(0, 100 - item.position),
    sender:
      item.clientSlug === null ? "" : (clientNames.get(item.clientSlug) ?? ""),
    source: item.source,
    summary: null,
    upstreamArchived: false,
    url: item.url,
    why: item.detail,
  });

const briefSources = (run: BriefRun | null): readonly FeedSource[] =>
  run === null ? [] : run.sources;

export const feedFromBrief = (brief: BriefSnapshot): FeedBase => {
  const clientNames = new Map(
    brief.clients.map((client) => [client.slug, client.name])
  );

  return {
    candidates: brief.items.map(briefCandidate(clientNames)),
    clearedSummary: brief.run?.clearedSummary ?? null,
    sources: briefSources(brief.run),
    updatedAt: brief.run?.publishedAt ?? null,
  };
};

const feedBaseOf = ({ batch, brief }: FeedSnapshot): FeedBase =>
  batch === null ? feedFromBrief(brief) : feedFromBatch(batch);

const byOldest = (left: Candidate, right: Candidate) =>
  left.occurredAt.localeCompare(right.occurredAt) ||
  left.id.localeCompare(right.id);

const oldestFirst = (base: FeedBase): readonly string[] =>
  uniqueItemIds(
    base.candidates.toSorted(byOldest).map((candidate) => candidate.id)
  );

export const incidentNumberCandidates = (
  snapshot: FeedSnapshot
): readonly string[] => oldestFirst(feedBaseOf(snapshot));

interface Resolved {
  readonly appliedRule: AppliedRule | null;
  readonly overridden: boolean;
  readonly tier: Tier;
}

const matchingRule = (
  candidate: Candidate,
  rules: ReadonlyMap<string, InboxRule>
): InboxRule | null => {
  const sender = nonEmpty(candidate.sender);
  const channel = nonEmpty(candidate.channel);

  const senderRule =
    sender === null ? undefined : rules.get(ruleMatchKey("sender", sender));

  const channelRule =
    channel === null ? undefined : rules.get(ruleMatchKey("channel", channel));

  return senderRule ?? channelRule ?? null;
};

const resolveTier = (
  candidate: Candidate,
  override: TierOverride | undefined,
  rule: InboxRule | null
): Resolved => {
  if (override !== undefined) {
    return { appliedRule: null, overridden: true, tier: override.tier };
  }

  if (rule !== null) {
    return {
      appliedRule: {
        id: rule.id,
        label: rule.label,
        scope: rule.scope,
        tier: rule.tier,
      },
      overridden: false,
      tier: rule.tier,
    };
  }

  return {
    appliedRule: null,
    overridden: false,
    tier: candidate.predictedTier,
  };
};

type Bucket =
  | { readonly kind: "inbox" }
  | { readonly kind: "deferred"; readonly until: string }
  | { readonly kind: "archived"; readonly reason: ArchiveReason };

const bucketOf = (
  candidate: Candidate,
  resolved: Resolved,
  mark: BriefMark | undefined,
  nowIso: string
): Bucket => {
  if (
    mark?.kind === "done" &&
    !hasNewerActivity(candidate.occurredAt, mark.updatedAt)
  ) {
    return { kind: "archived", reason: "done" };
  }

  if (
    mark?.kind === "archive" &&
    mark.syncState !== "failed" &&
    !hasNewerActivity(candidate.occurredAt, mark.updatedAt)
  ) {
    return { kind: "archived", reason: "archived" };
  }

  if (
    mark?.kind === "defer" &&
    mark.deferUntil !== null &&
    mark.deferUntil > nowIso
  ) {
    return { kind: "deferred", until: mark.deferUntil };
  }

  if (candidate.upstreamArchived) {
    return { kind: "archived", reason: "archived" };
  }

  if (resolved.tier === "noise") {
    return {
      kind: "archived",
      reason: resolved.appliedRule === null ? "noise" : "rule",
    };
  }

  return { kind: "inbox" };
};

const incidentOf = (
  candidate: Candidate,
  resolved: Resolved,
  bucket: Bucket,
  incidentNumber: number | undefined
): Incident => ({
  account: candidate.account,
  appliedRule: resolved.appliedRule,
  archiveReason: bucket.kind === "archived" ? bucket.reason : null,
  body: candidate.body,
  canSyncMailboxArchive: canSyncMailboxArchive(candidate.id, candidate.account),
  channel: candidate.channel,
  deferUntil: bucket.kind === "deferred" ? bucket.until : null,
  headline: candidate.headline,
  id: candidate.id,
  incidentNumber:
    incidentNumber === undefined ? "" : formatIncidentNumber(incidentNumber),
  messages: candidate.messages,
  occurredAt: candidate.occurredAt,
  overridden: resolved.overridden,
  predictedTier: candidate.predictedTier,
  project: candidate.project,
  rank: 0,
  score: candidate.score,
  sender: candidate.sender,
  source: candidate.source,
  summary: candidate.summary,
  tier: resolved.tier,
  url: candidate.url,
  why: candidate.why,
});

const ranked = (incidents: readonly Incident[]) =>
  incidents.map((incident, index) => ({ ...incident, rank: index + 1 }));

const byRecent = (left: Incident, right: Incident) =>
  right.occurredAt.localeCompare(left.occurredAt) ||
  left.id.localeCompare(right.id);

const byDeferUntil = (left: Incident, right: Incident) =>
  (left.deferUntil ?? "").localeCompare(right.deferUntil ?? "") ||
  compareIncidents(left, right);

const failedArchivesOf = (
  marks: readonly BriefMark[],
  present: ReadonlySet<string>
) =>
  marks
    .filter(
      (mark) =>
        mark.kind === "archive" &&
        mark.syncState === "failed" &&
        present.has(mark.itemId)
    )
    .toSorted((left, right) => left.itemId.localeCompare(right.itemId));

const fallbackNumbers = (base: FeedBase): ReadonlyMap<string, number> =>
  new Map(oldestFirst(base).map((itemId, index) => [itemId, index + 1]));

export const mergeRankedInbox = (input: MergeRankedInboxInput): RankedInbox => {
  const { batch, brief, feedback, nowIso } = input;
  const base = feedBaseOf(input);
  const numbers = input.incidentNumbers ?? fallbackNumbers(base);
  const marks = new Map(brief.marks.map((mark) => [mark.itemId, mark]));

  const overrides = new Map(
    feedback.overrides.map((override) => [override.itemId, override])
  );

  const rules = new Map(feedback.rules.map((rule) => [rule.matchKey, rule]));
  const inbox: Incident[] = [];
  const deferred: Incident[] = [];
  const archived: Incident[] = [];
  let autoCleared = 0;

  for (const candidate of base.candidates) {
    const resolved = resolveTier(
      candidate,
      overrides.get(candidate.id),
      matchingRule(candidate, rules)
    );

    const bucket = bucketOf(
      candidate,
      resolved,
      marks.get(candidate.id),
      nowIso
    );

    const incident = incidentOf(
      candidate,
      resolved,
      bucket,
      numbers.get(candidate.id)
    );

    if (bucket.kind === "inbox") {
      inbox.push(incident);
    } else if (bucket.kind === "deferred") {
      deferred.push(incident);
    } else {
      archived.push(incident);
    }

    if (
      bucket.kind === "archived" &&
      bucket.reason === "noise" &&
      !resolved.overridden
    ) {
      autoCleared += 1;
    }
  }

  const clearedCount =
    batch === null ? (brief.run?.clearedCount ?? 0) : autoCleared;

  return {
    archived: ranked(archived.toSorted(byRecent)),
    clearedCount,
    clearedSummary: base.clearedSummary ?? "",
    deferred: ranked(deferred.toSorted(byDeferUntil)),
    failedArchives: failedArchivesOf(
      brief.marks,
      new Set(base.candidates.map((candidate) => candidate.id))
    ),
    hasFailedSource: base.sources.some((source) => source.status === "fail"),
    inbox: ranked(inbox.toSorted(compareIncidents)),
    recentCorrections: feedback.corrections,
    rules: feedback.rules,
    sources: base.sources,
    updatedAt: base.updatedAt,
  };
};
