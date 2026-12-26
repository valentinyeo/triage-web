import type { FeedSource, RankedInbox } from "@triage-web/core/ranked/model";
import { tierLabels } from "@triage-web/core/ranked/model";
import { Option } from "effect";
import type { Document, Html, HtmlBuilder } from "foldkit/html";

import { filterInputId } from "../client/command.js";
import {
  formatTimestamp,
  plural,
  rulesOf,
  sourceLabels,
  tabCount,
  tabLabels,
  tabs,
} from "../client/inbox.js";
import { Message } from "../client/message.js";
import type { AppMessage } from "../client/message.js";
import { Load } from "../client/model.js";
import type {
  AppModel,
  InboxLastChange,
  InboxNotice,
} from "../client/model.js";
import { filterBar } from "./filter-bar.js";
import { listPane } from "./list.js";
import { readerPane } from "./reader.js";

const title = "Triage";

const sourcesId = "source-list";

const rulesId = "rules-drawer";

const noticeCopy = {
  copy_failed: "Couldn't copy incident number.",
  load_failed: "Couldn't load incidents.",
  rule_failed: "Couldn't save that rule change.",
  save_failed: "Couldn't save that change. The incident is back where it was.",
  undo_failed: "Couldn't undo that change.",
} satisfies Record<InboxNotice, string>;

const shortcuts = [
  ["j k", "move"],
  ["1–4", "tier"],
  ["e", "archive"],
  ["h", "defer"],
  ["o", "open"],
  ["c", "copy id"],
  ["/", "filter"],
  ["z", "undo"],
  ["r", "refresh"],
] satisfies readonly (readonly [string, string])[];

const changeCopy = (change: InboxLastChange) => {
  if (change.kind === "archive") {
    return "Archived";
  }

  if (change.kind === "defer") {
    return "Deferred to tomorrow 08:00";
  }

  return change.tier === "noise"
    ? "Marked as Noise"
    : `Moved to ${tierLabels[change.tier]}`;
};

const button = (
  h: HtmlBuilder<AppMessage>,
  label: string,
  className: string,
  message: AppMessage
): Html =>
  h.button([h.Type("button"), h.Class(className), h.OnClick(message)], [label]);

const tabsView = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  h.nav(
    [h.Class("tabs"), h.AriaLabel("Views")],
    tabs.map((tab) => {
      const count = tabCount(model, tab);

      return h.button(
        [
          h.Type("button"),
          h.Class(model.tab === tab ? "tab is-active" : "tab"),
          h.AriaCurrent(model.tab === tab ? "page" : "false"),
          h.OnClick(Message.ClickedTab({ tab })),
        ],
        [
          tabLabels[tab],
          Option.isNone(model.feed) ? "" : " ",
          Option.isNone(model.feed)
            ? h.empty
            : h.span([h.Class("tab-count")], [String(count)]),
        ]
      );
    })
  );

const failingSources = (feed: RankedInbox) =>
  feed.sources.filter((source) => source.status === "fail");

const sourceName = (source: FeedSource) =>
  `${sourceLabels[source.source]} · ${source.account}`;

const healthView = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  Option.match(model.feed, {
    onNone: () => h.empty,
    onSome: (feed) => {
      const failing = failingSources(feed).length;
      const healthy = feed.sources.length - failing;

      return h.button(
        [
          h.Type("button"),
          h.Class(failing > 0 ? "health is-failing" : "health"),
          h.AriaExpanded(model.sourcesOpen),
          h.AriaControls(sourcesId),
          h.OnClick(Message.ClickedToggleSources()),
        ],
        [
          h.span([h.Class("health-dot"), h.AriaHidden(true)]),
          failing > 0
            ? `${plural(failing, "source", "sources")} failing`
            : `${plural(healthy, "source", "sources")} ok`,
        ]
      );
    },
  });

const hasRulesOrCorrections = (model: AppModel): boolean =>
  model.rulesOpen ||
  rulesOf(model).length > 0 ||
  Option.exists(model.feed, (feed) => feed.recentCorrections.length > 0);

