import {
  BriefMarkKindSchema,
  CurrentBriefViewSchema,
} from "@triage-web/core/brief/model";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

export const MarkAction = Schema.Literals(["archive", "defer", "done", "undo"]);

export type BriefMarkAction = typeof MarkAction.Type;

export const Shortcut = Schema.Literals([
  "archive",
  "defer",
  "done",
  "next",
  "open",
  "previous",
  "refresh",
  "undo",
]);

export type BriefShortcut = typeof Shortcut.Type;

export const Message = defineMessageUnion({
  ClickedDismissNotice: {},
  ClickedMark: { itemId: Schema.String, kind: BriefMarkKindSchema },
  ClickedRefresh: {},
  ClickedRetryArchives: {},
  ClickedToggleSources: {},
  ClickedUndo: {},
  CompletedFocusItem: {},
  CompletedOpenItem: {},
  FailedFetchBrief: {},
  FailedPostMark: { action: MarkAction, itemId: Schema.String },
  PressedShortcut: { shortcut: Shortcut },
  SucceededFetchBrief: { brief: CurrentBriefViewSchema },
  SucceededPostMark: { action: MarkAction, itemId: Schema.String },
});

export type AppMessage = typeof Message.Type;
