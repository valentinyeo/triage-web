import { Context } from "effect";
import type { Effect } from "effect";

import type {
  FeedbackSnapshot,
  RankedInboxError,
  TierChange,
} from "./model.js";

export interface InboxFeedbackPortService {
  readonly clearTier: (itemId: string) => Effect.Effect<void, RankedInboxError>;
  readonly deleteRule: (
    ruleId: string
  ) => Effect.Effect<boolean, RankedInboxError>;
  readonly ensureIncidentNumbers: (
    itemIds: readonly string[],
    createdAt: string
  ) => Effect.Effect<ReadonlyMap<string, number>, RankedInboxError>;
  readonly getFeedback: Effect.Effect<FeedbackSnapshot, RankedInboxError>;
  readonly recordTier: (
    change: TierChange
  ) => Effect.Effect<void, RankedInboxError>;
}

export class InboxFeedbackPort extends Context.Service<
  InboxFeedbackPort,
  InboxFeedbackPortService
>()("@triage-web/core/InboxFeedbackPort") {}
