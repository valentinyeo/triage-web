import type { Source } from "@triage-web/core/inbox/model";
import { compareIncidents } from "@triage-web/core/ranked/model";
import type {
  Incident,
  InboxRule,
  ProjectBadge,
  RankedInbox,
} from "@triage-web/core/ranked/model";
import { DateTime, Option } from "effect";

import type { AppModel, InboxTab, IncidentPlacement } from "./model.js";
import { channelKey, projectKey } from "./url-filter.js";

const berlin = "Europe/Berlin";

const morningHour = 8;

const minuteMillis = 60_000;

const hourMillis = 60 * minuteMillis;

const warnHours = 24;

const overdueHours = 72;

type PendingSeverity = "fresh" | "overdue" | "warn";

const timestampFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  month: "short",
  timeZone: berlin,
  weekday: "short",
});

export const sourceLabels = {
  calendar: "Calendar",
  case: "Case",
  fireflies: "Fireflies",
  hypertask: "Hypertask",
  mail: "Mail",
  slack: "Slack",
  todo: "Todo",
  whatsapp: "WhatsApp",
} satisfies Record<Source, string>;

export const tabLabels = {
  archived: "Archived",
  deferred: "Deferred",
  inbox: "Inbox",
} satisfies Record<InboxTab, string>;

export const tabs: readonly InboxTab[] = ["inbox", "deferred", "archived"];

export const plural = (count: number, singular: string, many: string) =>
  `${count} ${count === 1 ? singular : many}`;

export const tomorrowMorningIso = (nowMillis: number) =>
  DateTime.makeZoned(nowMillis, { timeZone: berlin }).pipe(
    Option.map((now) =>
      DateTime.formatIso(
        DateTime.setParts(
          DateTime.add(DateTime.startOf(now, "day"), { days: 1 }),
          { hour: morningHour }
        )
      )
    )
  );

export const formatTimestamp = (iso: string) =>
  DateTime.make(iso).pipe(
    Option.map((value) => timestampFormat.format(DateTime.toDateUtc(value))),
    Option.getOrElse(() => iso)
  );

export const relativeAge = (iso: string, nowMillis: number) => {
  if (nowMillis === 0) {
    return "";
  }

  return DateTime.make(iso).pipe(
    Option.map((value) => {
      const minutes = Math.max(
        0,
        Math.floor((nowMillis - DateTime.toEpochMillis(value)) / minuteMillis)
      );

      if (minutes < 1) {
        return "now";
      }

      if (minutes < 60) {
        return `${minutes}m`;
      }

      const hours = Math.floor(minutes / 60);

      return hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
    }),
    Option.getOrElse(() => "")
  );
};

export const pendingAgeLabel = (
  occurredAt: string,
  nowMillis: number
): string => {
  const age = relativeAge(occurredAt, nowMillis);

  if (age === "") {
    return "";
  }

  return `Pending ${age === "now" ? "<1m" : age}`;
};

export const pendingSeverity = (
  occurredAt: string,
  nowMillis: number
): PendingSeverity => {
  const hours = DateTime.make(occurredAt).pipe(
    Option.map(
      (value) => (nowMillis - DateTime.toEpochMillis(value)) / hourMillis
    ),
    Option.getOrElse(() => 0)
  );

  if (hours >= overdueHours) {
    return "overdue";
  }

  return hours >= warnHours ? "warn" : "fresh";
};

const encodeCharacter = (character: string) =>
  `_${character.codePointAt(0)?.toString(16) ?? "0"}_`;

export const domIdOf = (itemId: string) =>
  `incident-${itemId.replaceAll(/[^\dA-Za-z-]/gu, encodeCharacter)}`;

const placed =
  (bucket: InboxTab) =>
  (incident: Incident): IncidentPlacement => ({ bucket, incident });

export const feedPlacements = (
  feed: RankedInbox
): readonly IncidentPlacement[] => [
  ...feed.inbox.map(placed("inbox")),
  ...feed.deferred.map(placed("deferred")),
  ...feed.archived.map(placed("archived")),
];

export const currentPlacements = (
  model: AppModel
): readonly IncidentPlacement[] =>
  Option.match(model.feed, {
    onNone: () => [],
    onSome: (feed) => {
      const overlays = new Map(
        model.overlays.map((overlay) => [overlay.incident.id, overlay])
      );

      return feedPlacements(feed).map((placement) => {
        const overlay = overlays.get(placement.incident.id);

        return overlay === undefined
          ? placement
          : { bucket: overlay.bucket, incident: overlay.incident };
      });
    },
  });

export const findPlacement = (model: AppModel, itemId: string) =>
  Option.fromNullishOr(
    currentPlacements(model).find(
      (placement) => placement.incident.id === itemId
    )
  );

const byDeferUntil = (left: Incident, right: Incident) =>
  (left.deferUntil ?? "").localeCompare(right.deferUntil ?? "") ||
  compareIncidents(left, right);

const byRecent = (left: Incident, right: Incident) =>
  right.occurredAt.localeCompare(left.occurredAt) ||
  left.id.localeCompare(right.id);

const tabOrder = {
  archived: byRecent,
  deferred: byDeferUntil,
  inbox: compareIncidents,
} satisfies Record<InboxTab, (left: Incident, right: Incident) => number>;

const sameName = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

export const distinctChannel = (incident: Incident): string | null =>
  incident.channel === null ||
  incident.channel.trim() === "" ||
  sameName(incident.channel, incident.headline)
    ? null
    : incident.channel;

