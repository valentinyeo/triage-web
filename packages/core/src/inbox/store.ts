import { Context } from "effect";
import type { Effect } from "effect";

import type { InboxData, InboxError, Snapshot, Sync } from "./contracts.js";

export class InboxStore extends Context.Service<
  InboxStore,
  {
    readonly ingest: (
      data: InboxData
    ) => Effect.Effect<
      { readonly itemCount: number; readonly seq: number },
      InboxError
    >;
    readonly snapshot: () => Effect.Effect<Snapshot, InboxError>;
    readonly sync: (since: number) => Effect.Effect<Sync, InboxError>;
  }
>()("@triage-web/core/InboxStore") {}