const topBar = (model: AppModel, h: HtmlBuilder<AppMessage>): Html => {
  const isLoading = Load.guards.Loading(model.load);

  return h.header(
    [h.Class("topbar")],
    [
      h.div(
        [h.Class("top-left")],
        [h.h1([h.Class("brand")], [title]), tabsView(model, h)]
      ),
      h.div(
        [h.Class("top-right")],
        [
          h.search(
            [h.Class("filter")],
            [
              h.input([
                h.Id(filterInputId),
                h.Type("search"),
                h.Class("filter-input"),
                h.Placeholder("Filter incidents  /"),
                h.AriaLabel("Filter incidents"),
                h.AriaKeyshortcuts("/"),
                h.Autocomplete("off"),
                h.Value(model.filter),
                h.OnInput((value) => Message.ChangedFilter({ value })),
              ]),
            ]
          ),
          healthView(model, h),
          hasRulesOrCorrections(model)
            ? h.button(
                [
                  h.Type("button"),
                  h.Class("quiet"),
                  h.AriaExpanded(model.rulesOpen),
                  h.AriaControls(rulesId),
                  h.OnClick(Message.ClickedToggleRules()),
                ],
                ["Rules"]
              )
            : h.empty,
          h.button(
            [
              h.Type("button"),
              h.Class("quiet"),
              h.AriaKeyshortcuts("r"),
              h.Title("Refresh (r)"),
              h.AriaBusy(isLoading),
              h.OnClick(Message.ClickedRefresh()),
            ],
            [isLoading ? "Refreshing" : "Refresh"]
          ),
        ]
      ),
    ]
  );
};

const sourceStatus = (source: FeedSource) => {
  if (source.status === "fail") {
    return `failed: ${source.reason ?? "no reason given"}`;
  }

  if (source.status === "skip") {
    return source.reason === null ? "skipped" : `skipped: ${source.reason}`;
  }

  return source.count === null ? "ok" : plural(source.count, "item", "items");
};

const sourceList = (feed: RankedInbox, h: HtmlBuilder<AppMessage>): Html =>
  h.ul(
    [h.Id(sourcesId), h.Class("source-list")],
    feed.sources.map((source) =>
      h.keyed("li")(
        `${source.source}:${source.account}`,
        [h.Class(source.status === "fail" ? "source is-failed" : "source")],
        [
          h.span([h.Class("source-name")], [sourceName(source)]),
          h.span([h.Class("source-status")], [sourceStatus(source)]),
        ]
      )
    )
  );

const bannersView = (model: AppModel, h: HtmlBuilder<AppMessage>): Html[] => {
  const feed = Option.getOrNull(model.feed);

  const failing = feed === null ? [] : failingSources(feed);

  const failedArchives = feed === null ? [] : feed.failedArchives;

  return [
    failing.length === 0
      ? h.empty
      : h.div(
          [h.Class("banner is-alert"), h.Role("alert")],
          [
            h.p(
              [],
              [
                `Not loading: ${failing
                  .map(
                    (source) =>
                      `${sourceName(source)} (${source.reason ?? "no reason given"})`
                  )
                  .join(", ")}. Showing the last good incidents.`,
              ]
            ),
          ]
        ),
    feed !== null && model.sourcesOpen ? sourceList(feed, h) : h.empty,
    Option.match(model.notice, {
      onNone: () => h.empty,
      onSome: (notice) =>
        h.div(
          [h.Class("banner is-alert"), h.Role("alert")],
          [
            h.p([], [noticeCopy[notice]]),
            notice === "load_failed"
              ? button(h, "Retry", "banner-action", Message.ClickedRefresh())
              : button(
                  h,
                  "Dismiss",
                  "banner-action",
                  Message.ClickedDismissNotice()
                ),
          ]
        ),
    }),
    failedArchives.length === 0
      ? h.empty
      : h.div(
          [h.Class("banner is-alert"), h.Role("alert")],
          [
            h.p(
              [],
              [
                `${plural(failedArchives.length, "archive", "archives")} didn't reach the mailbox.`,
              ]
            ),
            button(
              h,
              "Retry archive",
              "banner-action",
              Message.ClickedRetryArchives()
            ),
          ]
        ),
  ];
};

