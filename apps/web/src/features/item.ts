import type { BriefItem, BriefMarkKind } from "@triage-web/core/brief/model";
import { Option } from "effect";
import type { Attribute, Html, HtmlBuilder } from "foldkit/html";

import { canArchive, domIdOf } from "../client/brief.js";
import { Message } from "../client/message.js";
import type { AppMessage } from "../client/message.js";
import type { AppModel } from "../client/model.js";

const externalLink = (
  h: HtmlBuilder<AppMessage>,
  url: string,
  attributes: readonly Attribute<AppMessage>[],
  label: string
): Html =>
  h.a(
    [
      ...attributes,
      h.Href(url),
      h.Target("_blank"),
      h.Rel("noopener noreferrer"),
    ],
    [label]
  );

const headlineView = (item: BriefItem, h: HtmlBuilder<AppMessage>): Html => {
  if (item.url === null) {
    return h.span(
      [h.Id(domIdOf(item.id)), h.Class("brief-headline"), h.Tabindex(-1)],
      [item.headline]
    );
  }

  return item.section === "schedule"
    ? h.span([h.Class("brief-headline")], [item.headline])
    : externalLink(
        h,
        item.url,
        [h.Id(domIdOf(item.id)), h.Class("brief-headline")],
        item.headline
      );
};

const joinView = (item: BriefItem, h: HtmlBuilder<AppMessage>): Html =>
  item.url !== null && item.section === "schedule"
    ? externalLink(
        h,
        item.url,
        [h.Id(domIdOf(item.id)), h.Class("brief-link")],
        "Join"
      )
    : h.empty;

const actionButton = (
  h: HtmlBuilder<AppMessage>,
  item: BriefItem,
  label: string,
  key: string,
  kind: BriefMarkKind
): Html =>
  h.button(
    [
      h.Type("button"),
      h.Class("brief-action"),
      h.AriaLabel(`${label}: ${item.headline}`),
      h.AriaKeyshortcuts(key),
      h.Title(`${label} (${key})`),
      h.OnClick(Message.ClickedMark({ itemId: item.id, kind })),
    ],
    [label]
  );

export const itemView = (
  model: AppModel,
  item: BriefItem,
  h: HtmlBuilder<AppMessage>
): Html => {
  const isFocused = Option.contains(model.focusedId, item.id);

  return h.keyed("li")(
    item.id,
    [
      h.Class(isFocused ? "brief-item is-focused" : "brief-item"),
      h.AriaCurrent(isFocused ? "true" : "false"),
    ],
    [
      h.div(
        [h.Class("brief-item-main")],
        [
          item.badge === null
            ? h.empty
            : h.span([h.Class("brief-badge")], [item.badge]),
          h.div(
            [h.Class("brief-item-text")],
            [
              headlineView(item, h),
              item.detail === ""
                ? h.empty
                : h.p([h.Class("brief-detail")], [item.detail]),
            ]
          ),
          joinView(item, h),
        ]
      ),
      h.div(
        [h.Class("brief-actions")],
        [
          actionButton(h, item, "Done", "e", "done"),
          actionButton(h, item, "Tomorrow", "h", "defer"),
          canArchive(item)
            ? actionButton(h, item, "Archive", "a", "archive")
            : h.empty,
        ]
      ),
    ]
  );
};

export const itemList = (
  model: AppModel,
  items: readonly BriefItem[],
  h: HtmlBuilder<AppMessage>
): Html =>
  h.ul(
    [h.Class("brief-list")],
    items.map((item) => itemView(model, item, h))
  );
