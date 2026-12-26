import {
  ruleIdOf,
  ruleLabelFor,
  ruleMatchKey,
} from "@triage-web/core/ranked/model";
import type {
  Incident,
  InboxRule,
  SetIncidentTierInput,
  Tier,
  TierAction,
} from "@triage-web/core/ranked/model";
import { Option } from "effect";
import type { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";

import {
  BlurFilter,
  CopyIncidentNumber,
  FetchFeed,
  FocusFilter,
  OpenIncident,
  PopReaderHistory,
  PostDeleteRule,
  PostMark,
  PostTier,
  PushReaderHistory,
  RevealRow,
  ScheduleDismissToast,
  SyncUrlFilters,
} from "./command.js";
import {
  domIdOf,
  findPlacement,
  rulesOf,
  selectedIncident,
  tomorrowMorningIso,
  visibleIncidents,
} from "./inbox.js";
import { Message } from "./message.js";
import type { AppMessage, InboxShortcut } from "./message.js";
import { Load } from "./model.js";
import type {
  AppModel,
  InboxLastChange,
  InboxNotice,
  InboxRuleBar,
  InboxTab,
  IncidentPlacement,
} from "./model.js";
import { channelKey, projectKey } from "./url-filter.js";

type AppUpdate = Update.Return<AppModel, AppMessage>;

const unchanged = (model: AppModel): AppUpdate => ({ model });

const notice = (value: InboxNotice) => () => Option.some<InboxNotice>(value);

const withOverlay = (
  model: AppModel,
  placement: IncidentPlacement,
  settled: boolean
): AppModel =>
  modifyFields(model, {
    overlays: (overlays) => [
      ...overlays.filter(
        (overlay) => overlay.incident.id !== placement.incident.id
      ),
      { ...placement, settled },
    ],
  });

const settle = (model: AppModel, itemId: string): AppModel =>
  modifyFields(model, {
    lastChange: (lastChange) =>
      lastChange.pipe(
        Option.map((change) =>
          change.itemId === itemId ? { ...change, settled: true } : change
        )
      ),
    overlays: (overlays) =>
      overlays.map((overlay) =>
        overlay.incident.id === itemId ? { ...overlay, settled: true } : overlay
      ),
  });

const nextSelection = (model: AppModel, itemId: string, leaves: boolean) => {
  if (!leaves) {
    return model.selectedId;
  }

  const visible = visibleIncidents(model);
  const index = visible.findIndex((incident) => incident.id === itemId);

  if (index === -1) {
    return model.selectedId;
  }

  return Option.fromNullishOr(
    visible.at(index + 1) ?? (index > 0 ? visible.at(index - 1) : undefined)
  ).pipe(
    Option.filter((incident) => incident.id !== itemId),
    Option.map((incident) => incident.id)
  );
};

const move = (
  model: AppModel,
  before: IncidentPlacement,
  after: IncidentPlacement
): AppModel => {
  const isSelected = Option.exists(
    selectedIncident(model),
    (incident) => incident.id === before.incident.id
  );

  const leaves =
    isSelected && after.bucket !== model.tab && before.bucket === model.tab;

  return withOverlay(
    modifyFields(model, {
      notice: () => Option.none(),
      selectedId: () => nextSelection(model, before.incident.id, leaves),
    }),
    after,
    false
  );
};

const withToast = (
  { commands, model }: AppUpdate,
  lastChange: InboxLastChange
): AppUpdate => {
  const toastId = model.toastId + 1;

  return {
    commands: [...(commands ?? []), ScheduleDismissToast({ toastId })],
    model: modifyFields(model, {
      lastChange: () => Option.some(lastChange),
      toastId: () => toastId,
      toastVisible: () => true,
    }),
  };
};

const tierInput = (
  incident: Incident,
  previousTier: Tier,
  tier: TierAction
): SetIncidentTierInput => ({
  account: incident.account,
  channel: incident.channel,
  headline: incident.headline,
  itemId: incident.id,
  previousTier,
  ruleScope: "once",
  sender: incident.sender,
  source: incident.source,
  tier,
});

const bucketForTier = (placement: IncidentPlacement, tier: Tier): InboxTab => {
  const { bucket, incident } = placement;

  if (bucket === "deferred") {
    return bucket;
  }

  if (tier === "noise") {
    return "archived";
  }

  const mutedByTier =
    incident.archiveReason === "noise" || incident.archiveReason === "rule";

  return bucket === "archived" && mutedByTier ? "inbox" : bucket;
};

const archiveReasonAt = (
  bucket: InboxTab,
  tier: Tier,
  incident: Incident
): Incident["archiveReason"] => {
  if (bucket !== "archived") {
    return null;
  }

  return tier === "noise" ? "noise" : incident.archiveReason;
};

const placeAtTier = (
  placement: IncidentPlacement,
  tier: Tier,
  overridden: boolean
): IncidentPlacement => {
  const bucket = bucketForTier(placement, tier);
  const { incident } = placement;

  return {
    bucket,
    incident: {
      ...incident,
      appliedRule: overridden ? null : incident.appliedRule,
      archiveReason: archiveReasonAt(bucket, tier, incident),
      overridden,
      tier,
    },
  };
};

const setTier = (
  model: AppModel,
  before: IncidentPlacement,
  tier: Tier
): AppUpdate => {
  const { incident } = before;

  if (incident.tier === tier && incident.overridden) {
    return unchanged(model);
  }

  const after = placeAtTier(before, tier, true);

  const ruleBar: InboxRuleBar = {
    account: incident.account,
    channel: incident.channel,
    headline: incident.headline,
    itemId: incident.id,
    previousTier: incident.tier,
    sender: incident.sender,
    source: incident.source,
    tier,
  };

  const lastChange: InboxLastChange = {
    before,
    headline: incident.headline,
    itemId: incident.id,
    kind: "tier",
    settled: false,
    tier,
  };

  return withToast(
    {
      commands: [
        PostTier({ before, input: tierInput(incident, incident.tier, tier) }),
      ],
      model: modifyFields(move(model, before, after), {
        ruleBar: () => Option.some(ruleBar),
      }),
    },
    lastChange
  );
};

const postPlacement = (
  model: AppModel,
  before: IncidentPlacement,
  kind: "archive" | "defer"
): AppUpdate => {
  const { incident } = before;

  const after: IncidentPlacement =
    kind === "archive"
      ? {
          bucket: "archived",
          incident: {
            ...incident,
            archiveReason: "archived",
            deferUntil: null,
          },
        }
      : {
          bucket: "deferred",
          incident: {
            ...incident,
            deferUntil: Option.getOrNull(tomorrowMorningIso(model.nowMillis)),
          },
        };

  return {
    commands: [
      PostMark({
        account: incident.account,
        action: kind,
        before,
        itemId: incident.id,
      }),
    ],
    model: modifyFields(move(model, before, after), {
      ruleBar: (ruleBar) =>
        ruleBar.pipe(Option.filter((bar) => bar.itemId !== incident.id)),
    }),
  };
};

const markPlacement = (
  model: AppModel,
  before: IncidentPlacement,
  kind: "archive" | "defer"
): AppUpdate => {
  const { bucket, incident } = before;

  if (bucket === "archived" || (kind === "defer" && bucket === "deferred")) {
    return unchanged(model);
  }

  return withToast(postPlacement(model, before, kind), {
    before,
    headline: incident.headline,
    itemId: incident.id,
    kind,
    settled: false,
    tier: incident.tier,
  });
};

const restoreTier = (incident: Incident): Tier =>
  incident.predictedTier === "noise" ? "fyi" : incident.predictedTier;

const restore = (model: AppModel, before: IncidentPlacement): AppUpdate => {
  const { bucket, incident } = before;

  if (bucket === "inbox") {
    return unchanged(model);
  }

  const markedAway =
    bucket === "deferred" ||
    incident.archiveReason === "archived" ||
    incident.archiveReason === "done";

  if (markedAway) {
    const after: IncidentPlacement = {
      bucket: incident.tier === "noise" ? "archived" : "inbox",
      incident: {
        ...incident,
        archiveReason: incident.tier === "noise" ? "noise" : null,
        deferUntil: null,
      },
    };

    return {
      commands: [
        PostMark({
          account: incident.account,
          action: "undo",
          before,
          itemId: incident.id,
        }),
      ],
      model: modifyFields(move(model, before, after), {
        lastChange: () => Option.none(),
        toastVisible: () => false,
      }),
    };
  }

  const target = restoreTier(incident);

  const clearsOverride =
    incident.overridden &&
    incident.appliedRule === null &&
    incident.predictedTier !== "noise";

  const after = placeAtTier(before, target, !clearsOverride);

  return {
    commands: [
      PostTier({
        before,
        input: tierInput(
          incident,
          incident.tier,
          clearsOverride ? "undo" : target
        ),
      }),
    ],
    model: modifyFields(move(model, before, after), {
      lastChange: () => Option.none(),
      toastVisible: () => false,
    }),
  };
};

const undo = (model: AppModel): AppUpdate =>
  Option.match(
    model.lastChange.pipe(Option.filter((change) => change.settled)),
    {
      onNone: () => unchanged(model),
      onSome: (change) =>
        Option.match(findPlacement(model, change.itemId), {
          onNone: () => unchanged(model),
          onSome: (current) => {
            const previous = change.before.incident;

            const command =
              change.kind === "tier"
                ? PostTier({
                    before: current,
                    input: tierInput(
                      current.incident,
                      current.incident.tier,
                      previous.overridden ? previous.tier : "undo"
                    ),
                  })
                : PostMark({
                    account: current.incident.account,
                    action: "undo",
                    before: current,
                    itemId: change.itemId,
                  });

            return {
              commands: [command],
              model: modifyFields(withOverlay(model, change.before, false), {
                lastChange: () => Option.none(),
                notice: () => Option.none(),
                ruleBar: () => Option.none(),
                toastVisible: () => false,
              }),
            };
          },
        }),
    }
  );

const saveRule = (model: AppModel): AppUpdate =>
  Option.match(
    model.ruleBar.pipe(Option.filter((bar) => bar.sender.trim() !== "")),
    {
      onNone: () => unchanged(model),
      onSome: (bar) => {
        const matchKey = ruleMatchKey("sender", bar.sender);
        const label = ruleLabelFor(bar.tier, bar.sender);

        const rule: InboxRule = {
          createdAt: "",
          id: ruleIdOf(matchKey),
          label,
          matchKey,
          scope: "sender",
          tier: bar.tier,
        };

        return Option.match(findPlacement(model, bar.itemId), {
          onNone: () => unchanged(model),
          onSome: (current) => ({
            commands: [
              PostTier({
                before: current,
                input: {
                  account: bar.account,
                  channel: bar.channel,
                  headline: bar.headline,
                  itemId: bar.itemId,
                  previousTier: bar.previousTier,
                  ruleLabel: label,
                  ruleMatchKey: bar.sender,
                  ruleScope: "sender",
                  sender: bar.sender,
                  source: bar.source,
                  tier: bar.tier,
                },
              }),
            ],
            model: modifyFields(model, {
              addedRules: (added) => [
                ...added.filter((entry) => entry.id !== rule.id),
                rule,
              ],
              removedRuleIds: (removed) =>
                removed.filter((ruleId) => ruleId !== rule.id),
              ruleBar: () => Option.none(),
            }),
          }),
        });
      },
    }
  );

const removeRule = (model: AppModel, ruleId: string): AppUpdate =>
  Option.match(
    Option.fromNullishOr(rulesOf(model).find((rule) => rule.id === ruleId)),
    {
      onNone: () => unchanged(model),
      onSome: (rule) => ({
        commands: [PostDeleteRule({ rule })],
        model: modifyFields(model, {
          addedRules: (added) => added.filter((entry) => entry.id !== ruleId),
          removedRuleIds: (removed) => [...removed, ruleId],
        }),
      }),
    }
  );

const retryArchives = (model: AppModel): AppUpdate => {
  const failed = Option.match(model.feed, {
    onNone: () => [],
    onSome: (feed) => feed.failedArchives,
  });

  const retried = failed.flatMap((mark) =>
    Option.toArray(findPlacement(model, mark.itemId)).filter(
      (placement) => placement.bucket === "inbox"
    )
  );

  let next = model;
  const commands: AppUpdate["commands"][] = [];

  for (const placement of retried) {
    const result = postPlacement(next, placement, "archive");

    next = result.model;
    commands.push(result.commands);
  }

  return {
    commands: commands.flatMap((entry) => entry ?? []),
    model: modifyFields(next, {
      lastChange: () => Option.none(),
      toastVisible: () => false,
    }),
  };
};

const refresh = (model: AppModel): AppUpdate => ({
  commands: [FetchFeed()],
  model: modifyFields(model, { load: () => Load.Loading() }),
});

const select = (model: AppModel, itemId: string, readerOpen: boolean) =>
  modifyFields(model, {
    copiedId: () => Option.none(),
    readerOpen: () => readerOpen,
    selectedId: () => Option.some(itemId),
  });

const openReader = (model: AppModel, itemId: string): AppUpdate =>
  model.readerOpen
    ? { model: select(model, itemId, true) }
    : {
        commands: [PushReaderHistory({ itemId })],
        model: modifyFields(select(model, itemId, true), {
          readerHistoryPushed: () => true,
        }),
      };

const closeReader = (model: AppModel) => ({
  commands: model.readerHistoryPushed ? [PopReaderHistory()] : [],
  model: modifyFields(model, {
    readerHistoryPushed: () => false,
    readerOpen: () => false,
  }),
});

const syncUrlFilters = (model: AppModel) =>
  SyncUrlFilters({
    channel: Option.getOrNull(model.channelFilter),
    project: Option.getOrNull(model.projectFilter),
  });

const applyScope = (
  model: AppModel,
  projectFilter: AppModel["projectFilter"],
  channelFilter: AppModel["channelFilter"]
): AppUpdate => {
  const closed = closeReader(model);

  const scoped = modifyFields(closed.model, {
    channelFilter: () => channelFilter,
    copiedId: () => Option.none(),
    projectFilter: () => projectFilter,
  });

  return {
    commands: [...closed.commands, syncUrlFilters(scoped)],
    model: modifyFields(scoped, {
      selectedId: () =>
        Option.fromNullishOr(visibleIncidents(scoped).at(0)).pipe(
          Option.map((incident) => incident.id)
        ),
    }),
  };
};

const toggleProject = (model: AppModel, project: string | null): AppUpdate =>
  applyScope(
    model,
    Option.fromNullishOr(project).pipe(
      Option.map(projectKey),
      Option.filter(
        (key) =>
          !Option.exists(
            model.projectFilter,
            (current) => projectKey(current) === key
          )
      )
    ),
    Option.none()
  );

const toggleChannel = (model: AppModel, channel: string): AppUpdate =>
  applyScope(
    model,
    model.projectFilter,
    Option.some(channel.trim()).pipe(
      Option.filter(
        (next) =>
          !Option.exists(
            model.channelFilter,
            (current) => channelKey(current) === channelKey(next)
          )
      )
    )
  );

const moveSelection = (model: AppModel, step: 1 | -1): AppUpdate => {
  const visible = visibleIncidents(model);

  const currentIndex = Option.match(selectedIncident(model), {
    onNone: () => -1,
    onSome: (incident) =>
      visible.findIndex((entry) => entry.id === incident.id),
  });

  const nextIndex = Math.min(
    Math.max(currentIndex + step, 0),
    visible.length - 1
  );

  return Option.match(Option.fromNullishOr(visible.at(nextIndex)), {
    onNone: () => unchanged(model),
    onSome: (incident) => ({
      commands: [RevealRow({ domId: domIdOf(incident.id) })],
      model: select(model, incident.id, model.readerOpen),
    }),
  });
};

const withSelected = (
  model: AppModel,
  apply: (placement: IncidentPlacement) => AppUpdate
): AppUpdate =>
  Option.match(
    selectedIncident(model).pipe(
      Option.flatMap((incident) => findPlacement(model, incident.id))
    ),
    { onNone: () => unchanged(model), onSome: apply }
  );

const withPlacement = (
  model: AppModel,
  itemId: string,
  apply: (placement: IncidentPlacement) => AppUpdate
): AppUpdate =>
  Option.match(findPlacement(model, itemId), {
    onNone: () => unchanged(model),
    onSome: apply,
  });

const openUrl = (model: AppModel, incident: Incident): AppUpdate =>
  incident.url === null
    ? unchanged(model)
    : {
        commands: [
          OpenIncident({ platform: model.openPlatform, url: incident.url }),
        ],
        model,
      };

const copyId = (model: AppModel, incident: Incident): AppUpdate =>
  incident.incidentNumber === ""
    ? unchanged(model)
    : {
        commands: [
          CopyIncidentNumber({
            incidentNumber: incident.incidentNumber,
            itemId: incident.id,
          }),
        ],
        model: modifyFields(model, { copiedId: () => Option.none() }),
      };

const archiveOrRestore = (model: AppModel, placement: IncidentPlacement) =>
  placement.bucket === "inbox"
    ? markPlacement(model, placement, "archive")
    : restore(model, placement);

const escape = (model: AppModel): AppUpdate => {
  if (model.rulesOpen) {
    return { model: modifyFields(model, { rulesOpen: () => false }) };
  }

  return {
    commands: [BlurFilter()],
    model: modifyFields(model, { filter: () => "" }),
  };
};

const tierShortcut = (tier: Tier) => (model: AppModel) =>
  withSelected(model, (placement) => setTier(model, placement, tier));

const shortcutHandlers = {
  archive: (model: AppModel) =>
    withSelected(model, (placement) => archiveOrRestore(model, placement)),
  copyId: (model: AppModel) =>
    withSelected(model, (placement) => copyId(model, placement.incident)),
  defer: (model: AppModel) =>
    withSelected(model, (placement) =>
      markPlacement(model, placement, "defer")
    ),
  escape,
  filter: (model: AppModel) => ({ commands: [FocusFilter()], model }),
  fyi: tierShortcut("fyi"),
  next: (model: AppModel) => moveSelection(model, 1),
  noise: tierShortcut("noise"),
  now: tierShortcut("now"),
  open: (model: AppModel) =>
    withSelected(model, (placement) => openUrl(model, placement.incident)),
  previous: (model: AppModel) => moveSelection(model, -1),
  refresh,
  soon: tierShortcut("soon"),
  undo,
} satisfies Record<InboxShortcut, (model: AppModel) => AppUpdate>;

const failed = (
  model: AppModel,
  before: IncidentPlacement,
  value: InboxNotice
): AppUpdate => ({
  model: modifyFields(withOverlay(model, before, true), {
    lastChange: (lastChange) =>
      lastChange.pipe(
        Option.filter((change) => change.itemId !== before.incident.id)
      ),
    notice: notice(value),
    ruleBar: (ruleBar) =>
      ruleBar.pipe(Option.filter((bar) => bar.itemId !== before.incident.id)),
    toastVisible: (toastVisible) =>
      toastVisible &&
      !Option.exists(
        model.lastChange,
        (change) => change.itemId === before.incident.id
      ),
  }),
});

const fetched = (model: AppModel): AppModel =>
  modifyFields(model, {
    addedRules: () => [],
    load: () => Load.Ready(),
    notice: (current) =>
      current.pipe(Option.filter((value) => value !== "load_failed")),
    overlays: (overlays) => overlays.filter((overlay) => !overlay.settled),
    removedRuleIds: () => [],
  });

export const update = (model: AppModel, message: AppMessage): AppUpdate =>
  Message.match<AppUpdate>(message, {
    ChangedFilter: ({ value }) => ({
      model: modifyFields(model, { filter: () => value }),
    }),
    ClickedAlwaysRule: () => saveRule(model),
    ClickedArchive: ({ itemId }) =>
      withPlacement(model, itemId, (placement) =>
        markPlacement(model, placement, "archive")
      ),
    ClickedBack: () => closeReader(model),
    ClickedChannel: ({ channel }) => toggleChannel(model, channel),
    ClickedCopyId: ({ itemId }) =>
      withPlacement(model, itemId, (placement) =>
        copyId(model, placement.incident)
      ),
    ClickedDefer: ({ itemId }) =>
      withPlacement(model, itemId, (placement) =>
        markPlacement(model, placement, "defer")
      ),
    ClickedDismissNotice: () => ({
      model: modifyFields(model, { notice: () => Option.none() }),
    }),
    ClickedDismissRuleBar: () => ({
      model: modifyFields(model, { ruleBar: () => Option.none() }),
    }),
    ClickedIncident: ({ itemId }) => openReader(model, itemId),
    ClickedProject: ({ project }) => toggleProject(model, project),
    ClickedRefresh: () => refresh(model),
    ClickedRemoveRule: ({ ruleId }) => removeRule(model, ruleId),
    ClickedRestore: ({ itemId }) =>
      withPlacement(model, itemId, (placement) => restore(model, placement)),
    ClickedRetryArchives: () => retryArchives(model),
    ClickedTab: ({ tab }) => {
      const closed = closeReader(model);

      return {
        commands: closed.commands,
        model: modifyFields(closed.model, {
          copiedId: () => Option.none(),
          selectedId: () => Option.none(),
          tab: () => tab,
        }),
      };
    },
    ClickedTier: ({ itemId, tier }) =>
      withPlacement(model, itemId, (placement) =>
        setTier(model, placement, tier)
      ),
    ClickedToggleFyi: () => ({
      model: modifyFields(model, { fyiOpen: (isOpen) => !isOpen }),
    }),
    ClickedToggleRules: () => ({
      model: modifyFields(model, { rulesOpen: (isOpen) => !isOpen }),
    }),
    ClickedToggleSources: () => ({
      model: modifyFields(model, { sourcesOpen: (isOpen) => !isOpen }),
    }),
    ClickedUndo: () => undo(model),
    CompletedDomTask: () => unchanged(model),
    DetectedPlatform: ({ platform }) => ({
      model: modifyFields(model, { openPlatform: () => platform }),
    }),
    ExpiredToast: ({ toastId }) =>
      toastId === model.toastId
        ? { model: modifyFields(model, { toastVisible: () => false }) }
        : unchanged(model),
    FailedCopyIncidentNumber: () => ({
      model: modifyFields(model, {
        copiedId: () => Option.none(),
        notice: notice("copy_failed"),
      }),
    }),
    FailedDeleteRule: ({ rule }) => ({
      model: modifyFields(model, {
        notice: notice("rule_failed"),
        removedRuleIds: (removed) =>
          removed.filter((ruleId) => ruleId !== rule.id),
      }),
    }),
    FailedFetchFeed: () => ({
      model: modifyFields(model, {
        load: () => Load.Failed(),
        notice: notice("load_failed"),
      }),
    }),
    FailedPostMark: ({ before, isUndo }) =>
      failed(model, before, isUndo ? "undo_failed" : "save_failed"),
    FailedPostTier: ({ before, isRule, isUndo }) => {
      if (isRule) {
        return {
          model: modifyFields(model, {
            addedRules: () => [],
            notice: notice("rule_failed"),
          }),
        };
      }

      return failed(model, before, isUndo ? "undo_failed" : "save_failed");
    },
    PoppedHistory: () => ({
      commands: [syncUrlFilters(model)],
      model: modifyFields(model, {
        readerHistoryPushed: () => false,
        readerOpen: () => false,
      }),
    }),
    PressedEnter: ({ onControl }) =>
      onControl ? unchanged(model) : shortcutHandlers.open(model),
    PressedShortcut: ({ shortcut }) => shortcutHandlers[shortcut](model),
    SucceededCopyIncidentNumber: ({ itemId }) => ({
      model: modifyFields(model, {
        copiedId: () => Option.some(itemId),
        notice: (current) =>
          current.pipe(Option.filter((value) => value !== "copy_failed")),
      }),
    }),
    SucceededDeleteRule: () => refresh(model),
    SucceededFetchFeed: ({ feed, nowMillis }) => ({
      model: fetched(
        modifyFields(model, {
          feed: () => Option.some(feed),
          nowMillis: () => nowMillis,
        })
      ),
    }),
    SucceededPostMark: ({ itemId }) => ({ model: settle(model, itemId) }),
    SucceededPostTier: ({ isRule, itemId }) =>
      isRule
        ? refresh(settle(model, itemId))
        : { model: settle(model, itemId) },
  });