const rulesDrawer = (model: AppModel, h: HtmlBuilder<AppMessage>): Html => {
  if (!model.rulesOpen) {
    return h.empty;
  }

  const rules = rulesOf(model);

  const corrections = Option.match(model.feed, {
    onNone: () => [],
    onSome: (feed) => feed.recentCorrections,
  });

  return h.aside(
    [h.Id(rulesId), h.Class("drawer"), h.Role("dialog"), h.AriaLabel("Rules")],
    [
      h.header(
        [h.Class("drawer-head")],
        [
          h.h2([h.Class("drawer-title")], ["Rules"]),
          button(h, "Close", "quiet", Message.ClickedToggleRules()),
        ]
      ),
      rules.length === 0
        ? h.p(
            [h.Class("pane-empty")],
            ["No rules yet. Change a tier with 1–4, then pick Always."]
          )
        : h.ul(
            [h.Class("rule-list")],
            rules.map((rule) =>
              h.keyed("li")(
                rule.id,
                [h.Class("rule")],
                [
                  h.span([h.Class("rule-label")], [rule.label]),
                  h.button(
                    [
                      h.Type("button"),
                      h.Class("row-pill"),
                      h.AriaLabel(`Remove rule: ${rule.label}`),
                      h.OnClick(Message.ClickedRemoveRule({ ruleId: rule.id })),
                    ],
                    ["Remove"]
                  ),
                ]
              )
            )
          ),
      h.h3([h.Class("card-label")], ["Recent corrections"]),
      corrections.length === 0
        ? h.p([h.Class("pane-empty")], ["No corrections yet."])
        : h.ul(
            [h.Class("correction-list")],
            corrections.map((correction) =>
              h.keyed("li")(
                correction.id,
                [h.Class("correction")],
                [
                  h.span(
                    [h.Class("correction-headline")],
                    [correction.headline]
                  ),
                  h.span(
                    [h.Class("correction-tiers")],
                    [
                      `${tierLabels[correction.predictedTier]} → ${tierLabels[correction.chosenTier]} · `,
                      h.time(
                        [h.Datetime(correction.createdAt)],
                        [formatTimestamp(correction.createdAt)]
                      ),
                    ]
                  ),
                ]
              )
            )
          ),
    ]
  );
};

const toastView = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  Option.match(model.lastChange.pipe(Option.filter(() => model.toastVisible)), {
    onNone: () => h.empty,
    onSome: (change) =>
      h.div(
        [h.Class("toast"), h.Role("status")],
        [
          h.span(
            [h.Class("toast-text")],
            [`${changeCopy(change)}: ${change.headline}`]
          ),
          h.button(
            [
              h.Type("button"),
              h.Class("toast-undo"),
              h.AriaKeyshortcuts("z"),
              h.Title("Undo (z)"),
              h.Disabled(!change.settled),
              h.OnClick(Message.ClickedUndo()),
            ],
            ["Undo"]
          ),
        ]
      ),
  });

const keyBar = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  h.footer(
    [h.Class("keybar")],
    [
      h.ul(
        [h.Class("keys")],
        shortcuts.map(([keys, label]) =>
          h.keyed("li")(keys, [], [h.kbd([], [keys]), ` ${label}`])
        )
      ),
      Option.match(
        model.feed.pipe(
          Option.flatMap((feed) => Option.fromNullishOr(feed.updatedAt))
        ),
        {
          onNone: () => h.empty,
          onSome: (updatedAt) =>
            h.span(
              [h.Class("updated")],
              [
                "Ranked ",
                h.time([h.Datetime(updatedAt)], [formatTimestamp(updatedAt)]),
              ]
            ),
        }
      ),
    ]
  );

export const view = (
  model: AppModel,
  h: HtmlBuilder<AppMessage>
): Document => ({
  body: h.div(
    [h.Class(model.readerOpen ? "app is-reading" : "app")],
    [
      topBar(model, h),
      filterBar(model, h),
      ...bannersView(model, h),
      h.main(
        [h.Class("workspace")],
        [listPane(model, h), readerPane(model, h)]
      ),
      keyBar(model, h),
      toastView(model, h),
      rulesDrawer(model, h),
    ]
  ),
  title,
});
