import { inspectFile } from "@triage-web/core";

import { remoteIngest, remoteSnapshot, remoteSync } from "./inbox.js";

export { capabilities } from "@triage-web/core";

export const commandCapabilities = [
  inspectFile,
  remoteIngest,
  remoteSnapshot,
  remoteSync,
] as const;
