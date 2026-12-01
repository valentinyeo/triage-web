import { inspectFile } from "@triage-web/core";

import { remoteIngest, remoteSnapshot, remoteSync } from "./inbox.js";
import { ingestRun } from "./ingest-run.js";

export { capabilities } from "@triage-web/core";

export const commandCapabilities = [
  ingestRun,
  inspectFile,
  remoteIngest,
  remoteSnapshot,
  remoteSync,
] as const;
