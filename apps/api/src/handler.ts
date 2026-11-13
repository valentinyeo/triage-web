import { toHttpApi, toRpc } from "@triage-web/capability";
import { inboxCapabilities } from "@triage-web/core";
import type { InboxStore } from "@triage-web/core";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { RpcSerialization, RpcServer } from "effect/rpc";

const http = toHttpApi("Inbox", inboxCapabilities, { prefix: "/api" });
const rpc = toRpc(inboxCapabilities);

const routes = Layer.mergeAll(
  HttpApiBuilder.layer(http.api).pipe(Layer.provide(http.layer)),
  RpcServer.layerHttp({ group: rpc.group, path: "/rpc", protocol: "http" }).pipe(
    Layer.provide(rpc.layer),
    Layer.provide(RpcSerialization.layerJson)
  )
);

const digest = (value: string) =>
  crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));

const matchesToken = (authorization: string | null, token: string) =>
  Effect.gen(function* matchesToken() {
    if (token.length === 0 || !authorization?.startsWith("Bearer ")) {
      return false;
    }

    const expected = new Uint8Array(yield* Effect.promise(() => digest(token)));
    const actual = new Uint8Array(yield* Effect.promise(() => digest(authorization.slice(7))));
    let difference = 0;

    for (const [index, byte] of expected.entries()) {
      difference |= byte ^ (actual[index] ?? 0);
    }

    return difference === 0;
  });

export const makeInboxHandler = (store: Layer.Layer<InboxStore>, token: string) => {
  const web = HttpRouter.toWebHandler(routes.pipe(Layer.provide(store)), {
    disableLogger: true,
  });

  return {
    dispose: web.dispose,
    handler: (request: Request): Promise<Response> => Effect.runPromise(
      Effect.gen(function* handleRequest() {
        if (!(yield* matchesToken(request.headers.get("authorization"), token))) {
          return Response.json({ code: "unauthorized" }, {
            headers: { "cache-control": "no-store" },
            status: 401,
          });
        }

        const response = yield* Effect.promise(() => web.handler(request));
        response.headers.set("cache-control", "no-store");
        return response;
      })
    ),
  };
};
