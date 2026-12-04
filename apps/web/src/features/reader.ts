import { ruleLabelFor, tierLabels } from "@triage-web/core/ranked/model";
import type { Incident, Tier } from "@triage-web/core/ranked/model";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";

import { isAndroidIntentUrl, resolveOpenUrl } from "../client/external-link.js";
import {
  distinctSender,
  formatTimestamp,
  selectedIncident,
  sourceLabels,
} from "../client/inbox.js";
import { Message } from "../client/message.js";
import type { AppMessage } from "../client/message.js";
import type { AppModel, InboxRuleBar } from "../client/model.js";

const tierKeys = [
  ["now", "1"],
  ["soon", "2"],
  ["fyi", "3"],
  ["noise", "4"],
] satisfies readonly (readonly [Tier, string])[];

const keyHint = (h: HtmlBuilder<AppMessage>, key: string): Html =>
  h.kbd([h.AriaHidden(true)], [key]);

const ruleBarView = (bar: InboxRuleBar, h: HtmlBuilder<AppMessage>): Html =>
  h.div(
    [h.Class("rule-bar")],
    [
      h.span(
        [h.Class("rule-bar-text")],
        [
          bar.tier === "noise"
            ? "Marked as Noise."
            : `Moved to ${tierLabels[bar.tier]}.`,
        ]
      ),
      bar.sender.trim() === ""
        ? h.empty
        : h.button(
            [
              h.Type("button"),
              h.Class("rule-bar-always"),
              h.OnClick(Message.ClickedAlwaysRule()),
            ],
            [ruleLabelFor(bar.tier, bar.sender)]
          ),
      h.button(
        [
          h.Type("button"),
          h.Class("rule-bar-once"),
          h.OnClick(Message.ClickedDismissRuleBar()),
        ],
        ["Just once"]
      ),
    ]
  );

const tierControl = (incident: Incident, h: HtmlBuilder<AppMessage>): Html =>
  h.div(
    [h.Class("tier-control")],
    [
      h.div(
        [h.Class("tier-pills"), h.Role("group"), h.AriaLabel("Tier")],
        tierKeys.map(([tier, key]) =>
          h.button(
            [
              h.Type("button"),
              h.Class(`tier-pill is-${tier}`),
              h.AriaLabel(tierLabels[tier]),
              h.AriaPressed(incident.tier === tier ? "true" : "false"),
              h.AriaKeyshortcuts(key),
              h.Title(`${tierLabels[tier]} (${key})`),
              h.OnClick(Message.ClickedTier({ itemId: incident.id, tier })),
            ],
            [keyHint(h, key), ` ${tierLabels[tier]}`]
          )
        )
      ),
      h.span([h.Class("score")], [`Score ${Math.round(incident.score)}`]),
    ]
  );

const actionButton = (
  h: HtmlBuilder<AppMessage>,
  label: string,
  key: string,
  message: AppMessage,
  isPrimary: boolean
): Html =>
  h.button(
    [
      h.Type("button"),
      h.Class(isPrimary ? "btn is-primary" : "btn"),
      h.AriaKeyshortcuts(key.toLowerCase()),
      h.OnClick(message),
    ],
    [label, " ", keyHint(h, key)]
  );

const openAction = (
  model: AppModel,
  url: string,
  h: HtmlBuilder<AppMessage>
): Html => {
  const href = resolveOpenUrl(url, model.openPlatform);

  return h.a(
    [
      h.Class("btn"),
      h.Href(href),
      h.AriaKeyshortcuts("o"),
      ...(isAndroidIntentUrl(href)
        ? []
        : [h.Target("_blank"), h.Rel("noopener noreferrer")]),
    ],
    ["Open", " ", keyHint(h, "O")]
  );
};

const actionsView = (
  model: AppModel,
  incident: Incident,
  h: HtmlBuilder<AppMessage>
): Html =>
  h.div(
    [h.Class("detail-actions")],
    [
      model.tab === "inbox"
        ? actionButton(
            h,
            "Archive",
            "E",
            Message.ClickedArchive({ itemId: incident.id }),
            true
          )
        : actionButton(
            h,
            "Restore to Inbox",
            "E",
            Message.ClickedRestore({ itemId: incident.id }),
            true
          ),
      model.tab === "inbox"
        ? actionButton(
            h,
            "Defer to tomorrow",
            "H",
            Message.ClickedDefer({ itemId: incident.id }),
            false
          )
        : h.empty,
      incident.url === null ? h.empty : openAction(model, incident.url, h),
    ]
  );

