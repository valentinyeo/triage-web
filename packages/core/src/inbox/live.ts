import { defineContract } from "@triage-web/capability/contract";
import { implement } from "@triage-web/capability/implement";
import { Context, Effect, Schema } from "effect";

import { InboxError, SequenceSchema } from "./contracts.js";

const IdentifierSchema = Schema.String.check(Schema.isMinLength(1));

export const ItemActionSchema = Schema.Struct({
  actionId: IdentifierSchema,
  itemId: IdentifierSchema,
  kind: Schema.Literals(["archive", "defer"]),
});

export type ItemAction = typeof ItemActionSchema.Type;

export const ItemMarkSchema = Schema.Struct({
  ...ItemActionSchema.fields,
  seq: SequenceSchema,
});

export type ItemMark = typeof ItemMarkSchema.Type;

export const LiveStateSchema = Schema.Struct({
  lastIngestAt: Schema.NullOr(Schema.Number),
  marks: Schema.Array(ItemMarkSchema),
  stale: Schema.Boolean,
});

export type LiveState = typeof LiveStateSchema.Type;

export class LiveStore extends Context.Service<
  LiveStore,
  {
    readonly action: (input: ItemAction) => Effect.Effect<ItemMark, InboxError>;
    readonly state: Effect.Effect<LiveState, InboxError>;
  }
>()("@triage-web/core/LiveStore") {}

export const actionContract = defineContract("action", {
  annotations: { idempotent: true, readOnly: false },
  description: "Mark an item, once per client-generated action id",
  failure: InboxError,
  input: ItemActionSchema,
  output: ItemMarkSchema,
});

export const liveStateContract = defineContract("liveState", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read current item marks and ingest freshness",
  failure: InboxError,
  input: Schema.Struct({}),
  output: LiveStateSchema,
});

export const liveCapabilities = [
  implement(actionContract, (input) =>
    LiveStore.pipe(Effect.flatMap((store) => store.action(input)))
  ),
  implement(liveStateContract, () =>
    LiveStore.pipe(Effect.flatMap((store) => store.state))
  ),
] as const;

const berlinTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Berlin",
  weekday: "short",
});

export const staleAfter = (now: number): number => {
  const parts = berlinTime.formatToParts(now);
  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const workday = weekday !== "Sat" && weekday !== "Sun";

  return (workday && hour >= 8 && hour < 20 ? 45 : 90) * 60_000;
};

export const isStale = (lastIngestAt: number | null, now: number): boolean =>
  lastIngestAt === null || now - lastIngestAt >= staleAfter(now);

export const nextStaleCheck = (lastIngestAt: number, now: number): number =>
  Math.min(lastIngestAt + staleAfter(now), now - (now % 3_600_000) + 3_600_000);