export const distinctSender = (incident: Incident): string | null =>
  incident.sender.trim() === "" ||
  sameName(incident.sender, incident.headline) ||
  sameName(incident.sender, incident.channel ?? "")
    ? null
    : incident.sender;

export const latestText = (incident: Incident): string => {
  const latest = incident.messages.findLast(
    (message) => message.text.trim() !== ""
  );

  return (latest?.text ?? incident.body).replaceAll(/\s+/gu, " ").trim();
};

export const previewText = (incident: Incident): string => {
  const headline = incident.summary?.headline.trim() ?? "";

  return headline === "" ? latestText(incident) : headline;
};

export const matchesFilter = (incident: Incident, filter: string) => {
  const needle = filter.trim().toLowerCase();

  return (
    needle === "" ||
    [
      incident.incidentNumber,
      incident.project?.label ?? "",
      incident.headline,
      incident.channel ?? "",
      incident.sender,
      incident.source,
      incident.why,
      incident.body,
      incident.summary?.headline ?? "",
      ...(incident.summary?.bullets ?? []),
      ...incident.messages.map((message) => message.text),
    ].some((field) => field.toLowerCase().includes(needle))
  );
};

const incidentProjectKey = (incident: Incident): string =>
  projectKey(incident.project?.label ?? incident.account);

export const matchesProject = (incident: Incident, project: string): boolean =>
  incidentProjectKey(incident) === projectKey(project);

export const matchesChannel = (incident: Incident, channel: string): boolean =>
  incident.channel !== null &&
  channelKey(incident.channel) === channelKey(channel);

export const isScoped = (model: AppModel): boolean =>
  Option.isSome(model.projectFilter) || Option.isSome(model.channelFilter);

const matchesScope = (model: AppModel, incident: Incident): boolean =>
  Option.match(model.projectFilter, {
    onNone: () => true,
    onSome: (project) => matchesProject(incident, project),
  }) &&
  Option.match(model.channelFilter, {
    onNone: () => true,
    onSome: (channel) => matchesChannel(incident, channel),
  });

export const channelLabel = (model: AppModel, channel: string): string =>
  currentPlacements(model).find((placement) =>
    matchesChannel(placement.incident, channel)
  )?.incident.channel ?? channel;

export interface ProjectOption {
  readonly badge: ProjectBadge;
  readonly inboxCount: number;
  readonly key: string;
  readonly label: string;
}

export const inboxTotal = (model: AppModel): number =>
  currentPlacements(model).filter((placement) => placement.bucket === "inbox")
    .length;

export const availableProjects = (
  model: AppModel
): readonly ProjectOption[] => {
  const badges = new Map<string, ProjectBadge>();
  const inboxCounts = new Map<string, number>();

  for (const { bucket, incident } of currentPlacements(model)) {
    const key = incidentProjectKey(incident);

    if (incident.project !== null && key !== "" && !badges.has(key)) {
      badges.set(key, incident.project);
    }

    if (bucket === "inbox") {
      inboxCounts.set(key, (inboxCounts.get(key) ?? 0) + 1);
    }
  }

  return [...badges]
    .map(([key, badge]) => ({
      badge,
      inboxCount: inboxCounts.get(key) ?? 0,
      key,
      label: badge.label.trim(),
    }))
    .toSorted(
      (left, right) =>
        right.inboxCount - left.inboxCount ||
        left.label.localeCompare(right.label)
    );
};

export const rankedIn = (model: AppModel, tab: InboxTab): readonly Incident[] =>
  currentPlacements(model)
    .flatMap((placement) =>
      placement.bucket === tab ? [placement.incident] : []
    )
    .toSorted(tabOrder[tab])
    .map((incident, index) => ({ ...incident, rank: index + 1 }));

const hasActionableInbox = (model: AppModel): boolean =>
  currentPlacements(model).some(
    (placement) =>
      placement.bucket === "inbox" &&
      (placement.incident.tier === "now" ||
        placement.incident.tier === "soon") &&
      matchesScope(model, placement.incident)
  );

export const fyiExpanded = (model: AppModel): boolean =>
  model.fyiOpen || model.filter.trim() !== "" || !hasActionableInbox(model);

export const filteredIncidents = (model: AppModel): readonly Incident[] =>
  rankedIn(model, model.tab).filter(
    (incident) =>
      matchesScope(model, incident) && matchesFilter(incident, model.filter)
  );

export const visibleIncidents = (model: AppModel): readonly Incident[] => {
  const filtered = filteredIncidents(model);

  return model.tab === "inbox" && !fyiExpanded(model)
    ? filtered.filter((incident) => incident.tier !== "fyi")
    : filtered;
};

export const tabCount = (model: AppModel, tab: InboxTab) =>
  currentPlacements(model).filter(
    (placement) =>
      placement.bucket === tab && matchesScope(model, placement.incident)
  ).length;

export const selectedIncident = (model: AppModel): Option.Option<Incident> => {
  const visible = visibleIncidents(model);

  return Option.orElse(
    model.selectedId.pipe(
      Option.flatMap((itemId) =>
        Option.fromNullishOr(visible.find((incident) => incident.id === itemId))
      )
    ),
    () => Option.fromNullishOr(visible.at(0))
  );
};

export const rulesOf = (model: AppModel): readonly InboxRule[] => {
  const removed = new Set(model.removedRuleIds);

  const fetched = Option.match(model.feed, {
    onNone: () => [],
    onSome: (feed) => feed.rules,
  });

  const added = new Set(model.addedRules.map((rule) => rule.id));

  return [
    ...fetched.filter((rule) => !added.has(rule.id)),
    ...model.addedRules,
  ].filter((rule) => !removed.has(rule.id));
};
