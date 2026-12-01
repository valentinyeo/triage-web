import type {
  BriefItem,
  BriefMark,
  BriefMarkKind,
} from "@triage-web/core/brief/model";
import { Option } from "effect";
import type { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";

import {
  canArchive,
  domIdOf,
  neighbourOf,
  orderedItems,
  pendingArchives,
  withoutHidden,
} from "./brief.js";
import { FetchBrief, FocusItem, OpenItem, PostMark } from "./command.js";
import { Message } from "./message.js";
import type { AppMessage, BriefMarkAction, BriefShortcut } from "./message.js";
import { Load } from "./model.js";
import type { AppModel, BriefLastMark, BriefNotice } from "./model.js";

type AppUpdate = Update.Return<AppModel, AppMessage>;

const visibleItems = (model: AppModel): readonly BriefItem[] =>
  Option.match(model.brief, {
    onNone: () => [],
    onSome: (brief) => orderedItems(withoutHidden(brief, model.hidden)),
  });

const findVisible = (model: AppModel, itemId: string) =>
  Option.fromNullishOr(visibleItems(model).find((item) => item.id === itemId));

const focusedItem = (model: AppModel) =>
  model.focusedId.pipe(Option.flatMap((itemId) => findVisible(model, itemId)));

const focusCommands = (target: Option.Option<BriefItem>) =>
  Option.toArray(
    target.pipe(Option.map((item) => FocusItem({ domId: domIdOf(item.id) })))
  );

const withHidden = (hidden: readonly string[], itemId: string) =>
  hidden.includes(itemId) ? hidden : [...hidden, itemId];

const withoutId = (hidden: readonly string[], itemId: string) =>
  hidden.filter((hiddenId) => hiddenId !== itemId);

const refresh = (model: AppModel): AppUpdate => ({
  commands: [FetchBrief()],
  model: modifyFields(model, { load: () => Load.Loading() }),
});

const markItem = (
  model: AppModel,
  item: BriefItem,
  kind: BriefMarkKind
): AppUpdate => {
  if (kind === "archive" && !canArchive(item)) {
    return { model };
  }

  const isFocused = Option.contains(model.focusedId, item.id);

  const nextFocus = isFocused
    ? neighbourOf(visibleItems(model), item.id)
    : Option.none();

  const lastMark: BriefLastMark = {
    account: item.account,
    headline: item.headline,
    itemId: item.id,
    kind,
    settled: false,
  };

  return {
    commands: [
      PostMark({ account: item.account, action: kind, itemId: item.id }),
      ...focusCommands(nextFocus),
    ],
    model: modifyFields(model, {
      focusedId: (focusedId) =>
        isFocused ? nextFocus.pipe(Option.map((next) => next.id)) : focusedId,
      hidden: (hidden) => withHidden(hidden, item.id),
      lastMark: () => Option.some(lastMark),
      notice: () => Option.none(),
    }),
  };
};

const undo = (model: AppModel): AppUpdate =>
  Option.match(model.lastMark.pipe(Option.filter((mark) => mark.settled)), {
    onNone: () => ({ model }),
    onSome: (mark) => ({
      commands: [
        PostMark({
          account: mark.account,
          action: "undo",
          itemId: mark.itemId,
        }),
      ],
      model: modifyFields(model, {
        hidden: (hidden) => withoutId(hidden, mark.itemId),
        lastMark: () => Option.none(),
        notice: () => Option.none(),
      }),
    }),
  });

const retryArchives = (model: AppModel): AppUpdate => {
  const marks: readonly BriefMark[] = Option.match(model.brief, {
    onNone: () => [],
    onSome: (brief) => pendingArchives(brief, model.hidden),
  });

  const retried = marks.flatMap((mark) =>
    mark.account === null
      ? []
      : [{ account: mark.account, itemId: mark.itemId }]
  );

  if (retried.length === 0) {
    return { model };
  }

  return {
    commands: retried.map(({ account, itemId }) =>
      PostMark({ account, action: "archive", itemId })
    ),
    model: modifyFields(model, {
      hidden: (hidden) => [...hidden, ...retried.map(({ itemId }) => itemId)],
      notice: () => Option.none(),
    }),
  };
};

const moveFocus = (model: AppModel, step: 1 | -1): AppUpdate => {
  const items = visibleItems(model);

  const currentIndex = Option.match(model.focusedId, {
    onNone: () => -1,
    onSome: (itemId) => items.findIndex((item) => item.id === itemId),
  });

  const startIndex = step === 1 ? 0 : items.length - 1;

  const nextIndex =
    currentIndex === -1
      ? startIndex
      : Math.min(Math.max(currentIndex + step, 0), items.length - 1);

  const target = Option.fromNullishOr(items.at(nextIndex));

  return Option.match(target, {
    onNone: () => ({ model }),
    onSome: (item) => ({
      commands: focusCommands(target),
      model: modifyFields(model, { focusedId: () => Option.some(item.id) }),
    }),
  });
};

const withFocused = (
  model: AppModel,
  apply: (item: BriefItem) => AppUpdate
): AppUpdate =>
  Option.match(focusedItem(model), {
    onNone: () => ({ model }),
    onSome: apply,
  });

const openItem = (model: AppModel, item: BriefItem): AppUpdate =>
  item.url === null
    ? { model }
    : { commands: [OpenItem({ url: item.url })], model };

const shortcutHandlers = {
  archive: (model: AppModel) =>
    withFocused(model, (item) => markItem(model, item, "archive")),
  defer: (model: AppModel) =>
    withFocused(model, (item) => markItem(model, item, "defer")),
  done: (model: AppModel) =>
    withFocused(model, (item) => markItem(model, item, "done")),
  next: (model: AppModel) => moveFocus(model, 1),
  open: (model: AppModel) =>
    withFocused(model, (item) => openItem(model, item)),
  previous: (model: AppModel) => moveFocus(model, -1),
  refresh,
  undo,
} satisfies Record<BriefShortcut, (model: AppModel) => AppUpdate>;

const markFailed = (
  model: AppModel,
  action: BriefMarkAction,
  itemId: string
): AppUpdate => {
  if (action === "undo") {
    return {
      model: modifyFields(model, {
        hidden: (hidden) => withHidden(hidden, itemId),
        notice: () => Option.some<BriefNotice>("undo_failed"),
      }),
    };
  }

  return {
    model: modifyFields(model, {
      hidden: (hidden) => withoutId(hidden, itemId),
      lastMark: (lastMark) =>
        lastMark.pipe(Option.filter((mark) => mark.itemId !== itemId)),
      notice: () => Option.some<BriefNotice>("mark_failed"),
    }),
  };
};

const markSucceeded = (
  model: AppModel,
  action: BriefMarkAction,
  itemId: string
): AppUpdate => ({
  model:
    action === "undo"
      ? model
      : modifyFields(model, {
          lastMark: (lastMark) =>
            lastMark.pipe(
              Option.map((mark) =>
                mark.itemId === itemId ? { ...mark, settled: true } : mark
              )
            ),
        }),
});

export const update = (model: AppModel, message: AppMessage): AppUpdate =>
  Message.match<AppUpdate>(message, {
    ClickedDismissNotice: () => ({
      model: modifyFields(model, { notice: () => Option.none() }),
    }),
    ClickedMark: ({ itemId, kind }) =>
      Option.match(findVisible(model, itemId), {
        onNone: () => ({ model }),
        onSome: (item) => markItem(model, item, kind),
      }),
    ClickedRefresh: () => refresh(model),
    ClickedRetryArchives: () => retryArchives(model),
    ClickedToggleSources: () => ({
      model: modifyFields(model, { sourcesOpen: (isOpen) => !isOpen }),
    }),
    ClickedUndo: () => undo(model),
    CompletedFocusItem: () => ({ model }),
    CompletedOpenItem: () => ({ model }),
    FailedFetchBrief: () => ({
      model: modifyFields(model, {
        load: () => Load.Failed(),
        notice: () => Option.some<BriefNotice>("load_failed"),
      }),
    }),
    FailedPostMark: ({ action, itemId }) => markFailed(model, action, itemId),
    PressedShortcut: ({ shortcut }) => shortcutHandlers[shortcut](model),
    SucceededFetchBrief: ({ brief }) => ({
      model: modifyFields(model, {
        brief: () => Option.some(brief),
        load: () => Load.Ready(),
        notice: (notice) =>
          notice.pipe(Option.filter((current) => current !== "load_failed")),
      }),
    }),
    SucceededPostMark: ({ action, itemId }) =>
      markSucceeded(model, action, itemId),
  });
