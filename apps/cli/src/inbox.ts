import { implement } from "@triage-web/capability/implement";
import {
  InboxError,
  InboxStore,
  ingest,
  ingestContract,
  snapshot,
  snapshotContract,
  sync,
  syncContract,
} from "@triage-web/core";
import { Config, Effect, Layer, Redacted, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

const transportError = () => new InboxError({ code: "transport" });

const remoteStore = Layer.effect(
  InboxStore,
  Effect.gen(function* remoteStore() {
    const baseUrl = yield* Config.String("TRIAGE_WEB_URL").pipe(
      Config.withDefault("https://triage-web-api.yeoux.net")
    );

    const token = yield* Config.Redacted("INGEST_TOKEN");

    const url = yield* Effect.try({
      catch: transportError,
      try: () => new URL(baseUrl),
    });

    if (
      url.protocol !== "https:" ||
      url.username !== "" ||
      url.password !== ""
    ) {
      return yield* transportError();
    }

    const call = <A>(name: string, body: string, output: Schema.Decoder<A>) =>
      Effect.gen(function* callRemote() {
        const client = yield* HttpClient.HttpClient;

        const request = HttpClientRequest.post(
          new URL(`/api/${name}`, url).href
        ).pipe(
          HttpClientRequest.setHeader(
            "authorization",
            `Bearer ${Redacted.value(token)}`
          ),
          HttpClientRequest.bodyText(body, "application/json")
        );

        const response = yield* client.execute(request);

        if (response.status !== 200) {
          return yield* transportError();
        }

        return yield* Schema.decodeUnknownEffect(output)(yield* response.json);
      }).pipe(
        Effect.provideService(FetchHttpClient.RequestInit, {
          redirect: "error",
        }),
        Effect.provide(FetchHttpClient.layer),
        Effect.mapError(transportError)
      );

    return InboxStore.of({
      ingest: (data) =>
        call("ingest", JSON.stringify(data), ingestContract.output),
      snapshot: () => call("snapshot", "{}", snapshotContract.output),
      sync: (since) =>
        call("sync", JSON.stringify({ since }), syncContract.output),
    });
  }).pipe(Effect.mapError(transportError))
);

export const remoteIngest = implement(ingestContract, (data) =>
  ingest.handler(data).pipe(Effect.provide(remoteStore))
);

export const remoteSnapshot = implement(snapshotContract, (input) =>
  snapshot.handler(input).pipe(Effect.provide(remoteStore))
);

export const remoteSync = implement(syncContract, (input) =>
  sync.handler(input).pipe(Effect.provide(remoteStore))
);
