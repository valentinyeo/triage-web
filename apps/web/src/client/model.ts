import {
  BriefMarkKindSchema,
  CurrentBriefViewSchema,
} from "@triage-web/core/brief/model";
import { Option, Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";

export const Load = defineTaggedUnion({
  Failed: {},
  Loading: {},
  Ready: {},
});

export const Notice = Schema.Literals([
  "load_failed",
  "mark_failed",
  "undo_failed",
]);

export type BriefNotice = typeof Notice.Type;

export const LastMark = Schema.Struct({
  account: Schema.String,
  headline: Schema.String,
  itemId: Schema.String,
  kind: BriefMarkKindSchema,
  settled: Schema.Boolean,
});

export type BriefLastMark = typeof LastMark.Type;

export const Model = Schema.Struct({
  brief: Schema.Option(CurrentBriefViewSchema),
  focusedId: Schema.Option(Schema.String),
  hidden: Schema.Array(Schema.String),
  lastMark: Schema.Option(LastMark),
  load: Load,
  notice: Schema.Option(Notice),
  sourcesOpen: Schema.Boolean,
});

export type AppModel = typeof Model.Type;

export const initialModel: AppModel = {
  brief: Option.none(),
  focusedId: Option.none(),
  hidden: [],
  lastMark: Option.none(),
  load: Load.Loading(),
  notice: Option.none(),
  sourcesOpen: false,
};
