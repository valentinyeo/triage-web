import type * as Cloudflare from "@cloudflare/workers-types";
import type {
  D1Database,
  DurableObjectState,
  WebSocket,
} from "@cloudflare/workers-types";
import { InboxError, InboxStore } from "@triage-web/core";
import {
  LiveStore,
  isStale,
  nextStaleCheck,
} from "@triage-web/core/inbox/live";
import type { ItemAction, LiveState } from "@triage-web/core/inbox/live";
import { briefD1Layer } from "@triage-web/database/brief";
import { inboxD1Layer } from "@triage-web/database/inbox";
import { commitAction, readMarks } from "@triage-web/database/live";
import { Clock, Effect, Layer } from "effect";

import { makeInboxHandler, matchesToken } from "./handler.js";
import { makeLiveHandler } from "./live-handler.js";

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

export class LiveRoom {
  protected readonly context: DurableObjectState;
  private readonly environment: RoomEnvironment;
  private readonly inbox: ReturnType<typeof makeInboxHandler>;
  private readonly live: ReturnType<typeof makeLiveHandler>;

  constructor(context: DurableObjectState, environment: RoomEnvironment) {
    this.context = context;
    this.environment = environment;

    const store = Layer.effect(
      InboxStore,
      InboxStore.pipe(
        Effect.map((inbox) => ({
          ...inbox,
          ingest: (data) =>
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

    this.inbox = makeInboxHandler(
      Layer.merge(store, briefD1Layer(environment.INBOX)),
      environment.INGEST_TOKEN ?? ""
    );
    this.live = makeLiveHandler(
      Layer.succeed(LiveStore, {
        action: (input) => this.action(input),
        state: this.readState(),
      })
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
        try: () => socket.send(event),
      }).pipe(
        Effect.catch(() => Effect.sync(() => socket.close(1011, "send_failed")))
      )
    );
  }

  private readState(): Effect.Effect<LiveState, InboxError> {
    return Effect.gen(this, function* read() {
      const freshness = yield* this.freshness();
      const marks = yield* readMarks(this.environment.INBOX);

      return { ...freshness, marks };
    });
  }

  private action(input: ItemAction) {
    return Effect.gen(this, function* apply() {
      const result = yield* commitAction(this.environment.INBOX, input);

      if (result.changed) {
        yield* this.broadcast(
          JSON.stringify({ type: "action", mark: result.mark })
        );
      }

      return result.mark;
    });
  }

  private ingested(successful: boolean, seq: number) {
    return Effect.gen(this, function* notifyIngest() {
      if (successful) {
        const now = yield* Clock.currentTimeMillis;

        yield* Effect.tryPromise({
          catch: storageError,
          try: () =>
            this.context.storage.transaction(async (transaction) => {
              await transaction.put("freshness", {
                lastIngestAt: now,
                stale: false,
              });
              await transaction.setAlarm(nextStaleCheck(now, now));
            }),
        });
        yield* this.broadcast(
          JSON.stringify({ type: "freshness", lastIngestAt: now, stale: false })
        );
      }

      yield* this.broadcast(JSON.stringify({ type: "ingest", seq }));
    });
  }

  private checkFreshness() {
    return Effect.gen(this, function* check() {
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
      Effect.runPromise(
        Effect.gen(this, function* handle() {
          const authenticated = yield* matchesToken(
            request.headers.get("authorization"),
            this.environment.INGEST_TOKEN ?? ""
          );

          if (!authenticated) {
            return Response.json(
              { code: "unauthorized" },
              { status: 401, headers: { "cache-control": "no-store" } }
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

          const handler =
            path === "/api/action" ||
            path === "/api/liveState" ||
            path === "/live-rpc"
              ? this.live
              : this.inbox;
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

  webSocketMessage(socket: WebSocket): void {
    socket.close(1008, "use_action_api");
  }

  webSocketClose(socket: WebSocket, code: number): void {
    socket.close(code);
  }

  webSocketError(socket: WebSocket): void {
    socket.close(1011, "socket_failed");
  }
}
