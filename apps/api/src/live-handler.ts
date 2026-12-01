import { toHttpApi, toRpc } from "@triage-web/capability";
import { LiveStore, liveCapabilities } from "@triage-web/core/inbox/live";
import { FileSystem, Layer, Path } from "effect";
import { Etag, HttpPlatform, HttpRouter } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { RpcSerialization, RpcServer } from "effect/rpc";

const http = toHttpApi("LiveInbox", liveCapabilities, { prefix: "/api" });
const rpc = toRpc(liveCapabilities);

const routes = Layer.mergeAll(
  HttpApiBuilder.layer(http.api).pipe(Layer.provide(http.layer)),
  RpcServer.layerHttp({
    group: rpc.group,
    path: "/live-rpc",
    protocol: "http",
  }).pipe(Layer.provide(rpc.layer), Layer.provide(RpcSerialization.layerJson))
);

const services = Layer.mergeAll(
  Path.layer,
  Etag.layerWeak,
  HttpPlatform.layer
).pipe(Layer.provideMerge(FileSystem.layerNoop({})));

export const makeLiveHandler = (store: Layer.Layer<LiveStore>) =>
  HttpRouter.toWebHandler(
    routes.pipe(Layer.provide(store), Layer.provide(services)),
    { disableLogger: true }
  );
