import { expect, it } from "@effect/vitest";
import {
  BriefPort,
  CurrentBriefViewSchema,
  InboxError,
  InboxStore,
} from "@triage-web/core";
import type {
  BriefClient,
  BriefItem,
  BriefMark,
  BriefRun,
  BriefSnapshot,
} from "@triage-web/core";
import { Effect, Layer, Ref, Schema } from "effect";

import { makeInboxHandler } from "../src/handler.js";
import { memoryFeedbackLayer } from "./memory-feedback.js";

const token = "safe-brief-test-token";

const run: BriefRun = {
  clearedCount: 2,
  clearedSummary: "Two newsletters cleared",
  id: "run-1",
  publishedAt: "2026-12-01T07:00:00.000Z",
  slot: "morning",
  sources: [
    { account: "work", count: 3, reason: null, source: "mail", status: "ok" },
  ],
  windowEnd: "2026-12-01T07:00:00.000Z",
  windowStart: "2026-11-30T19:00:00.000Z",
};

const item: BriefItem = {
  account: "work",
  badge: "Reply",
  clientSlug: null,
  detail: "Confirm the schedule",
  headline: "Reply to the client",
  id: "mail:item-1",
  occurredAt: "2026-11-30T21:00:00.000Z",
  position: 0,
  section: "act_now",
  source: "mail",
  url: "https://example.invalid/item-1",
};

const client: BriefClient = {
  checkedSummary: "All clear",
  name: "Acme",
  position: 0,
  slug: "acme",
};

const clientItem: BriefItem = {
  ...item,
  clientSlug: client.slug,
  id: "mail:client-1",
  position: 1,
  section: "client",
};

const unusedInbox = Effect.fail(new InboxError({ code: "storage" }));

const inboxLayer = Layer.succeed(InboxStore, {
  ingest: () => unusedInbox,
  snapshot: () => unusedInbox,
  sync: () => unusedInbox,
});

const briefLayer = Layer.effect(
  BriefPort,
  Effect.gen(function* memoryBrief() {
    const state = yield* Ref.make<BriefSnapshot>({
      clients: [],
      items: [],
      marks: [],
      run: null,
    });

    return BriefPort.of({
      clearMark: (itemId) =>
        Ref.update(state, (snapshot) => ({
          ...snapshot,
          marks: snapshot.marks.filter((mark) => mark.itemId !== itemId),
        })).pipe(Effect.as(true)),
      getLatest: Ref.get(state),
      publishRun: (published, items) =>
        Ref.update(state, (snapshot) => ({
          ...snapshot,
          items,
          run: published,
        })).pipe(Effect.as({ itemCount: items.length, runId: published.id })),
      setMark: (mark) =>
        Ref.update(state, (snapshot) => ({
          ...snapshot,
          marks: [
            ...snapshot.marks.filter((value) => value.itemId !== mark.itemId),
            mark,
          ],
        })),
      upsertClients: (clients) =>
        Ref.update(state, (snapshot) => ({
          ...snapshot,
          clients: [
            ...snapshot.clients.filter(
              (value) => !clients.some((entry) => entry.slug === value.slug)
            ),
            ...clients,
          ],
        })).pipe(Effect.as(clients.length)),
    });
  })
);

const openHandler = Effect.acquireRelease(
  Effect.sync(() =>
    makeInboxHandler(
      Layer.mergeAll(inboxLayer, briefLayer, memoryFeedbackLayer),
      token
    )
  ),
  (web) => Effect.promise(web.dispose)
);

const request = (
  path: string,
  body?: string,
  authorization = `Bearer ${token}`
) => {
  const url = `https://example.invalid/api/brief/${path}`;

  const headers = { authorization, "content-type": "application/json" };

  return body === undefined
    ? new Request(url, { headers })
    : new Request(url, { body, headers, method: "POST" });
};

const readJson = (response: Response) => {
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");

  return Effect.promise(() => response.json());
};

it.effect(
  "refuses unauthenticated brief reads and publishes before parsing",
  () =>
    Effect.scoped(
      Effect.gen(function* unauthorized() {
        const web = yield* openHandler;

        for (const authorization of ["", "Bearer wrong", "Basic wrong"]) {
          for (const input of [
            request("current", undefined, authorization),
            request("publish", "not json", authorization),
          ]) {
            const response = yield* Effect.promise(() => web.handler(input));

            expect(response.status).toBe(401);
            expect(response.headers.get("cache-control")).toBe("no-store");
            expect(yield* Effect.promise(() => response.json())).toEqual({
              code: "unauthorized",
            });
          }
        }
      })
    )
);

