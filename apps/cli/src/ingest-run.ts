import { defineContract, implement } from "@triage-web/capability";
import type { OutputOf } from "@triage-web/capability";
import {
  InboxError,
  LoadedRunError,
  SequenceSchema,
  readSavedRun,
} from "@triage-web/core";
import { Effect, Schema } from "effect";

import { remoteIngest } from "./inbox.js";

export const ingestRunContract = defineContract("ingest-run", {
  annotations: { idempotent: false, readOnly: false },
  description: "Send one saved ranking run folder to the inbox API",
  failure: Schema.Union([InboxError, LoadedRunError]),
  input: Schema.Struct({
    folder: Schema.String.annotate({
      description: "Saved ranking run folder to read",
    }),
  }),
  output: Schema.Struct({ itemCount: Schema.Int, seq: SequenceSchema }),
});

export const formatIngestRun = (
  output: OutputOf<typeof ingestRun>["Type"]
): string => `items=${output.itemCount} seq=${output.seq}`;

export const ingestRun = implement(ingestRunContract, ({ folder }) =>
  readSavedRun(folder).pipe(
    Effect.flatMap((loaded) => remoteIngest.handler(loaded.snapshot))
  )
);
