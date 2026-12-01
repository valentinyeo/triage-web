#!/usr/bin/env node

import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { FileInspector } from "@triage-web/core";
import { Console, Effect, Layer } from "effect";

import { runCommand } from "./command.js";

const program = runCommand(process.argv.slice(2)).pipe(
  // oxlint-disable-next-line promise/prefer-await-to-callbacks -- Oxlint mistakes this Effect handler for an async Promise callback.
  Effect.catchTags({
    FileStatsError: (error) =>
      Console.error(error.message).pipe(Effect.andThen(Effect.fail(error))),
    InboxError: (error) =>
      Console.error(error.message).pipe(Effect.andThen(Effect.fail(error))),
    LoadedRunError: (error) =>
      Console.error(error.message).pipe(Effect.andThen(Effect.fail(error))),
  }),
  Effect.provide(Layer.provideMerge(FileInspector.layer, NodeServices.layer))
);

NodeRuntime.runMain(program);
