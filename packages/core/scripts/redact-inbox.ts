#!/usr/bin/env node

import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  LabelsFileSchema,
  PrioritiesFileSchema,
  RankedFileSchema,
  RunFileSchema,
  TodosFileSchema,
} from "@triage-web/core/inbox/model";
import type { SavedRun } from "@triage-web/core/inbox/model";
import {
  findLeaks,
  redactSavedRun,
  savedRunPrivateValues,
} from "@triage-web/core/inbox/redact";
import { readSavedRun } from "@triage-web/core/inbox/saved-run";
import { Console, Data, Effect, FileSystem, Path, Schema } from "effect";

class RedactInboxError extends Data.TaggedError("RedactInboxError")<{
  readonly message: string;
}> {}

const parseArgs = (): Effect.Effect<
  readonly [string, string],
  RedactInboxError
> => {
  const [runDir, outDir] = process.argv.slice(2);

  return runDir === undefined || outDir === undefined
    ? Effect.fail(
        new RedactInboxError({
          message: "usage: redact-inbox <saved run folder> <fixture folder>",
        })
      )
    : Effect.succeed([runDir, outDir] as const);
};

const writeJson = <S extends Schema.Constraint>(
  schema: S,
  file: string,
  value: S["Type"]
) =>
  Effect.gen(function* writeOne() {
    const fileSystem = yield* FileSystem.FileSystem;
    const encoded = yield* Schema.encodeEffect(schema)(value);
    const text = `${JSON.stringify(encoded, null, 2)}\n`;

    yield* fileSystem.writeFileString(file, text);
  });

const ensureNoLeaks = (
  safe: SavedRun,
  privateValues: readonly string[]
): Effect.Effect<void, RedactInboxError> => {
  const leaks = findLeaks(JSON.stringify(safe, null, 2), privateValues);

  return leaks.length === 0
    ? Effect.void
    : Effect.fail(
        new RedactInboxError({
          message: `redaction left ${leaks.length} private values in the output`,
        })
      );
};

const program = Effect.gen(function* redactInbox() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [runDir, outDir] = yield* parseArgs();
  const { saved } = yield* readSavedRun(runDir);
  const safe = redactSavedRun(saved);

  yield* ensureNoLeaks(safe, savedRunPrivateValues(saved));
  yield* fileSystem.makeDirectory(outDir, { recursive: true });
  yield* writeJson(
    RankedFileSchema,
    path.join(outDir, "ranked.json"),
    safe.ranked
  );
  yield* writeJson(
    PrioritiesFileSchema,
    path.join(outDir, "priorities.json"),
    safe.priorities
  );
  yield* writeJson(
    TodosFileSchema,
    path.join(outDir, "todos.json"),
    safe.todos
  );
  yield* writeJson(
    LabelsFileSchema,
    path.join(outDir, "labels.json"),
    safe.labels
  );
  yield* writeJson(RunFileSchema, path.join(outDir, "run.json"), safe.run);

  yield* Console.log(
    `Wrote ${safe.ranked.items.length} items, ${safe.priorities.items.length} topics, ${safe.todos.items.length} to-dos, ${safe.labels.labels.length + safe.labels.archive.length} actions and ${safe.run.sources.length} source rows. No private value survived.`
  );
});

NodeRuntime.runMain(program.pipe(Effect.provide(NodeServices.layer)));
