import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { ItemMarkSchema } from "@triage-web/core/inbox/live";
import { Effect, Fiber, FileSystem, Schema } from "effect";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import type { MessageEvent, WebSocket } from "miniflare";

import { safeInbox } from "../../../packages/core/test/fixtures/inbox-data.js";

const token = "synthetic-live-test-token";

const migrationRoot = new URL(
  "../../../packages/database/migrations/d1/",
  import.meta.url
);

const openWorker = (configuredToken = token) =>
  Effect.gen(function* open() {
    const fileSystem = yield* FileSystem.FileSystem;

    const bundle = yield* Effect.promise(() =>
      build({
        bundle: true,
        entryPoints: [
          new URL("fixtures/live-worker.ts", import.meta.url).pathname,
        ],
        external: ["node:*"],
        format: "esm",
        platform: "browser",
        target: "es2022",
        write: false,
      })
    );

    const script = bundle.outputFiles[0]?.text;

    if (script === undefined) {
      throw new Error("missing_bundle");
    }

    const worker = yield* Effect.acquireRelease(
      Effect.sync(
        () =>
          new Miniflare({
            bindings: { INGEST_TOKEN: configuredToken },
            compatibilityDate: "2026-07-30",
            compatibilityFlags: ["nodejs_compat"],
            d1Databases: ["INBOX"],
            durableObjects: {
              LIVE_ROOM: { className: "TestLiveRoom", useSQLite: true },
            },
            modules: true,
            name: "live-test",
            script,
          })
      ),
      (instance) => Effect.promise(() => instance.dispose())
    );

    const database = yield* Effect.promise(() => worker.getD1Database("INBOX"));

    const directories = yield* fileSystem.readDirectory(migrationRoot.pathname);

    for (const directory of directories.toSorted()) {
      const sql = yield* Effect.promise(() =>
        readFile(new URL(`${directory}/migration.sql`, migrationRoot), "utf-8")
      );

      for (const statement of sql
        .replaceAll("--> statement-breakpoint", "")
        .split(";")) {
        if (statement.trim().length > 0) {
          yield* Effect.promise(() => database.prepare(statement).run());
        }
      }
    }

    return worker;
  }).pipe(Effect.provide(NodeServices.layer));

const invoke = (worker: Miniflare, path: string, body: string) =>
  Effect.promise(() =>
    worker.dispatchFetch(`https://example.invalid${path}`, {
      body,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      method: "POST",
    })
  );

const receive = (socket: WebSocket) =>
  Effect.callback<string, Schema.SchemaError>((resume) => {
    const listener = (event: MessageEvent) => {
      socket.removeEventListener("message", listener);
      resume(Schema.decodeUnknownEffect(Schema.String)(event.data));
    };

    socket.addEventListener("message", listener);

    return Effect.sync(() => {
      socket.removeEventListener("message", listener);
    });
  }).pipe(Effect.timeout("10 seconds"));

const connect = (worker: Miniflare) =>
  Effect.gen(function* upgrade() {
    const response = yield* Effect.promise(() =>
      worker.dispatchFetch("https://example.invalid/live", {
        headers: { authorization: `Bearer ${token}`, upgrade: "websocket" },
      })
    );

    expect(response.status).toBe(101);

    const socket = response.webSocket;

    if (socket === null || socket === undefined) {
      throw new Error("missing_socket");
    }

    const initial = receive(socket);

    const waiting = yield* Effect.forkChild(initial, {
      startImmediately: true,
    });

    socket.accept();
    expect(yield* Fiber.join(waiting)).toContain('"type":"state"');

    return socket;
  });

it.effect(
  "broadcasts a committed archive to both connected devices and deduplicates retries",
  () =>
    Effect.scoped(
      Effect.gen(function* syncDevices() {
        const worker = yield* openWorker();

        const first = yield* connect(worker);

        const second = yield* connect(worker);

        const action = {
          actionId: "synthetic-action-1",
          itemId: "synthetic-item-1",
          kind: "archive",
        };

        yield* Effect.promise(() =>
          worker.unsafeEvictDurableObject("live-test", "TestLiveRoom", {
            name: "inbox",
            webSockets: "hibernate",
          })
        );

        const firstMessage = yield* Effect.forkChild(receive(first), {
          startImmediately: true,
        });

        const secondMessage = yield* Effect.forkChild(receive(second), {
          startImmediately: true,
        });

        const response = yield* invoke(
          worker,
          "/api/action",
          JSON.stringify(action)
        );

        const result = yield* Effect.promise(() => response.json()).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(ItemMarkSchema))
        );

        expect(response.status).toBe(200);
        expect(result).toEqual({ ...action, seq: 1 });
        expect(JSON.parse(yield* Fiber.join(firstMessage))).toEqual({
          mark: result,
          type: "action",
        });
        expect(JSON.parse(yield* Fiber.join(secondMessage))).toEqual({
          mark: result,
          type: "action",
        });

        const later = {
          actionId: "synthetic-action-2",
          itemId: action.itemId,
          kind: "defer",
        };

        yield* invoke(worker, "/api/action", JSON.stringify(later));

        const replay = yield* invoke(
          worker,
          "/api/action",
          JSON.stringify({ ...action, kind: "defer" })
        );

        expect(yield* Effect.promise(() => replay.json())).toEqual(result);

        const state = yield* invoke(worker, "/api/liveState", "{}");

        expect(yield* Effect.promise(() => state.json())).toEqual({
          lastIngestAt: null,
          marks: [{ ...later, seq: 2 }],
          stale: true,
        });

        const database = yield* Effect.promise(() =>
          worker.getD1Database("INBOX")
        );

        const count = yield* Effect.promise(() =>
          database
            .prepare("SELECT COUNT(*) AS count FROM live_actions")
            .first("count")
        );

        expect(count).toBe(2);

        const reconnected = yield* connect(worker);

        reconnected.close();
        first.close();
        second.close();
      })
    )
);

