import { defineContract } from "@triage-web/capability/contract";
import { implement } from "@triage-web/capability/implement";
import { DateTime, Effect, Schema } from "effect";

import { mergeBriefView } from "./merge.js";
import {
  BriefClientSchema,
  BriefError,
  BriefItemSchema,
  BriefMarkKindSchema,
  BriefRunSchema,
  CurrentBriefViewSchema,
} from "./model.js";
import type { BriefItem, BriefMark, BriefMarkKind } from "./model.js";
import { BriefPort } from "./port.js";

const mailPrefix = "mail:";

const clientItemsHaveSlug = (items: readonly BriefItem[]) =>
  items.every((item) => item.section !== "client" || item.clientSlug !== null);

export const publishBriefContract = defineContract("publishBrief", {
  annotations: { idempotent: true, readOnly: false },
  description: "Publish one brief run and its items",
  failure: BriefError,
  http: { method: "POST", path: "/brief/publish" },
  input: Schema.Struct({
    items: Schema.Array(BriefItemSchema),
    run: BriefRunSchema,
  }),
  output: Schema.Struct({ itemCount: Schema.Int, runId: Schema.String }),
});

export const publishBrief = implement(publishBriefContract, ({ items, run }) =>
  clientItemsHaveSlug(items)
    ? BriefPort.use((port) => port.publishRun(run, items))
    : Effect.fail(new BriefError({ code: "invalid_brief_item" }))
);

export const getCurrentBriefContract = defineContract("getCurrentBrief", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read the current brief as the page renders it",
  failure: BriefError,
  http: { method: "GET", path: "/brief/current" },
  input: Schema.Struct({}),
  output: CurrentBriefViewSchema,
});

export const getCurrentBrief = implement(getCurrentBriefContract, () =>
  Effect.gen(function* readCurrentBrief() {
    const port = yield* BriefPort;
    const snapshot = yield* port.getLatest;
    const nowIso = yield* DateTime.nowAsDate.pipe(
      Effect.map((date) => date.toISOString())
    );

    return mergeBriefView({
      clients: snapshot.clients,
      items: snapshot.items,
      marks: snapshot.marks,
      nowIso,
      run: snapshot.run,
    });
  })
);

export const markBriefItemContract = defineContract("markBriefItem", {
  annotations: { idempotent: true, readOnly: false },
  description: "Mark one brief item done, deferred, or archived",
  failure: BriefError,
  http: { method: "POST", path: "/brief/mark" },
  input: Schema.Struct({
    account: Schema.optional(Schema.NullOr(Schema.String)),
    action: Schema.Literals(["done", "undo", "defer", "archive"]),
    deferUntil: Schema.optional(Schema.NullOr(Schema.String)),
    itemId: Schema.String,
  }),
  output: Schema.Struct({
    itemId: Schema.String,
    mark: Schema.NullOr(BriefMarkKindSchema),
  }),
});

interface MarkCommand {
  readonly account: string | null;
  readonly action: "done" | "undo" | "defer" | "archive";
  readonly deferUntil: string | null;
  readonly itemId: string;
}

const invalidMark = Effect.fail(new BriefError({ code: "invalid_mark" }));

const markKindOf = (action: MarkCommand["action"]): BriefMarkKind => {
  if (action === "archive") {
    return "archive";
  }

  return action === "defer" ? "defer" : "done";
};

const checkedMark = (
  command: MarkCommand,
  updatedAt: string
): Effect.Effect<BriefMark, BriefError> => {
  const kind = markKindOf(command.action);

  if (kind === "archive") {
    const account = command.account;

    return !command.itemId.startsWith(mailPrefix) ||
      account === null ||
      account.trim() === ""
      ? invalidMark
      : Effect.succeed({
          account,
          deferUntil: null,
          itemId: command.itemId,
          kind,
          syncError: null,
          syncState: "queued",
          updatedAt,
        });
  }

  if (kind === "defer") {
    const deferUntil = command.deferUntil;

    return deferUntil === null || deferUntil.trim() === ""
      ? invalidMark
      : Effect.succeed({
          account: command.account,
          deferUntil,
          itemId: command.itemId,
          kind,
          syncError: null,
          syncState: "queued",
          updatedAt,
        });
  }

  return Effect.succeed({
    account: command.account,
    deferUntil: null,
    itemId: command.itemId,
    kind,
    syncError: null,
    syncState: "synced",
    updatedAt,
  });
};

export const markBriefItem = implement(
  markBriefItemContract,
  ({ account, action, deferUntil, itemId }) =>
    Effect.gen(function* markOne() {
      const port = yield* BriefPort;

      if (action === "undo") {
        const cleared = yield* port.clearMark(itemId);

        if (!cleared) {
          return yield* invalidMark;
        }

        return { itemId, mark: null };
      }

      const updatedAt = yield* DateTime.nowAsDate.pipe(
        Effect.map((date) => date.toISOString())
      );

      const mark = yield* checkedMark(
        {
          account: account ?? null,
          action,
          deferUntil: deferUntil ?? null,
          itemId,
        },
        updatedAt
      );

      yield* port.setMark(mark);

      return { itemId, mark: mark.kind };
    })
);

export const upsertBriefClientsContract = defineContract("upsertBriefClients", {
  annotations: { idempotent: true, readOnly: false },
  description: "Create or update the configured client list",
  failure: BriefError,
  http: { method: "POST", path: "/brief/clients" },
  input: Schema.Struct({ clients: Schema.Array(BriefClientSchema) }),
  output: Schema.Struct({ count: Schema.Int }),
});

export const upsertBriefClients = implement(
  upsertBriefClientsContract,
  ({ clients }) =>
    BriefPort.use((port) => port.upsertClients(clients)).pipe(
      Effect.map((count) => ({ count }))
    )
);

export const briefCapabilities: readonly [
  typeof publishBrief,
  typeof getCurrentBrief,
  typeof markBriefItem,
  typeof upsertBriefClients,
] = [publishBrief, getCurrentBrief, markBriefItem, upsertBriefClients];
