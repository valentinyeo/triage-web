import { activeTiers, tierLabels } from "@triage-web/core/ranked/model";
import type { Incident } from "@triage-web/core/ranked/model";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";

import {
  distinctSender,
  domIdOf,
  latestText,
  plural,
  relativeAge,
  selectedIncident,
  sourceLabels,
  visibleIncidents,
} from "../client/inbox.js";
import { Message } from "../client/message.js";
import type { AppMessage } from "../client/message.js";
import { Load } from "../client/model.js";
import type { AppModel, InboxTab } from "../client/model.js";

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

const rowView = (
  model: AppModel,
  incident: Incident,
  isSelected: boolean,
  h: HtmlBuilder<AppMessage>
): Html => {
  const sender = distinctSender(incident);
  const preview = latestText(incident);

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
                  incident.incidentNumber === ""
                    ? h.empty
                    : h.span([h.Class("row-id")], [incident.incidentNumber]),
                  h.span(
                    [h.Class("row-source")],
                    [sourceLabels[incident.source]]
                  ),
                  sender === null
                    ? h.empty
                    : h.span([h.Class("row-sender")], [sender]),
                  h.span(
                    [h.Class("row-age")],
                    [relativeAge(incident.occurredAt, model.nowMillis)]
                  ),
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

const tierGroups = (
  model: AppModel,
  incidents: readonly Incident[],
  selectedId: string | null,
  h: HtmlBuilder<AppMessage>
): readonly Html[] =>
  activeTiers.flatMap((tier) => {
    const grouped = incidents.filter((incident) => incident.tier === tier);

    return grouped.length === 0
      ? []
      : [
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
  const incidents = visibleIncidents(model);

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
            model.filter.trim() === ""
              ? emptyCopy[model.tab]
              : "No incidents match the filter.",
          ]
        ),
      ];
    }

    return model.tab === "inbox"
      ? tierGroups(model, incidents, selectedId, h)
      : [rowList(model, incidents, selectedId, h)];
  };

  return h.section(
    [h.Class("list-pane"), h.AriaLabel("Incidents")],
    [...body(), clearedFooter(model, h)]
  );
};