it.effect(
  "round-trips clients, publishes, marks and preserves marks on republish",
  () =>
    Effect.scoped(
      Effect.gen(function* roundTrip() {
        const web = yield* openHandler;

        const invoke = (path: string, body?: string) =>
          Effect.promise(() => web.handler(request(path, body))).pipe(
            Effect.flatMap(readJson)
          );

        const current = () =>
          invoke("current").pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(CurrentBriefViewSchema))
          );

        expect(yield* current()).toEqual({
          actNow: [],
          actNowOverflow: 0,
          activeMarks: [],
          clients: [],
          failedArchives: [],
          hasFailedSource: false,
          needsReply: [],
          run: null,
          schedule: [],
        });
        expect(
          yield* invoke("clients", JSON.stringify({ clients: [] }))
        ).toEqual({
          count: 0,
        });
        expect(
          yield* invoke("clients", JSON.stringify({ clients: [client] }))
        ).toEqual({
          count: 1,
        });

        const updatedClient = { ...client, checkedSummary: "One reply needed" };

        expect(
          yield* invoke("clients", JSON.stringify({ clients: [updatedClient] }))
        ).toEqual({ count: 1 });

        const payload = { items: [item, clientItem], run };

        expect(yield* invoke("publish", JSON.stringify(payload))).toEqual({
          itemCount: 2,
          runId: run.id,
        });
        expect(yield* current()).toEqual({
          actNow: [item],
          actNowOverflow: 0,
          activeMarks: [],
          clients: [{ client: updatedClient, items: [clientItem] }],
          failedArchives: [],
          hasFailedSource: false,
          needsReply: [],
          run,
          schedule: [],
        });

        const mark = (
          action: "done" | "undo" | "defer" | "archive",
          extra: Partial<Pick<BriefMark, "account" | "deferUntil">> = {}
        ) =>
          invoke("mark", JSON.stringify({ action, itemId: item.id, ...extra }));

        expect(yield* mark("done")).toEqual({ itemId: item.id, mark: "done" });

        const done = yield* current();

        expect(done.actNow).toEqual([]);
        expect(done.activeMarks).toEqual([
          expect.objectContaining({
            account: null,
            deferUntil: null,
            itemId: item.id,
            kind: "done",
            syncError: null,
            syncState: "synced",
          }),
        ]);
        expect(done.activeMarks[0]?.updatedAt).toEqual(expect.any(String));
        expect(yield* invoke("publish", JSON.stringify(payload))).toEqual({
          itemCount: 2,
          runId: run.id,
        });
        expect(yield* current()).toEqual(done);
        expect(yield* mark("undo")).toEqual({ itemId: item.id, mark: null });
        expect((yield* current()).actNow).toEqual([item]);
        expect((yield* current()).activeMarks).toEqual([]);

        const deferUntil = "9999-12-01T07:00:00.000Z";

        expect(yield* mark("defer", { deferUntil })).toEqual({
          itemId: item.id,
          mark: "defer",
        });

        const deferred = yield* current();

        expect(deferred.actNow).toEqual([]);
        expect(deferred.activeMarks).toEqual([
          expect.objectContaining({
            deferUntil,
            itemId: item.id,
            kind: "defer",
            syncState: "queued",
          }),
        ]);
        yield* invoke("publish", JSON.stringify(payload));
        expect(yield* current()).toEqual(deferred);
        expect(yield* mark("undo")).toEqual({ itemId: item.id, mark: null });
        expect((yield* current()).actNow).toEqual([item]);
        expect(yield* mark("archive", { account: item.account })).toEqual({
          itemId: item.id,
          mark: "archive",
        });

        const archived = yield* current();

        expect(archived.actNow).toEqual([]);
        expect(archived.activeMarks).toEqual([
          expect.objectContaining({
            account: item.account,
            itemId: item.id,
            kind: "archive",
            syncState: "queued",
          }),
        ]);
        yield* invoke("publish", JSON.stringify(payload));
        expect(yield* current()).toEqual(archived);

        const nextRun = {
          ...run,
          id: "run-2",
          publishedAt: "2026-12-01T12:00:00.000Z",
        };

        expect(
          yield* invoke("publish", JSON.stringify({ ...payload, run: nextRun }))
        ).toEqual({
          itemCount: 2,
          runId: nextRun.id,
        });
        expect(yield* current()).toEqual({ ...archived, run: nextRun });
        expect(yield* mark("undo")).toEqual({ itemId: item.id, mark: null });
        expect((yield* current()).actNow).toEqual([item]);
      })
    )
);
