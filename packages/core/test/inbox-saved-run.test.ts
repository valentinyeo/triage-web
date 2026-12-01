import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";

import { readSavedRun } from "../src/inbox/saved-run.js";

const fixtures = new URL("fixtures", import.meta.url).pathname;

it.layer(NodeServices.layer)("readSavedRun", (test) => {
  test.effect("keeps the saved files and the app model of one folder", () =>
    Effect.gen(function* readsSaved() {
      const path = yield* Path.Path;
      const loaded = yield* readSavedRun(path.join(fixtures, "inbox"));

      expect(loaded.id).toBe("inbox");
      expect(loaded.saved.ranked.items.length).toBe(
        loaded.snapshot.items.length
      );
      expect(loaded.saved.priorities.items).toEqual(loaded.snapshot.topics);
      expect(loaded.saved.todos.items).toEqual(loaded.snapshot.todos);
      expect(loaded.saved.run.run).toEqual(loaded.snapshot.run);
      expect(loaded.saved.run.sources).toEqual(loaded.snapshot.sources);
      expect(loaded.snapshot.actions.length).toBe(
        loaded.saved.labels.labels.length + loaded.saved.labels.archive.length
      );
      expect(loaded.snapshot.items.at(0)?.judgement).toEqual(
        expect.objectContaining({
          band: loaded.saved.ranked.items.at(0)?.band,
          score: loaded.saved.ranked.items.at(0)?.score,
        })
      );
    })
  );

  test.effect("reads the cost and the failure of a folder", () =>
    Effect.gen(function* readsStage() {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const directory = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "triage-web-stage-",
      });

      yield* fileSystem.copy(path.join(fixtures, "inbox"), directory, {
        overwrite: true,
      });
      yield* fileSystem.writeFileString(
        path.join(directory, "jev-cost.log"),
        "$0.25 ranked\n$0.50 judged\n"
      );
      yield* fileSystem.writeFileString(
        path.join(directory, "stage.err"),
        "stage failed\n"
      );

      const loaded = yield* readSavedRun(directory);

      expect(loaded.snapshot.run.cost_usd).toBe(0.75);
      expect(loaded.snapshot.run.state).toBe("failed");
      expect(loaded.snapshot.run.error).toBe("stage failed");
    })
  );
});
