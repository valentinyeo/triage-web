import { implement } from "@triage-web/capability/implement";
import { Effect } from "effect";

import { ingestContract, snapshotContract, syncContract } from "./contracts.js";
import { InboxStore } from "./store.js";

export const ingest = implement(ingestContract, (data) =>
  Effect.gen(function* ingestInbox() {
    const store = yield* InboxStore;

    return yield* store.ingest(data);
  })
);

export const snapshot = implement(snapshotContract, () =>
  Effect.gen(function* snapshotInbox() {
    const store = yield* InboxStore;

    return yield* store.snapshot();
  })
);

export const sync = implement(syncContract, ({ since }) =>
  Effect.gen(function* syncInbox() {
    const store = yield* InboxStore;

    return yield* store.sync(since);
  })
);

export const inboxCapabilities = [ingest, snapshot, sync] as const;
