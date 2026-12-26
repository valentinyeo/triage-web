import { activeTiers, tierLabels } from "@triage-web/core/ranked/model";
import type { Incident } from "@triage-web/core/ranked/model";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";

import {
  distinctChannel,
  distinctSender,
  domIdOf,
  filteredIncidents,
  fyiExpanded,
  isScoped,
  pendingAgeLabel,
  pendingSeverity,
  plural,
  previewText,
  relativeAge,
  selectedIncident,
  sourceLabels,
} from "../client/inbox.js";
import { Message } from "../client/message.js";
import type { AppMessage } from "../client/message.js";
import { Load } from "../client/model.js";
import type { AppModel, InboxTab } from "../client/model.js";
import { projectBadge } from "./project-badge.js";

const emptyCopy = {
  archived: "Nothing archived yet.",
  deferred: "Nothing deferred.",
  inbox: "Inbox zero. Nothing needs you right now.",
} satisfies Record<InboxTab, string>;

const pill = (
  h: HtmlBuilder<AppMessage>,
  label: string,
  incident: Incident,
  message: AppMessage
): Html =>
  h.button(
    [
      h.Type("button"),
      h.Class("row-pill"),
      h.AriaLabel(`${label}: ${incident.headline}`),
      h.OnClick(message),
    ],
    [label]
  );

const rowActions = (
  model: AppModel,
  incident: Incident,
  h: HtmlBuilder<AppMessage>
): Html =>
  h.div(
    [h.Class("row-actions")],
    model.tab === "inbox"
      ? [
          pill(
            h,
            "Archive",
            incident,
            Message.ClickedArchive({ itemId: incident.id })
          ),
          pill(
            h,
            "Defer",
            incident,
            Message.ClickedDefer({ itemId: incident.id })
          ),
        ]
      : [
          pill(
            h,
            "Restore",
            incident,
            Message.ClickedRestore({ itemId: incident.id })
          ),
        ]
  );

const ageView = (
  model: AppModel,
  incident: Incident,
  h: HtmlBuilder<AppMessage>
): Html => {
  if (model.tab !== "inbox") {
    return h.span(
      [h.Class("row-age")],
      [relativeAge(incident.occurredAt, model.nowMillis)]
    );
  }

  const label = pendingAgeLabel(incident.occurredAt, model.nowMillis);
  const severity = pendingSeverity(incident.occurredAt, model.nowMillis);

  return label === ""
    ? h.empty
    : h.span([h.Class(`row-age is-pending is-pending-${severity}`)], [label]);
};

const rowView = (
  model: AppModel,
  incident: Incident,
  isSelected: boolean,
  h: HtmlBuilder<AppMessage>
): Html => {
  const channel = distinctChannel(incident);
  const sender = distinctSender(incident);
  const preview = previewText(incident);

  return h.keyed("li")(
    incident.id,
    [h.Class(isSelected ? "row is-selected" : "row")],
    [
      h.button(
        [
          h.Type("button"),
          h.Id(domIdOf(incident.id)),
          h.Class("row-select"),
          h.AriaCurrent(isSelected ? "true" : "false"),
          h.OnClick(Message.ClickedIncident({ itemId: incident.id })),
        ],
        [
          h.span([h.Class(`prio is-${incident.tier}`), h.AriaHidden(true)]),
          h.span(
            [h.Class("row-main")],
            [
              h.span(
                [h.Class("row-meta")],
                [
                  projectBadge(incident.project, h),
                  incident.incidentNumber === ""
                    ? h.empty
                    : h.span([h.Class("row-id")], [incident.incidentNumber]),
                  h.span(
                    [h.Class("row-source")],
                    [sourceLabels[incident.source]]
                  ),
                  channel === null
                    ? h.empty
                    : h.span([h.Class("row-channel")], [channel]),
                  sender === null
                    ? h.empty
                    : h.span([h.Class("row-sender")], [sender]),
                  ageView(model, incident, h),
                ]
              ),
              h.span([h.Class("row-headline")], [incident.headline]),
              preview === ""
                ? h.empty
                : h.span([h.Class("row-preview")], [preview]),
              incident.why === ""
                ? h.empty
                : h.span([h.Class("row-why")], [incident.why]),
            ]
          ),
        ]
      ),
      rowActions(model, incident, h),
    ]
  );
};

