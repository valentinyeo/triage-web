import { expect, it } from "@effect/vitest";
import { BriefError, BriefPort, InboxStore } from "@triage-web/core";
import type { InboxData } from "@triage-web/core";
import { Effect, Layer, Ref } from "effect";

import { safeInbox } from "../../../packages/core/test/fixtures/inbox-data.js";
import { makeInboxHandler } from "../src/handler.js";
import { memoryFeedbackLayer } from "./memory-feedback.js";

const token = "safe-contract-test-token";

const unusedBrief = Effect.fail(
  new BriefError({ code: "brief_storage_failed" })
);

const briefLayer = Layer.succeed(BriefPort, {
  clearMark: () => unusedBrief,
  getLatest: unusedBrief,
  listQueuedArchives: unusedBrief,
  publishRun: () => unusedBrief,
  recordArchiveSync: () => unusedBrief,
  setMark: () => unusedBrief,
  upsertClients: () => unusedBrief,
});

const storeLayer = Layer.effect(
  InboxStore,
  Effect.gen(function* memoryStore() {
    const runs = yield* Ref.make<readonly InboxData[]>([]);

    return InboxStore.of({
      ingest: (data) =>
        Ref.updateAndGet(runs, (values) => [...values, data]).pipe(
          Effect.map((values) => ({
            itemCount: data.items.length,
            seq: values.length,
          }))
        ),
      snapshot: () =>
        Ref.get(runs).pipe(
          Effect.map((values) => ({
            data: values.at(-1) ?? null,
            seq: values.length,
          }))
        ),
      sync: (since) =>
        Ref.get(runs).pipe(
          Effect.map((values) => ({
            changes: values
              .slice(since)
              .map((data, index) => ({ data, seq: since + index + 1 })),
            hasMore: false,
            seq: values.length,
          }))
        ),
    });
  })
).pipe(Layer.merge(briefLayer), Layer.merge(memoryFeedbackLayer));

const openHandler = Effect.acquireRelease(
  Effect.sync(() => makeInboxHandler(storeLayer, token)),
  (web) => Effect.promise(web.dispose)
);

const request = (path: string, body: string, authorization: string) =>
  new Request(`https://example.invalid${path}`, {
    body,
    headers: { authorization, "content-type": "application/json" },
    method: "POST",
  });

it.effect("refuses missing and wrong credentials before parsing input", () =>
  Effect.scoped(
    Effect.gen(function* unauthorized() {
      const web = yield* openHandler;

      for (const path of [
        "/api/ingest",
        "/api/snapshot",
        "/api/sync",
        "/rpc",
      ]) {
        for (const authorization of ["", "Bearer wrong", "Basic wrong"]) {
          const response = yield* Effect.promise(() =>
            web.handler(request(path, "not json", authorization))
          );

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
  "projects ingest, snapshot and sync over HTTP with complete roundtrip",
  () =>
    Effect.scoped(
      Effect.gen(function* roundTrip() {
        const web = yield* openHandler;

        const invoke = (path: string, body: string) =>
          Effect.promise(() =>
            web.handler(request(path, body, `Bearer ${token}`))
          );

        const ingested = yield* invoke(
          "/api/ingest",
          JSON.stringify(safeInbox)
        );

        expect(ingested.status).toBe(200);
        expect(yield* Effect.promise(() => ingested.json())).toEqual({
          itemCount: 1,
          seq: 1,
        });

        const snapshot = yield* invoke("/api/snapshot", "{}");

        expect(yield* Effect.promise(() => snapshot.json())).toEqual({
          data: safeInbox,
          seq: 1,
        });

        const changes = yield* invoke("/api/sync", '{"since":0}');

        expect(yield* Effect.promise(() => changes.json())).toEqual({
          changes: [{ data: safeInbox, seq: 1 }],
          hasMore: false,
          seq: 1,
        });
        expect((yield* invoke("/api/sync", '{"since":-1}')).status).toBe(400);
        expect((yield* invoke("/api/ingest", '{"items":[]}')).status).toBe(400);
        expect((yield* invoke("/api/ingest", "not json")).status).toBe(400);

        const after = yield* invoke("/api/snapshot", "{}");

        expect(yield* Effect.promise(() => after.json())).toEqual({
          data: safeInbox,
          seq: 1,
        });
      })
    )
);

it.effect("exposes the same contract handlers through HTTP RPC", () =>
  Effect.scoped(
    Effect.gen(function* rpc() {
      const web = yield* openHandler;

      const response = yield* Effect.promise(() =>
        web.handler(
          request(
            "/rpc",
            `{"_tag":"Request","headers":[],"id":"1","payload":${JSON.stringify(safeInbox)},"tag":"ingest"}`,
            `Bearer ${token}`
          )
        )
      );

      expect(response.status).toBe(200);

      const result = yield* Effect.promise(() => response.text());

      expect(result).toContain('"itemCount":1');
      expect(result).toContain('"seq":1');
      expect(result).not.toContain(token);
    })
  )
);

it.effect("fails closed when the deployment token is absent", () =>
  Effect.scoped(
    Effect.gen(function* absentToken() {
      const web = makeInboxHandler(storeLayer, "");

      yield* Effect.addFinalizer(() => Effect.promise(web.dispose));

      const response = yield* Effect.promise(() =>
        web.handler(
          request("/api/ingest", JSON.stringify(safeInbox), "Bearer ")
        )
      );

      expect(response.status).toBe(401);
    })
  )
);
