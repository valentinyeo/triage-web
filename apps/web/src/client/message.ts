import {
  InboxRuleSchema,
  RankedInboxSchema,
  TierSchema,
} from "@triage-web/core/ranked/model";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";

import { OpenPlatformSchema } from "./external-link.js";
import { Placement, Tab } from "./model.js";

export const MarkAction = Schema.Literals(["archive", "defer", "undo"]);

export type InboxMarkAction = typeof MarkAction.Type;

export const Shortcut = Schema.Literals([
  "archive",
  "copyId",
  "defer",
  "escape",
  "filter",
  "fyi",
  "next",
  "noise",
  "now",
  "open",
  "previous",
  "refresh",
  "soon",
  "undo",
]);

export type InboxShortcut = typeof Shortcut.Type;

export const Message = defineMessageUnion({
  ChangedFilter: { value: Schema.String },
  ClickedAlwaysRule: {},
  ClickedArchive: { itemId: Schema.String },
  ClickedBack: {},
  ClickedChannel: { channel: Schema.String },
  ClickedCopyId: { itemId: Schema.String },
  ClickedDefer: { itemId: Schema.String },
  ClickedDismissNotice: {},
  ClickedDismissRuleBar: {},
  ClickedIncident: { itemId: Schema.String },
  ClickedProject: { project: Schema.NullOr(Schema.String) },
  ClickedRefresh: {},
  ClickedRemoveRule: { ruleId: Schema.String },
  ClickedRestore: { itemId: Schema.String },
  ClickedRetryArchives: {},
  ClickedTab: { tab: Tab },
  ClickedTier: { itemId: Schema.String, tier: TierSchema },
  ClickedToggleFyi: {},
  ClickedToggleRules: {},
  ClickedToggleSources: {},
  ClickedUndo: {},
  CompletedDomTask: {},
  DetectedPlatform: { platform: OpenPlatformSchema },
  ExpiredToast: { toastId: Schema.Number },
  FailedCopyIncidentNumber: {},
  FailedDeleteRule: { rule: InboxRuleSchema },
  FailedFetchFeed: {},
  FailedPostMark: { before: Placement, isUndo: Schema.Boolean },
  FailedPostTier: {
    before: Placement,
    isRule: Schema.Boolean,
    isUndo: Schema.Boolean,
  },
  PoppedHistory: {},
  PressedEnter: { onControl: Schema.Boolean },
  PressedShortcut: { shortcut: Shortcut },
  SucceededCopyIncidentNumber: { itemId: Schema.String },
  SucceededDeleteRule: { ruleId: Schema.String },
  SucceededFetchFeed: { feed: RankedInboxSchema, nowMillis: Schema.Number },
  SucceededPostMark: { itemId: Schema.String },
  SucceededPostTier: { isRule: Schema.Boolean, itemId: Schema.String },
});

export type AppMessage = typeof Message.Type;
