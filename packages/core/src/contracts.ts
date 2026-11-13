import { defineContract } from "@triage-web/capability/contract";
import { Schema } from "effect";

import { AssetReadError } from "./asset-read-error.js";
import { FileStatsError, FileStatsSchema } from "./stats.js";

export { AssetReadError } from "./asset-read-error.js";

export { NoPath } from "./no-path.js";

export { UnknownPage } from "./unknown-page.js";

export {
  ingestContract,
  snapshotContract,
  syncContract,
} from "./inbox/contracts.js";

const ContentKind = Schema.Literals(["law", "skill", "lore", "prompt"]);

export const SearchMatch = Schema.Struct({
  description: Schema.String,
  digest: Schema.String,
  excerpt: Schema.String,
  id: Schema.String,
  kind: ContentKind,
  routePath: Schema.String,
  score: Schema.Finite,
  title: Schema.String,
});

export const SearchOutput = Schema.Struct({
  matches: Schema.Array(SearchMatch),
  total: Schema.Finite,
});

export const ReadOutput = Schema.Struct({
  description: Schema.String,
  digest: Schema.String,
  id: Schema.String,
  kind: ContentKind,
  routePath: Schema.String,
  sourcePath: Schema.String,
  text: Schema.String,
  title: Schema.String,
});

export class ResourceNotFound extends Schema.TaggedError<
  ResourceNotFound,
  { readonly brand: unique symbol }
>()("ResourceNotFound", {
  id: Schema.String,
  message: Schema.String,
}) {}

export const inspectFileContract = defineContract("inspectFile", {
  annotations: { idempotent: true, readOnly: true },
  description: "Count bytes, characters, words, and lines in a file",
  failure: FileStatsError,
  input: Schema.Struct({
    path: Schema.String.annotate({ description: "File to inspect" }),
  }),
  output: FileStatsSchema,
});

export const searchContract = defineContract("search", {
  annotations: { idempotent: true, readOnly: true },
  description:
    "Search triage-web repository law and skills. Returns stable resource ids for read.",
  failure: AssetReadError,
  input: Schema.Struct({
    limit: Schema.optional(Schema.Finite),
    query: Schema.String,
  }),
  output: SearchOutput,
});

export const readContract = defineContract("read", {
  annotations: { idempotent: true, readOnly: true },
  description:
    "Read one exact triage-web law or skill document by the resource id returned from search.",
  failure: Schema.Union([ResourceNotFound, AssetReadError]),
  input: Schema.Struct({ id: Schema.String }),
  output: ReadOutput,
});