it.effect(
  "fails closed on WebSocket upgrades and action requests before reading input",
  () =>
    Effect.scoped(
      Effect.gen(function* authenticate() {
        const worker = yield* openWorker();

        for (const authorization of ["", "Bearer wrong", "Basic wrong"]) {
          for (const path of [
            "/live",
            "/api/action",
            "/api/liveState",
            "/live-rpc",
          ]) {
            const response = yield* Effect.promise(() =>
              worker.dispatchFetch(`https://example.invalid${path}`, {
                headers: { authorization, upgrade: "websocket" },
              })
            );

            expect(response.status).toBe(401);
          }
        }

        const unconfigured = yield* openWorker("");

        const rejected = yield* invoke(unconfigured, "/api/action", "not json");

        expect(rejected.status).toBe(401);

        const malformed = yield* invoke(
          worker,
          "/api/action",
          '{"actionId":"","itemId":"a","kind":"archive"}'
        );

        expect(malformed.status).toBe(400);
      })
    )
);

it.effect(
  "rolls back the action record when persisting its resulting state fails",
  () =>
    Effect.scoped(
      Effect.gen(function* rollback() {
        const worker = yield* openWorker();

        const database = yield* Effect.promise(() =>
          worker.getD1Database("INBOX")
        );

        yield* Effect.promise(() =>
          database
            .prepare(
              "CREATE TRIGGER synthetic_failure BEFORE INSERT ON live_marks BEGIN SELECT RAISE(ABORT, 'synthetic_failure'); END"
            )
            .run()
        );

        const response = yield* invoke(
          worker,
          "/api/action",
          '{"actionId":"rollback","itemId":"synthetic-item","kind":"archive"}'
        );

        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(
          yield* Effect.promise(() =>
            database
              .prepare("SELECT COUNT(*) FROM live_actions")
              .first("COUNT(*)")
          )
        ).toBe(0);
      })
    )
);

it.effect(
  "clears stale only after a good ingest and pushes freshness and replacement events",
  () =>
    Effect.scoped(
      Effect.gen(function* ingest() {
        const worker = yield* openWorker();

        const socket = yield* connect(worker);

        const freshness = yield* Effect.forkChild(receive(socket), {
          startImmediately: true,
        });

        const response = yield* invoke(
          worker,
          "/api/ingest",
          JSON.stringify(safeInbox)
        );

        expect(response.status).toBe(200);
        expect(JSON.parse(yield* Fiber.join(freshness))).toMatchObject({
          stale: false,
          type: "freshness",
        });

        const state = yield* invoke(worker, "/api/liveState", "{}");

        expect(yield* Effect.promise(() => state.json())).toMatchObject({
          marks: [],
          stale: false,
        });

        const alarm = yield* invoke(worker, "/synthetic/alarm", "{}");

        const alarmState = yield* Effect.promise(() => alarm.json()).pipe(
          Effect.flatMap(
            Schema.decodeUnknownEffect(Schema.Struct({ alarm: Schema.Finite }))
          )
        );

        expect(alarmState.alarm).toBeGreaterThan(0);

        const staleMessage = yield* Effect.forkChild(receive(socket), {
          startImmediately: true,
        });

        yield* invoke(worker, "/synthetic/stale", "{}");
        expect(JSON.parse(yield* Fiber.join(staleMessage))).toMatchObject({
          stale: true,
          type: "freshness",
        });

        yield* invoke(
          worker,
          "/api/ingest",
          JSON.stringify({
            ...safeInbox,
            run: { ...safeInbox.run, state: "failed" },
          })
        );

        const failed = yield* invoke(worker, "/api/liveState", "{}");

        expect(yield* Effect.promise(() => failed.json())).toMatchObject({
          stale: true,
        });

        const cleared = yield* Effect.forkChild(receive(socket), {
          startImmediately: true,
        });

        yield* invoke(worker, "/api/ingest", JSON.stringify(safeInbox));
        expect(JSON.parse(yield* Fiber.join(cleared))).toMatchObject({
          stale: false,
          type: "freshness",
        });
        socket.close();
      })
    )
);
