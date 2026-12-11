import type {
  BriefClient,
  BriefItem,
  BriefMark,
  BriefRun,
  ClientBriefSection,
  CurrentBriefView,
} from "./model.js";

const ACT_NOW_LIMIT = 5;

export interface MergeBriefViewInput {
  readonly clients: readonly BriefClient[];
  readonly items: readonly BriefItem[];
  readonly marks: readonly BriefMark[];
  readonly nowIso: string;
  readonly run: BriefRun | null;
}

const byPosition = (left: BriefItem, right: BriefItem) =>
  left.position - right.position;

const byClientPosition = (left: BriefClient, right: BriefClient) =>
  left.position - right.position;

const byItemId = (left: BriefMark, right: BriefMark) =>
  left.itemId.localeCompare(right.itemId);

export const hasNewerActivity = (occurredAt: string, markedAt: string) => {
  const occurredMs = Date.parse(occurredAt);
  const markedMs = Date.parse(markedAt);

  return (
    Number.isFinite(occurredMs) &&
    Number.isFinite(markedMs) &&
    occurredMs > markedMs
  );
};

export const hidesItem = (
  mark: BriefMark,
  occurredAt: string,
  nowIso: string
) => {
  if (mark.kind === "done") {
    return !hasNewerActivity(occurredAt, mark.updatedAt);
  }

  if (mark.kind === "archive") {
    return (
      mark.syncState !== "failed" &&
      !hasNewerActivity(occurredAt, mark.updatedAt)
    );
  }

  return mark.deferUntil !== null && mark.deferUntil > nowIso;
};

const marksByItem = (marks: readonly BriefMark[]) =>
  new Map<string, BriefMark>(marks.map((mark) => [mark.itemId, mark]));

const visibleItems = (
  items: readonly BriefItem[],
  indexed: ReadonlyMap<string, BriefMark>,
  nowIso: string,
  section: BriefItem["section"]
) => {
  const visible: BriefItem[] = [];

  for (const item of items) {
    const mark = indexed.get(item.id);

    if (
      item.section === section &&
      (mark === undefined || !hidesItem(mark, item.occurredAt, nowIso))
    ) {
      visible.push(item);
    }
  }

  return visible.toSorted(byPosition);
};

const clientSections = (
  clients: readonly BriefClient[],
  clientItems: readonly BriefItem[]
): readonly ClientBriefSection[] =>
  clients.toSorted(byClientPosition).map((client) => ({
    client,
    items: clientItems.filter((item) => item.clientSlug === client.slug),
  }));

const marksOfPresentItems = (
  marks: readonly BriefMark[],
  items: readonly BriefItem[]
) => {
  const present = new Set(items.map((item) => item.id));

  return marks.filter((mark) => present.has(mark.itemId));
};

const activeMarks = (
  marks: readonly BriefMark[],
  items: readonly BriefItem[],
  nowIso: string
) => {
  const occurredAtById = new Map(
    items.map((item) => [item.id, item.occurredAt])
  );

  const active = marks.flatMap((mark) => {
    const occurredAt = occurredAtById.get(mark.itemId);

    return occurredAt !== undefined && hidesItem(mark, occurredAt, nowIso)
      ? [mark]
      : [];
  });

  return active.toSorted(byItemId);
};

const failedArchives = (
  marks: readonly BriefMark[],
  items: readonly BriefItem[]
) =>
  marksOfPresentItems(marks, items)
    .filter((mark) => mark.kind === "archive" && mark.syncState === "failed")
    .toSorted(byItemId);

const hasFailedSource = (run: BriefRun | null) =>
  run !== null && run.sources.some((source) => source.status === "fail");

export const mergeBriefView = (
  input: MergeBriefViewInput
): CurrentBriefView => {
  const { clients, items, marks, nowIso, run } = input;
  const indexed = marksByItem(marks);

  const actNowAll = visibleItems(items, indexed, nowIso, "act_now");

  return {
    actNow: actNowAll.slice(0, ACT_NOW_LIMIT),
    actNowOverflow: Math.max(0, actNowAll.length - ACT_NOW_LIMIT),
    activeMarks: activeMarks(marks, items, nowIso),
    clients: clientSections(
      clients,
      visibleItems(items, indexed, nowIso, "client")
    ),
    failedArchives: failedArchives(marks, items),
    hasFailedSource: hasFailedSource(run),
    needsReply: visibleItems(items, indexed, nowIso, "needs_reply"),
    run,
    schedule: visibleItems(items, indexed, nowIso, "schedule"),
  };
};
