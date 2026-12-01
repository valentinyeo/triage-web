import type {
  BriefItem,
  BriefMarkKind,
  BriefRun,
  BriefSourceHealth,
  CurrentBriefView,
} from "@triage-web/core/brief/model";
import { Option } from "effect";
import type { Document, Html, HtmlBuilder } from "foldkit/html";

import {
  formatPublished,
  pendingArchives,
  plural,
  slotLabels,
  sourceLabels,
  withoutHidden,
} from "../client/brief.js";
import { Message } from "../client/message.js";
import type { AppMessage } from "../client/message.js";
import { Load } from "../client/model.js";
import type { AppModel, BriefNotice } from "../client/model.js";
import { itemList } from "./item.js";

const title = "Triage Brief";

const sourcesId = "brief-sources";

const emptyBriefCopy =
  "No brief published yet. Runs at 08:00, 12:00, and 16:00 Berlin.";

const noticeCopy = {
  load_failed: "Couldn't load the brief.",
  mark_failed: "Couldn't save that change. The item is back in the list.",
  undo_failed: "Couldn't undo that change. The item stays cleared.",
} satisfies Record<BriefNotice, string>;

const lastMarkCopy = {
  archive: "Archived",
  defer: "Moved to tomorrow 08:00",
  done: "Done",
} satisfies Record<BriefMarkKind, string>;

const button = (
  h: HtmlBuilder<AppMessage>,
  label: string,
  message: AppMessage,
  className: string
): Html =>
  h.button([h.Type("button"), h.Class(className), h.OnClick(message)], [label]);

const headerView = (model: AppModel, h: HtmlBuilder<AppMessage>): Html => {
  const isLoading = Load.guards.Loading(model.load);

  const run = model.brief.pipe(
    Option.flatMap((brief) => Option.fromNullishOr(brief.run))
  );

  return h.header(
    [h.Class("brief-header")],
    [
      h.div(
        [h.Class("brief-heading")],
        [
          h.h1([h.Class("brief-title")], [title]),
          Option.match(run, {
            onNone: () => h.empty,
            onSome: (current) =>
              h.p(
                [h.Class("brief-meta")],
                [
                  `${slotLabels[current.slot]} · `,
                  h.time(
                    [h.Datetime(current.publishedAt)],
                    [formatPublished(current.publishedAt)]
                  ),
                ]
              ),
          }),
        ]
      ),
      h.button(
        [
          h.Type("button"),
          h.Class("brief-button"),
          h.AriaKeyshortcuts("r"),
          h.Title("Refresh (r)"),
          h.AriaBusy(isLoading),
          h.OnClick(Message.ClickedRefresh()),
        ],
        [isLoading ? "Refreshing" : "Refresh"]
      ),
    ]
  );
};

const noticeView = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  Option.match(model.notice, {
    onNone: () => h.empty,
    onSome: (notice) =>
      h.div(
        [h.Class("brief-alert"), h.Role("alert")],
        [
          h.p([], [noticeCopy[notice]]),
          notice === "load_failed"
            ? button(h, "Retry", Message.ClickedRefresh(), "brief-alert-action")
            : button(
                h,
                "Dismiss",
                Message.ClickedDismissNotice(),
                "brief-alert-action"
              ),
        ]
      ),
  });

const archiveAlertView = (
  brief: CurrentBriefView,
  model: AppModel,
  h: HtmlBuilder<AppMessage>
): Html => {
  const failed = pendingArchives(brief, model.hidden);

  return failed.length === 0
    ? h.empty
    : h.div(
        [h.Class("brief-alert"), h.Role("alert")],
        [
          h.p(
            [],
            [
              `${plural(failed.length, "archive", "archives")} didn't reach the mailbox. ${failed.length === 1 ? "It is" : "They are"} back in the brief.`,
            ]
          ),
          button(
            h,
            "Retry archive",
            Message.ClickedRetryArchives(),
            "brief-alert-action"
          ),
        ]
      );
};

const sourceStatus = (source: BriefSourceHealth) => {
  if (source.status === "fail") {
    return `failed: ${source.reason ?? "no reason given"}`;
  }

  if (source.status === "skip") {
    return source.reason === null ? "skipped" : `skipped: ${source.reason}`;
  }

  return source.count === null ? "ok" : plural(source.count, "item", "items");
};

const healthySummary = (count: number) => {
  if (count === 0) {
    return "No sources reported";
  }

  return count === 1 ? "1 source ok" : `All ${count} sources ok`;
};

const sourceList = (run: BriefRun, h: HtmlBuilder<AppMessage>): Html =>
  h.ul(
    [h.Id(sourcesId), h.Class("brief-source-list")],
    run.sources.map((source) =>
      h.keyed("li")(
        `${source.source}:${source.account}`,
        [
          h.Class(
            source.status === "fail" ? "brief-source is-failed" : "brief-source"
          ),
        ],
        [
          h.span(
            [h.Class("brief-source-name")],
            [`${sourceLabels[source.source]} · ${source.account}`]
          ),
          h.span([h.Class("brief-source-status")], [sourceStatus(source)]),
        ]
      )
    )
  );

