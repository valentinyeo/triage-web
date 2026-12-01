import { Effect, FileSystem, Path, Runtime, Schema } from "effect";

import {
  LabelsFileSchema,
  PrioritiesFileSchema,
  RankedFileSchema,
  TodosFileSchema,
  toActions,
  toInboxItems,
} from "./model.js";
import type {
  InboxSnapshot,
  Run,
  SavedRun,
  Source,
  SourceHealth,
} from "./model.js";

export interface LoadedRun {
  readonly id: string;
  readonly saved: SavedRun;
  readonly snapshot: InboxSnapshot;
}

export class LoadedRunError extends Schema.TaggedError<
  LoadedRunError,
  { readonly brand: unique symbol }
>()("LoadedRunError", {
  detail: Schema.String,
  path: Schema.String,
}) {
  override readonly [Runtime.errorExitCode] = 1;

  override readonly [Runtime.errorReported] = false;

  override get message(): string {
    return `Could not read saved run ${this.path}: ${this.detail}`;
  }
}

const COST = /\$(?<cost>[0-9]+\.[0-9]+)/gu;

const COLLECTED = /^collected-(?<source>slack|whatsapp|hypertask)\.json$/u;

const MAIL_ACCOUNT =
  /^(?:notifications|valentin|vsyeternal)-[a-z0-9-]+\.json$/u;

const SOURCE_BY_FILE = new Map<string, Source>([
  ["fireflies.json", "fireflies"],
  ["hypertask.json", "hypertask"],
  ["slack.json", "slack"],
  ["whatsapp.json", "whatsapp"],
]);

const SourceHealthFileSchema = Schema.Struct({
  account: Schema.String,
  error: Schema.NullOr(Schema.String),
});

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

const broken = (path: string, detail: string) =>
  new LoadedRunError({ detail, path });

const notAFolder = (path: string, name: string) =>
  `${name} is not a saved run file`;

const decodeFile = <S extends Schema.Constraint>(
  schema: S,
  directory: string,
  name: string
) =>
  Effect.gen(function* decodeOne() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const text = yield* fileSystem
      .readFileString(path.join(directory, name))
      .pipe(Effect.mapError(() => broken(directory, `missing ${name}`)));

    return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
      Effect.mapError(() => broken(directory, notAFolder(directory, name)))
    );
  });

const readSourceHealth = (directory: string, entries: readonly string[]) =>
  Effect.gen(function* readHealth() {
    const chosen = new Map<string, SourceHealth>();

    for (const name of entries.toSorted()) {
      const source = sourceOf(name);

      if (source === undefined) {
        continue;
      }

      const decoded = yield* decodeFile(
        SourceHealthFileSchema,
        directory,
        name
      );

      const state = decoded.error === null ? "ok" : "failed";
      const key = `${source}/${decoded.account}`;
      const existing = chosen.get(key);
      const reason = decoded.error === null ? {} : { reason: decoded.error };

      if (
        existing === undefined ||
        (existing.state === "ok" && state === "failed")
      ) {
        chosen.set(key, {
          account: decoded.account,
          ...reason,
          source,
          state,
        });
      }
    }

    return [...chosen.values()];
  });

const readLog = (directory: string, name: string) =>
  Effect.gen(function* readOne() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    return yield* fileSystem
      .readFileString(path.join(directory, name))
      .pipe(Effect.orElseSucceed(() => ""));
  });

const sumCost = (log: string): number => {
  let cost = 0;

  for (const match of log.matchAll(COST)) {
    cost += Number(match.groups?.cost ?? "0");
  }

  return Number(cost.toFixed(5));
};

export const readSavedRun = (directory: string) =>
  Effect.gen(function* readRun() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const present = yield* fileSystem
      .exists(directory)
      .pipe(Effect.orElseSucceed(() => false));

    if (!present) {
      return yield* broken(directory, "no such folder");
    }

    const entries = yield* fileSystem
      .readDirectory(directory)
      .pipe(Effect.mapError(() => broken(directory, "folder is not readable")));

    const labels = yield* decodeFile(
      LabelsFileSchema,
      directory,
      "labels.json"
    );

    const priorities = yield* decodeFile(
      PrioritiesFileSchema,
      directory,
      "priorities.json"
    );

    const ranked = yield* decodeFile(
      RankedFileSchema,
      directory,
      "ranked.json"
    );

    const todos = yield* decodeFile(TodosFileSchema, directory, "todos.json");

    const sources = yield* readSourceHealth(directory, entries);
    const cost = sumCost(yield* readLog(directory, "jev-cost.log"));
    const stage = (yield* readLog(directory, "stage.err")).trim();

    const id = path.basename(directory);

    const run: Run =
      stage.length === 0
        ? { cost_usd: cost, id, state: "ok" }
        : { cost_usd: cost, error: stage, id, state: "failed" };

    return {
      id,
      saved: { labels, priorities, ranked, run: { run, sources }, todos },
      snapshot: {
        actions: toActions(labels),
        items: toInboxItems(ranked),
        run,
        sources,
        todos: todos.items,
        topics: priorities.items,
      },
    } satisfies LoadedRun;
  });
