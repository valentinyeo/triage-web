import { toHttpApi, toRpc } from "@triage-web/capability";
import {
  briefCapabilities,
  inboxCapabilities,
  rankedCapabilities,
} from "@triage-web/core";
import type {
  BriefPort,
  InboxFeedbackPort,
  InboxStore,
} from "@triage-web/core";
import { Context, Effect, FileSystem, Layer, Path } from "effect";
import { Etag, HttpPlatform, HttpRouter } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { RpcSerialization, RpcServer } from "effect/rpc";

const http = toHttpApi(
  "Inbox",
  [...inboxCapabilities, ...briefCapabilities, ...rankedCapabilities],
  { prefix: "/api" }
);

const rpc = toRpc([
  ...inboxCapabilities,
  ...briefCapabilities,
  ...rankedCapabilities,
]);

const routes = Layer.mergeAll(
  HttpApiBuilder.layer(http.api).pipe(Layer.provide(http.layer)),
  RpcServer.layerHttp({
    group: rpc.group,
    path: "/rpc",
    protocol: "http",
  }).pipe(Layer.provide(rpc.layer), Layer.provide(RpcSerialization.layerJson))
);

const services = Layer.mergeAll(
  Path.layer,
  Etag.layerWeak,
  HttpPlatform.layer
).pipe(Layer.provideMerge(FileSystem.layerNoop({})));

const digest = (value: string) =>
  crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));

const matchesToken = (authorization: string | null, token: string) =>
  Effect.gen(function* checkToken() {
    if (
      token.length === 0 ||
      authorization === null ||
      !authorization.startsWith("Bearer ")
    ) {
      return false;
    }

    const expected = new Uint8Array(yield* Effect.promise(() => digest(token)));

    const actual = new Uint8Array(
      yield* Effect.promise(() => digest(authorization.slice(7)))
    );

    let difference = 0;

    for (const [index, byte] of expected.entries()) {
      difference += Math.abs(byte - (actual[index] ?? 0));
    }

    return difference === 0;
  });

export class InboxHandler extends Context.Service<
  InboxHandler,
  {
    readonly handler: (request: Request) => Promise<Response>;
    readonly dispose: () => Promise<void>;
  }
>()("@triage-web/api/InboxHandler") {}

export const makeInboxHandler = (
  store: Layer.Layer<InboxStore | BriefPort | InboxFeedbackPort>,
  token: string
) => {
  const web = HttpRouter.toWebHandler(
    routes.pipe(Layer.provide(store), Layer.provide(services)),
    { disableLogger: true }
  );

  return {
    dispose: web.dispose,
    handler: (request: Request): Promise<Response> =>
      Effect.runPromise(
        Effect.gen(function* handleRequest() {
          if (
            !(yield* matchesToken(request.headers.get("authorization"), token))
          ) {
            return Response.json(
              { code: "unauthorized" },
              {
                headers: { "cache-control": "no-store" },
                status: 401,
              }
            );
          }

          const response = yield* Effect.promise(() => web.handler(request));

          response.headers.set("cache-control", "no-store");

          return response;
        })
      ),
  };
};

export const inboxHandlerLayer = (
  store: Layer.Layer<InboxStore | BriefPort | InboxFeedbackPort>,
  token: string
) =>
  Layer.effect(
    InboxHandler,
    Effect.acquireRelease(
      Effect.sync(() => makeInboxHandler(store, token)),
      (web) => Effect.promise(web.dispose)
    )
  );
