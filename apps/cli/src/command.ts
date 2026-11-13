import { toCommand } from "@triage-web/capability";
import { formatFileStats, inspectFile } from "@triage-web/core";
import { Command } from "effect/cli";

import { commandCapabilities } from "./surfaces.js";
import { VERSION } from "./version.js";

export { VERSION } from "./version.js";

const capabilityCommands = commandCapabilities.map((capability) =>
  capability === inspectFile
    ? toCommand(capability, {
        positional: ["path"],
        render: formatFileStats,
      }).pipe(Command.withAlias("stats"))
    : toCommand(capability)
);

export const rootCommand = Command.make("triage-web").pipe(
  Command.withDescription("Triage inbox capabilities on the command line"),
  Command.withSubcommands([...capabilityCommands])
);

export const runCommand = Command.runWith(rootCommand, { version: VERSION });
