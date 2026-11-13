import { Effect, FileSystem, Path, Schema } from "effect";

import {
  LabelsFileSchema,
  PrioritiesFileSchema,
  RankedFileSchema,
  RunFileSchema,
  TodosFileSchema,
  toActions,
  toInboxItems,
} from "../../src/index.js";
import type { InboxSnapshot } from "../../src/index.js";

export const fixturesDirectory = new URL("inbox", import.meta.url).pathname;

export const brokenRankedFile = new URL(
  "inbox-broken/ranked.json",
  import.meta.url
).pathname;

export class FixtureReadError extends Schema.TaggedError<
  FixtureReadError,
  { readonly brand: unique symbol }
>()("FixtureReadError", {
  file: Schema.String,
  message: Schema.String,
}) {}

const readJsonFile = <S extends Schema.Constraint>(schema: S, file: string) =>
  Effect.gen(function* readOne() {
    const fileSystem = yield* FileSystem.FileSystem;

    const text = yield* fileSystem
      .readFileString(file)
      .pipe(
        Effect.mapError(
          (error) => new FixtureReadError({ file, message: error.message })
        )
      );

    return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
      Effect.mapError(
        (error) => new FixtureReadError({ file, message: error.message })
      )
    );
  });

export const readRankedFile = (file: string) =>
  readJsonFile(RankedFileSchema, file);

export interface LoadedFixtures {
  readonly files: readonly string[];
  readonly snapshot: InboxSnapshot;
}

const FILES = [
  "labels.json",
  "priorities.json",
  "ranked.json",
  "run.json",
  "todos.json",
] as const;

export const loadFixtures = (directory: string) =>
  Effect.gen(function* loadAll() {
    const path = yield* Path.Path;

    const read = <S extends Schema.Constraint>(schema: S, name: string) =>
      readJsonFile(schema, path.join(directory, name));

    const labels = yield* read(LabelsFileSchema, "labels.json");
    const priorities = yield* read(PrioritiesFileSchema, "priorities.json");
    const ranked = yield* read(RankedFileSchema, "ranked.json");
    const run = yield* read(RunFileSchema, "run.json");
    const todos = yield* read(TodosFileSchema, "todos.json");

    return {
      files: [...FILES],
      snapshot: {
        actions: toActions(labels),
        items: toInboxItems(ranked),
        run: run.run,
        sources: run.sources,
        todos: todos.items,
        topics: priorities.items,
      },
    };
  });
