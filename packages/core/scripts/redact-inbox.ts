#!/usr/bin/env node

import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  LabelsFileSchema,
  PrioritiesFileSchema,
  RankedFileSchema,
  RunFileSchema,
  TodosFileSchema,
} from "@triage-web/core/inbox/model";
import type { Run, Source, SourceHealth } from "@triage-web/core/inbox/model";
import {
  findLeaks,
  redactSavedRun,
  savedRunPrivateValues,
} from "@triage-web/core/inbox/redact";
import type { SavedRun } from "@triage-web/core/inbox/redact";
import { Console, Data, Effect, FileSystem, Path, Schema } from "effect";

class RedactInboxError extends Data.TaggedError("RedactInboxError")<{
  readonly message: string;
}> {}

const COST = /\$(?<cost>[0-9]+\.[0-9]+)/gu;

const COLLECTED = /^collected-(?<source>slack|whatsapp|hypertask)\.json$/u;

const MAIL_ACCOUNT =
  /^(?:notifications|valentin|vsyeternal)-[a-z0-9-]+\.json$/u;

const HealthFile = Schema.Struct({
  account: Schema.String,
  error: Schema.NullOr(Schema.String),
});

const SOURCE_BY_FILE = new Map<string, Source>([
  ["fireflies.json", "fireflies"],
  ["hypertask.json", "hypertask"],
  ["slack.json", "slack"],
  ["whatsapp.json", "whatsapp"],
]);

const sourceOf = (file: string): Source | undefined => {
  const fixed = SOURCE_BY_FILE.get(file);

  if (fixed !== undefined) {
    return fixed;
  }

  const collected = COLLECTED.exec(file);

  if (
    collected?.groups?.source === "slack" ||
    collected?.groups?.source === "whatsapp" ||
    collected?.groups?.source === "hypertask"
  ) {
    return collected.groups.source;
  }

  return MAIL_ACCOUNT.test(file) ? "mail" : undefined;
};

const decodeFile = <S extends Schema.Constraint>(
  schema: S,
  file: string,
  text: string
) =>
  Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
    Effect.mapError(
      () => new RedactInboxError({ message: `Could not read ${file}` })
    )
  );

const readSaved = (runDir: string) =>
  Effect.gen(function* readSavedRun() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const read = <S extends Schema.Constraint>(schema: S, name: string) =>
      Effect.gen(function* readOne() {
        const text = yield* fileSystem.readFileString(path.join(runDir, name));

        return yield* decodeFile(schema, name, text);
      });

    const entries = yield* fileSystem.readDirectory(runDir);

    const seen = new Map<string, SourceHealth>();
    const health: SourceHealth[] = [];

    for (const entry of entries) {
      const source = sourceOf(entry);

      if (source === undefined) {
        continue;
      }

      const decoded = yield* read(HealthFile, entry);
      const state = decoded.error === null ? "ok" : "failed";
      const key = `${source}/${decoded.account}`;
      const existing = seen.get(key);
      const reason = decoded.error === null ? {} : { reason: decoded.error };

      const next: SourceHealth = {
        account: decoded.account,
        ...reason,
        source,
        state,
      };

      if (
        existing === undefined ||
        (existing.state === "ok" && state === "failed")
      ) {
        seen.set(key, next);
      }
    }

    for (const value of seen.values()) {
      health.push(value);
    }

    const stageText = yield* fileSystem.readFileString(
      path.join(runDir, "stage.err")
    );

    const costText = yield* fileSystem.readFileString(
      path.join(runDir, "jev-cost.log")
    );

    const costs = [...costText.matchAll(COST)];
    let cost = 0;

    for (const match of costs) {
      cost += Number(match.groups?.cost ?? "0");
    }

    const failure = stageText.trim();
    const stage = failure.length === 0 ? {} : { error: failure };

    const run: Run = {
      cost_usd: Number(cost.toFixed(5)),
      id: path.basename(runDir),
      ...stage,
      state: failure.length === 0 ? "ok" : "failed",
    };

    const saved: SavedRun = {
      labels: yield* read(LabelsFileSchema, "labels.json"),
      priorities: yield* read(PrioritiesFileSchema, "priorities.json"),
      ranked: yield* read(RankedFileSchema, "ranked.json"),
      run: { run, sources: health },
      todos: yield* read(TodosFileSchema, "todos.json"),
    };

    return saved;
  });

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
  const saved = yield* readSaved(runDir);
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