const rowList = (
  model: AppModel,
  incidents: readonly Incident[],
  selectedId: string | null,
  h: HtmlBuilder<AppMessage>
): Html =>
  h.ul(
    [h.Class("rows")],
    incidents.map((incident) =>
      rowView(model, incident, incident.id === selectedId, h)
    )
  );

const fyiHeader = (
  count: number,
  expanded: boolean,
  h: HtmlBuilder<AppMessage>
): Html =>
  h.h2(
    [h.Class("tier-header is-toggle")],
    [
      h.button(
        [
          h.Type("button"),
          h.Class("group-toggle"),
          h.AriaExpanded(expanded),
          h.OnClick(Message.ClickedToggleFyi()),
        ],
        [
          h.span(
            [h.Class("group-toggle-title")],
            [
              h.span([h.Class("group-chevron"), h.AriaHidden(true)]),
              h.span([], [tierLabels.fyi]),
            ]
          ),
          " ",
          h.span([h.Class("tier-count")], [String(count)]),
        ]
      ),
    ]
  );

const tierGroups = (
  model: AppModel,
  incidents: readonly Incident[],
  selectedId: string | null,
  showFyi: boolean,
  h: HtmlBuilder<AppMessage>
): readonly Html[] =>
  activeTiers.flatMap((tier) => {
    const grouped = incidents.filter((incident) => incident.tier === tier);

    if (grouped.length === 0) {
      return [];
    }

    if (tier === "fyi") {
      return [
        h.keyed("section")(
          tier,
          [h.Class("tier-group"), h.AriaLabel(tierLabels[tier])],
          [
            fyiHeader(grouped.length, showFyi, h),
            showFyi ? rowList(model, grouped, selectedId, h) : h.empty,
          ]
        ),
      ];
    }

    return [
      h.keyed("section")(
        tier,
        [h.Class("tier-group"), h.AriaLabel(tierLabels[tier])],
        [
          h.h2(
            [h.Class("tier-header")],
            [
              h.span([], [tierLabels[tier]]),
              " ",
              h.span([h.Class("tier-count")], [String(grouped.length)]),
            ]
          ),
          rowList(model, grouped, selectedId, h),
        ]
      ),
    ];
  });

const clearedFooter = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  Option.match(model.feed, {
    onNone: () => h.empty,
    onSome: (feed) =>
      model.tab !== "inbox" || feed.clearedCount === 0
        ? h.empty
        : h.p(
            [h.Class("cleared")],
            [
              `Cleared ${plural(feed.clearedCount, "low-priority item", "low-priority items")}`,
              feed.clearedSummary === "" ? "" : ` · ${feed.clearedSummary}`,
            ]
          ),
  });

export const listPane = (model: AppModel, h: HtmlBuilder<AppMessage>): Html => {
  const incidents = filteredIncidents(model);
  const showFyi = fyiExpanded(model);

  const selectedId = Option.getOrNull(
    selectedIncident(model).pipe(Option.map((incident) => incident.id))
  );

  if (Option.isNone(model.feed)) {
    return h.section(
      [h.Class("list-pane"), h.AriaLabel("Incidents")],
      [
        h.p(
          [h.Class("pane-empty")],
          [
            Load.guards.Failed(model.load)
              ? "Couldn't load incidents."
              : "Loading incidents…",
          ]
        ),
      ]
    );
  }

  const body = (): readonly Html[] => {
    if (incidents.length === 0) {
      return [
        h.p(
          [h.Class("pane-empty")],
          [
            model.filter.trim() === "" && !isScoped(model)
              ? emptyCopy[model.tab]
              : "No incidents match the filter.",
          ]
        ),
      ];
    }

    return model.tab === "inbox"
      ? tierGroups(model, incidents, selectedId, showFyi, h)
      : [rowList(model, incidents, selectedId, h)];
  };

  return h.section(
    [h.Class("list-pane"), h.AriaLabel("Incidents")],
    [...body(), clearedFooter(model, h)]
  );
};
