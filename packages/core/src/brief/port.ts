import { Context } from "effect";
import type { Effect } from "effect";

import type {
  BriefArchiveSync,
  BriefClient,
  BriefError,
  BriefItem,
  BriefMark,
  BriefRun,
  BriefSnapshot,
} from "./model.js";

export interface BriefPortService {
  readonly clearMark: (itemId: string) => Effect.Effect<boolean, BriefError>;
  readonly getLatest: Effect.Effect<BriefSnapshot, BriefError>;
  readonly listQueuedArchives: Effect.Effect<readonly BriefMark[], BriefError>;
  readonly publishRun: (
    run: BriefRun,
    items: readonly BriefItem[]
  ) => Effect.Effect<
    { readonly itemCount: number; readonly runId: string },
    BriefError
  >;
  readonly recordArchiveSync: (
    sync: BriefArchiveSync
  ) => Effect.Effect<boolean, BriefError>;
  readonly setMark: (mark: BriefMark) => Effect.Effect<void, BriefError>;
  readonly upsertClients: (
    clients: readonly BriefClient[]
  ) => Effect.Effect<number, BriefError>;
}

export class BriefPort extends Context.Service<BriefPort, BriefPortService>()(
  "@triage-web/core/BriefPort"
) {}
