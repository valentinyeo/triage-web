import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import {
  InboxDataSchema,
  LoadedRunError,
  readSavedRun,
} from "@triage-web/core";
import { Cause, Effect, Exit, FileSystem, Option, Path, Schema } from "effect";

import { formatIngestRun } from "../src/ingest-run.js";

const fixturesFolder = new URL(
  "../../../packages/core/test/fixtures",
  import.meta.url
).pathname;

const copyOfFixtures = Effect.gen(function* copyFixtures() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const sources = path.join(fixturesFolder, "inbox");

  const directory = yield* fileSystem.makeTempDirectoryScoped({
    prefix: "triage-web-run-",
  });

  yield* fileSystem.copy(sources, directory, { overwrite: true });

  return directory;
});

const messageOf = (exit: Exit.Exit<unknown, unknown>): string =>
  Exit.match(exit, {
    onFailure: (cause) =>
      Cause.findErrorOption(cause).pipe(
        Option.filter(Schema.is(LoadedRunError)),
        Option.map((error) => error.message),
        Option.getOrElse(() => "")
      ),
    onSuccess: () => "",
  });

it.layer(NodeServices.layer)("ingest-run", (test) => {
  test.effect("maps a saved run folder to the ingest payload", () =>
    Effect.gen(function* mapsSaved() {
      const path = yield* Path.Path;
      const loaded = yield* readSavedRun(path.join(fixturesFolder, "inbox"));

      const payload = yield* Schema.decodeEffect(InboxDataSchema)(
        loaded.snapshot
      );

      expect(payload.items.length).toBe(loaded.snapshot.items.length);
      expect(payload.items.length).toBeGreaterThan(100);
      expect(payload.topics.length).toBeGreaterThan(50);
      expect(payload.todos.length).toBeGreaterThan(5);
      expect(payload.actions.length).toBeGreaterThan(50);
      expect(payload.run.id).toBe("inbox");
      expect(payload.run.state).toBe("ok");
      expect(loaded.saved.ranked.items.length).toBe(payload.items.length);
    })
  );

  test.effect("reads the health of each source file", () =>
    Effect.gen(function* readsSources() {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* copyOfFixtures;

      yield* fileSystem.writeFileString(
        path.join(directory, "slack.json"),
        '{"account": "slack", "error": null}'
      );
      yield* fileSystem.writeFileString(
        path.join(directory, "collected-whatsapp.json"),
        '{"account": "whatsapp", "error": "timed out"}'
      );
      yield* fileSystem.writeFileString(
        path.join(directory, "unrelated.csv"),
        "ignored"
      );

      const loaded = yield* readSavedRun(directory);

      expect(loaded.snapshot.sources).toEqual([
        {
          account: "whatsapp",
          reason: "timed out",
          source: "whatsapp",
          state: "failed",
        },
        { account: "slack", source: "slack", state: "ok" },
      ]);
      expect(loaded.snapshot.run.state).toBe("ok");
    })
  );

  test("prints the item count and the sequence", () => {
    const text = formatIngestRun({ itemCount: 7, seq: 3 });

    expect(text).toBe("items=7 seq=3");
  });

  test.effect("refuses a folder that does not exist", () =>
    Effect.gen(function* refusesMissing() {
      const path = yield* Path.Path;

      const exit = yield* Effect.exit(
        readSavedRun(path.join(fixturesFolder, "absent"))
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(messageOf(exit)).toContain("no such folder");
    })
  );

  test.effect("refuses a folder with a malformed file", () =>
    Effect.gen(function* refusesMalformed() {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* copyOfFixtures;

      yield* fileSystem.writeFileString(
        path.join(directory, "priorities.json"),
        '{"items": "not a list"}'
      );

      const exit = yield* Effect.exit(readSavedRun(directory));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(messageOf(exit)).toContain("priorities.json");
    })
  );

  test.effect("refuses a folder missing a saved file", () =>
    Effect.gen(function* refusesIncomplete() {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* copyOfFixtures;

      yield* fileSystem.remove(path.join(directory, "todos.json"));

      const exit = yield* Effect.exit(readSavedRun(directory));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(messageOf(exit)).toContain("missing todos.json");
    })
  );
});
