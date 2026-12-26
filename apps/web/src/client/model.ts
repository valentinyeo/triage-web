import { SourceSchema } from "@triage-web/core/inbox/model";
import {
  IncidentSchema,
  InboxRuleSchema,
  RankedInboxSchema,
  TierSchema,
} from "@triage-web/core/ranked/model";
import { Option, Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";

import { OpenPlatformSchema } from "./external-link.js";

export const Load = defineTaggedUnion({
  Failed: {},
  Loading: {},
  Ready: {},
});

export const Tab = Schema.Literals(["inbox", "deferred", "archived"]);

export type InboxTab = typeof Tab.Type;

export const Placement = Schema.Struct({
  bucket: Tab,
  incident: IncidentSchema,
});

export type IncidentPlacement = typeof Placement.Type;

export const Overlay = Schema.Struct({
  bucket: Tab,
  incident: IncidentSchema,
  settled: Schema.Boolean,
});

export type IncidentOverlay = typeof Overlay.Type;

export const ChangeKind = Schema.Literals(["archive", "defer", "tier"]);

export type InboxChangeKind = typeof ChangeKind.Type;

export const LastChange = Schema.Struct({
  before: Placement,
  headline: Schema.String,
  itemId: Schema.String,
  kind: ChangeKind,
  settled: Schema.Boolean,
  tier: TierSchema,
});

export type InboxLastChange = typeof LastChange.Type;

export const RuleBar = Schema.Struct({
  account: Schema.String,
  channel: Schema.NullOr(Schema.String),
  headline: Schema.String,
  itemId: Schema.String,
  previousTier: TierSchema,
  sender: Schema.String,
  source: SourceSchema,
  tier: TierSchema,
});

export type InboxRuleBar = typeof RuleBar.Type;

export const Notice = Schema.Literals([
  "copy_failed",
  "load_failed",
  "save_failed",
  "undo_failed",
  "rule_failed",
]);

export type InboxNotice = typeof Notice.Type;

export const Model = Schema.Struct({
  addedRules: Schema.Array(InboxRuleSchema),
  channelFilter: Schema.Option(Schema.String),
  copiedId: Schema.Option(Schema.String),
  feed: Schema.Option(RankedInboxSchema),
  filter: Schema.String,
  fyiOpen: Schema.Boolean,
  lastChange: Schema.Option(LastChange),
  load: Load,
  notice: Schema.Option(Notice),
  nowMillis: Schema.Number,
  openPlatform: OpenPlatformSchema,
  overlays: Schema.Array(Overlay),
  projectFilter: Schema.Option(Schema.String),
  readerHistoryPushed: Schema.Boolean,
  readerOpen: Schema.Boolean,
  removedRuleIds: Schema.Array(Schema.String),
  ruleBar: Schema.Option(RuleBar),
  rulesOpen: Schema.Boolean,
  selectedId: Schema.Option(Schema.String),
  sourcesOpen: Schema.Boolean,
  tab: Tab,
  toastId: Schema.Number,
  toastVisible: Schema.Boolean,
});

export type AppModel = typeof Model.Type;

export const initialModel: AppModel = {
  addedRules: [],
  channelFilter: Option.none(),
  copiedId: Option.none(),
  feed: Option.none(),
  filter: "",
  fyiOpen: false,
  lastChange: Option.none(),
  load: Load.Loading(),
  notice: Option.none(),
  nowMillis: 0,
  openPlatform: "other",
  overlays: [],
  projectFilter: Option.none(),
  readerHistoryPushed: false,
  readerOpen: false,
  removedRuleIds: [],
  ruleBar: Option.none(),
  rulesOpen: false,
  selectedId: Option.none(),
  sourcesOpen: false,
  tab: "inbox",
  toastId: 0,
  toastVisible: false,
};