const whyView = (incident: Incident, h: HtmlBuilder<AppMessage>): Html =>
  h.div(
    [h.Class("why-card")],
    [
      h.h3([h.Class("card-label")], [`Why ranked #${incident.rank}`]),
      h.p(
        [h.Class("why-text")],
        [incident.why === "" ? "No reason given." : incident.why]
      ),
      incident.appliedRule === null
        ? h.empty
        : h.p(
            [h.Class("why-rule")],
            [`Your rule: ${incident.appliedRule.label}`]
          ),
      incident.deferUntil === null
        ? h.empty
        : h.p(
            [h.Class("why-rule")],
            [
              "Back in the inbox ",
              h.time(
                [h.Datetime(incident.deferUntil)],
                [formatTimestamp(incident.deferUntil)]
              ),
            ]
          ),
    ]
  );

const contextView = (
  context: string | null | undefined,
  h: HtmlBuilder<AppMessage>
): readonly Html[] => {
  const label = context?.trim() ?? "";

  return label === "" ? [] : [h.span([h.Class("message-context")], [label])];
};

const threadView = (incident: Incident, h: HtmlBuilder<AppMessage>): Html => {
  if (incident.messages.length > 0) {
    return h.ol(
      [h.Class("thread"), h.AriaLabel("Thread")],
      incident.messages.map((message) =>
        h.li(
          [h.Class("message")],
          [
            h.div(
              [h.Class("message-meta")],
              [
                h.div(
                  [h.Class("message-from")],
                  [
                    h.span([], [message.sender]),
                    ...contextView(message.context, h),
                  ]
                ),
                h.time(
                  [h.Datetime(message.sentAt)],
                  [formatTimestamp(message.sentAt)]
                ),
              ]
            ),
            h.p([h.Class("message-text")], [message.text]),
          ]
        )
      )
    );
  }

  return incident.body.trim() === ""
    ? h.p(
        [h.Class("thread-empty")],
        ["No message text captured for this item."]
      )
    : h.div(
        [h.Class("message")],
        [h.p([h.Class("message-text")], [incident.body])]
      );
};

const copyIdView = (
  model: AppModel,
  incident: Incident,
  h: HtmlBuilder<AppMessage>
): Html => {
  const number = incident.incidentNumber;

  if (number === "") {
    return h.empty;
  }

  const isCopied = Option.exists(
    model.copiedId,
    (itemId) => itemId === incident.id
  );

  return h.div(
    [h.Class("detail-id")],
    [
      h.button(
        [
          h.Type("button"),
          h.Class(isCopied ? "copy-id is-copied" : "copy-id"),
          h.AriaLabel(`Copy incident number ${number}`),
          h.AriaKeyshortcuts("c"),
          h.Title(`Copy ${number} (c)`),
          h.OnClick(Message.ClickedCopyId({ itemId: incident.id })),
        ],
        [
          h.span([h.Class("copy-id-number")], [number]),
          h.span(
            [h.Class("copy-id-label"), h.AriaHidden(true)],
            [isCopied ? "Copied" : "Copy"]
          ),
        ]
      ),
      h.span(
        [h.Class("visually-hidden"), h.AriaLive("polite")],
        [isCopied ? `Copied ${number}` : ""]
      ),
    ]
  );
};

const detailView = (
  model: AppModel,
  incident: Incident,
  h: HtmlBuilder<AppMessage>
): Html => {
  const sender = distinctSender(incident);

  return h.article(
    [h.Class("detail")],
    [
      h.header(
        [h.Class("detail-head")],
        [
          copyIdView(model, incident, h),
          h.h2([h.Class("detail-title")], [incident.headline]),
          h.p(
            [h.Class("detail-meta")],
            [
              `${sourceLabels[incident.source]} (${incident.account})`,
              sender === null ? "" : ` · ${sender}`,
              " · ",
              h.time(
                [h.Datetime(incident.occurredAt)],
                [formatTimestamp(incident.occurredAt)]
              ),
            ]
          ),
        ]
      ),
      tierControl(incident, h),
      actionsView(model, incident, h),
      whyView(incident, h),
      threadView(incident, h),
    ]
  );
};

export const readerPane = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  h.section(
    [h.Class("reader-pane"), h.AriaLabel("Reader")],
    [
      h.button(
        [
          h.Type("button"),
          h.Class("back"),
          h.AriaLabel("Back"),
          h.OnClick(Message.ClickedBack()),
        ],
        [h.span([h.AriaHidden(true)], ["←"]), " Back"]
      ),
      Option.match(model.ruleBar, {
        onNone: () => h.empty,
        onSome: (bar) => ruleBarView(bar, h),
      }),
      Option.match(selectedIncident(model), {
        onNone: () =>
          Option.isNone(model.feed)
            ? h.empty
            : h.p([h.Class("pane-empty")], ["Select an incident to read it."]),
        onSome: (incident) => detailView(model, incident, h),
      }),
    ]
  );
