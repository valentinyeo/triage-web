import { toCommand } from "@triage-web/capability";
import { formatFileStats, inspectFile } from "@triage-web/core";
import { Command } from "effect/cli";

import { formatIngestRun, ingestRun } from "./ingest-run.js";
import { commandCapabilities } from "./surfaces.js";
import { VERSION } from "./version.js";

export { VERSION } from "./version.js";

const runCommandOf = (capability: (typeof commandCapabilities)[number]) => {
  if (capability === ingestRun) {
    return toCommand(capability, {
      positional: ["folder"],
      render: formatIngestRun,
    });
  }

  if (capability === inspectFile) {
    return toCommand(capability, {
      positional: ["path"],
      render: formatFileStats,
    }).pipe(Command.withAlias("stats"));
  }

  return toCommand(capability);
};

const capabilityCommands = commandCapabilities.map(runCommandOf);

export const rootCommand = Command.make("triage-web").pipe(
  Command.withDescription("Triage inbox capabilities on the command line"),
  Command.withSubcommands([...capabilityCommands])
);

export const runCommand = Command.runWith(rootCommand, { version: VERSION });