const sourcesView = (
  brief: CurrentBriefView,
  run: BriefRun,
  model: AppModel,
  h: HtmlBuilder<AppMessage>
): Html => {
  if (brief.hasFailedSource) {
    const failedCount = run.sources.filter(
      (source) => source.status === "fail"
    ).length;

    return h.section(
      [h.Class("brief-sources is-failing"), h.Role("alert")],
      [
        h.p(
          [h.Class("brief-sources-summary")],
          [
            `${plural(failedCount, "source", "sources")} failed. Showing the last good items.`,
          ]
        ),
        sourceList(run, h),
      ]
    );
  }

  return h.section(
    [h.Class("brief-sources")],
    [
      h.button(
        [
          h.Type("button"),
          h.Class("brief-sources-toggle"),
          h.AriaExpanded(model.sourcesOpen),
          h.AriaControls(sourcesId),
          h.OnClick(Message.ClickedToggleSources()),
        ],
        [healthySummary(run.sources.length)]
      ),
      model.sourcesOpen ? sourceList(run, h) : h.empty,
    ]
  );
};

const sectionView = (
  h: HtmlBuilder<AppMessage>,
  heading: string,
  children: readonly Html[]
): Html =>
  h.section(
    [h.Class("brief-section")],
    [h.h2([h.Class("brief-section-title")], [heading]), ...children]
  );

const emptyLine = (h: HtmlBuilder<AppMessage>, copy: string): Html =>
  h.p([h.Class("brief-empty")], [copy]);

const listOrEmpty = (
  model: AppModel,
  items: readonly BriefItem[],
  h: HtmlBuilder<AppMessage>,
  copy: string
): Html =>
  items.length === 0 ? emptyLine(h, copy) : itemList(model, items, h);

const clientsView = (
  model: AppModel,
  brief: CurrentBriefView,
  h: HtmlBuilder<AppMessage>
): Html =>
  brief.clients.length === 0
    ? h.empty
    : sectionView(
        h,
        "Clients",
        brief.clients.map((section) =>
          h.keyed("div")(
            section.client.slug,
            [h.Class("brief-client")],
            [
              h.h3([h.Class("brief-client-name")], [section.client.name]),
              section.client.checkedSummary === ""
                ? h.empty
                : h.p(
                    [h.Class("brief-client-summary")],
                    [section.client.checkedSummary]
                  ),
              listOrEmpty(model, section.items, h, "Nothing new."),
            ]
          )
        )
      );

const clearedCopy = (run: BriefRun) => {
  const cleared = `Cleared ${plural(run.clearedCount, "item", "items")}`;

  return run.clearedSummary === ""
    ? cleared
    : `${cleared} — ${run.clearedSummary}`;
};

const runView = (
  model: AppModel,
  brief: CurrentBriefView,
  run: BriefRun,
  h: HtmlBuilder<AppMessage>
): readonly Html[] => [
  sourcesView(brief, run, model, h),
  sectionView(h, "Act now", [
    listOrEmpty(model, brief.actNow, h, "Nothing needs you right now."),
    brief.actNowOverflow > 0
      ? h.p([h.Class("brief-more")], [`+${brief.actNowOverflow} more`])
      : h.empty,
  ]),
  sectionView(h, "Waiting on your reply", [
    listOrEmpty(model, brief.needsReply, h, "Nobody is waiting on you."),
  ]),
  clientsView(model, brief, h),
  sectionView(h, "Schedule", [
    listOrEmpty(model, brief.schedule, h, "Nothing on the calendar."),
  ]),
  h.footer(
    [h.Class("brief-footer")],
    [
      h.p([h.Class("brief-cleared")], [clearedCopy(run)]),
      h.p(
        [h.Class("brief-keys")],
        [
          "j / k move · o open · e done · h tomorrow · a archive · z undo · r refresh",
        ]
      ),
    ]
  ),
];

const briefView = (
  model: AppModel,
  h: HtmlBuilder<AppMessage>
): readonly Html[] =>
  Option.match(model.brief, {
    onNone: () => [
      Load.guards.Loading(model.load)
        ? h.p([h.Class("brief-loading")], ["Loading the brief…"])
        : h.empty,
    ],
    onSome: (fetched) => {
      const brief = withoutHidden(fetched, model.hidden);

      return [
        archiveAlertView(fetched, model, h),
        ...(brief.run === null
          ? [h.p([h.Class("brief-empty-state")], [emptyBriefCopy])]
          : runView(model, brief, brief.run, h)),
      ];
    },
  });

const undoView = (model: AppModel, h: HtmlBuilder<AppMessage>): Html =>
  Option.match(model.lastMark, {
    onNone: () => h.empty,
    onSome: (mark) =>
      h.div(
        [h.Class("brief-undo"), h.Role("status")],
        [
          h.span(
            [h.Class("brief-undo-text")],
            [`${lastMarkCopy[mark.kind]}: ${mark.headline}`]
          ),
          h.button(
            [
              h.Type("button"),
              h.Class("brief-undo-action"),
              h.AriaKeyshortcuts("z"),
              h.Title("Undo (z)"),
              h.Disabled(!mark.settled),
              h.OnClick(Message.ClickedUndo()),
            ],
            ["Undo"]
          ),
        ]
      ),
  });

export const view = (
  model: AppModel,
  h: HtmlBuilder<AppMessage>
): Document => ({
  body: h.main(
    [h.Class("brief")],
    [
      headerView(model, h),
      noticeView(model, h),
      ...briefView(model, h),
      undoView(model, h),
    ]
  ),
  title,
});
