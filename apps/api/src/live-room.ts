import type * as Cloudflare from "@cloudflare/workers-types";
import type {
  D1Database,
  DurableObjectState,
  WebSocket,
} from "@cloudflare/workers-types";
import { InboxError, InboxStore } from "@triage-web/core";
import type { InboxData } from "@triage-web/core";
import {
  LiveStore,
  isStale,
  nextStaleCheck,
} from "@triage-web/core/inbox/live";
import type { ItemAction, LiveState } from "@triage-web/core/inbox/live";
import { briefD1Layer } from "@triage-web/database/brief";
import { inboxD1Layer } from "@triage-web/database/inbox";
import { commitAction, readMarks } from "@triage-web/database/live";
import { Clock, Effect, Layer, ManagedRuntime } from "effect";

import { InboxHandler, inboxHandlerLayer, matchesToken } from "./handler.js";
import { LiveHandler, liveHandlerLayer } from "./live-handler.js";

declare const WebSocketPair: typeof Cloudflare.WebSocketPair;

interface Freshness {
  readonly lastIngestAt: number | null;
  readonly stale: boolean;
}

export interface RoomEnvironment {
  readonly INBOX: D1Database;
  readonly INGEST_TOKEN: string;
}

const storageError = () => new InboxError({ code: "storage" });

const closeSocket = (socket: WebSocket, code: number): void => {
  socket.close(code);
};

export class LiveRoom {
  protected readonly context: DurableObjectState;
  private readonly environment: RoomEnvironment;
  private readonly runtime: ManagedRuntime.ManagedRuntime<
    InboxHandler | LiveHandler,
    never
  >;

  constructor(context: DurableObjectState, environment: RoomEnvironment) {
    this.context = context;
    this.environment = environment;

    const store = Layer.effect(
      InboxStore,
      InboxStore.pipe(
        Effect.map((inbox) => ({
          ...inbox,
          ingest: (data: InboxData) =>
            inbox
              .ingest(data)
              .pipe(
                Effect.tap((result) =>
                  this.ingested(data.run.state === "ok", result.seq)
                )
              ),
        })),
        Effect.provide(inboxD1Layer(environment.INBOX))
      )
    );

    this.runtime = ManagedRuntime.make(
      Layer.merge(
        inboxHandlerLayer(
          Layer.merge(store, briefD1Layer(environment.INBOX)),
          environment.INGEST_TOKEN ?? ""
        ),
        liveHandlerLayer(
          Layer.succeed(LiveStore, {
            action: (input) => this.action(input),
            state: this.readState(),
          })
        )
      )
    );
  }

  private freshness() {
    return Effect.tryPromise({
      catch: storageError,
      try: () => this.context.storage.get<Freshness>("freshness"),
    }).pipe(
      Effect.map(
        (value): Freshness => value ?? { lastIngestAt: null, stale: true }
      )
    );
  }

  private broadcast(event: string) {
    return Effect.forEach(this.context.getWebSockets(), (socket) =>
      Effect.try({
        catch: storageError,
        try: () => {
          socket.send(event);
        },
      }).pipe(
        Effect.catchTag("InboxError", () =>
          Effect.sync(() => {
            socket.close(1011, "send_failed");
          })
        )
      )
    );
  }

  private readState(): Effect.Effect<LiveState, InboxError> {
    return Effect.gen({ self: this }, function* read() {
      const freshness = yield* this.freshness();

      const marks = yield* readMarks(this.environment.INBOX);

      return { ...freshness, marks };
    });
  }

  private action(input: ItemAction) {
    return Effect.gen({ self: this }, function* apply() {
      const result = yield* commitAction(this.environment.INBOX, input);

      if (result.changed) {
        yield* this.broadcast(
          JSON.stringify({ mark: result.mark, type: "action" })
        );
      }

      return result.mark;
    });
  }

  private ingested(successful: boolean, seq: number) {
    return Effect.gen({ self: this }, function* notifyIngest() {
      if (successful) {
        const now = yield* Clock.currentTimeMillis;

        yield* Effect.tryPromise({
          catch: storageError,
          try: () =>
            this.context.storage.transaction((transaction) =>
              Promise.all([
                transaction.put("freshness", {
                  lastIngestAt: now,
                  stale: false,
                }),
                transaction.setAlarm(nextStaleCheck(now, now)),
              ])
            ),
        });
        yield* this.broadcast(
          JSON.stringify({ lastIngestAt: now, stale: false, type: "freshness" })
        );
      }

      yield* this.broadcast(JSON.stringify({ seq, type: "ingest" }));
    });
  }

  private checkFreshness() {
    return Effect.gen({ self: this }, function* check() {
      const current = yield* this.freshness();

      const now = yield* Clock.currentTimeMillis;

      const stale = current.stale || isStale(current.lastIngestAt, now);

      yield* Effect.tryPromise({
        catch: storageError,
        try: () => this.context.storage.put("freshness", { ...current, stale }),
      });

      if (!stale && current.lastIngestAt !== null) {
        const next = nextStaleCheck(current.lastIngestAt, now);

        yield* Effect.tryPromise({
          catch: storageError,
          try: () => this.context.storage.setAlarm(next),
        });
      }

      if (stale !== current.stale) {
        yield* this.broadcast(
          JSON.stringify({ type: "freshness", ...current, stale })
        );
      }
    });
  }

  fetch(request: Request): Promise<Response> {
    return this.context.blockConcurrencyWhile(() =>
      this.runtime.runPromise(
        Effect.gen({ self: this }, function* handle() {
          const authenticated = yield* matchesToken(
            request.headers.get("authorization"),
            this.environment.INGEST_TOKEN ?? ""
          );

          if (!authenticated) {
            return Response.json(
              { code: "unauthorized" },
              { headers: { "cache-control": "no-store" }, status: 401 }
            );
          }

          const path = new URL(request.url).pathname;

          if (path === "/live") {
            if (
              request.method !== "GET" ||
              request.headers.get("upgrade")?.toLowerCase() !== "websocket"
            ) {
              return new Response(null, { status: 426 });
            }

            yield* this.checkFreshness();

            const state = yield* this.readState();

            const pair = new WebSocketPair();

            this.context.acceptWebSocket(pair[1]);
            pair[1].send(JSON.stringify({ type: "state", ...state }));

            const upgrade = { status: 101, webSocket: pair[0] };

            return new Response(null, upgrade);
          }

          const handler = yield* path === "/api/action" ||
          path === "/api/liveState" ||
          path === "/live-rpc"
            ? LiveHandler
            : InboxHandler;

          const response = yield* Effect.promise(() =>
            handler.handler(request)
          );

          response.headers.set("cache-control", "no-store");

          return response;
        }).pipe(
          Effect.catchTag("InboxError", () =>
            Effect.succeed(Response.json({ code: "storage" }, { status: 500 }))
          )
        )
      )
    );
  }

  alarm(): Promise<void> {
    return this.context.blockConcurrencyWhile(() =>
      Effect.runPromise(this.checkFreshness())
    );
  }

  webSocketMessage = (socket: WebSocket): void => {
    this.webSocketClose(socket, 1008);
  };

  webSocketClose = closeSocket;

  webSocketError = (socket: WebSocket): void => {
    this.webSocketClose(socket, 1011);
  };
}
