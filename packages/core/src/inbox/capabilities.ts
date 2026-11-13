import { implement } from "@triage-web/capability/implement";
import { Effect } from "effect";

import { ingestContract, snapshotContract, syncContract } from "./contracts.js";
import { InboxStore } from "./store.js";

export const ingest = implement(ingestContract, (data) =>
  Effect.flatMap(InboxStore, (store) => store.ingest(data))
);

export const snapshot = implement(snapshotContract, () =>
  Effect.flatMap(InboxStore, (store) => store.snapshot())
);

export const sync = implement(syncContract, ({ since }) =>
  Effect.flatMap(InboxStore, (store) => store.sync(since))
);

export const inboxCapabilities = [ingest, snapshot, sync] as const;
