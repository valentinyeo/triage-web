import { CurrentBriefViewSchema } from "@triage-web/core/brief/model";
import { Clock, Effect, Option, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { Command, Dom } from "foldkit";

import { tomorrowMorningIso } from "./brief.js";
import { MarkAction, Message } from "./message.js";

const currentPath = "/api/brief/current";

const markPath = "/api/brief/mark";

class BriefRequestError extends Schema.TaggedError<
  BriefRequestError,
  { readonly brand: unique symbol }
>()("BriefRequestError", {
  code: Schema.Literals(["transport", "status", "decode"]),
}) {}

const decodeBrief = Schema.decodeUnknownEffect(
  Schema.fromJsonString(CurrentBriefViewSchema)
);

const send = (request: HttpClientRequest.HttpClientRequest) =>
  Effect.gen(function* sendBriefRequest() {
    const client = yield* HttpClient.HttpClient;

    const response = yield* client.execute(request);

    if (response.status !== 200) {
      return yield* new BriefRequestError({ code: "status" });
    }

    return yield* response.text;
  }).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { cache: "no-store" }),
    Effect.provide(FetchHttpClient.layer)
  );

export const FetchBrief = Command.define("FetchBrief", {
  execute: send(HttpClientRequest.get(currentPath)).pipe(
    Effect.flatMap((text) =>
      decodeBrief(text).pipe(
        Effect.mapError(() => new BriefRequestError({ code: "decode" }))
      )
    ),
    Effect.match({
      onFailure: () => Message.FailedFetchBrief(),
      onSuccess: (brief) => Message.SucceededFetchBrief({ brief }),
    })
  ),
  interrupt: true,
  messages: [Message.SucceededFetchBrief, Message.FailedFetchBrief],
});

export const PostMark = Command.define("PostMark", {
  args: { account: Schema.String, action: MarkAction, itemId: Schema.String },
  execute: ({ account, action, itemId }) =>
    Effect.gen(function* postMark() {
      const deferUntil =
        action === "defer"
          ? Option.getOrNull(tomorrowMorningIso(yield* Clock.currentTimeMillis))
          : null;

      const request = yield* HttpClientRequest.post(markPath).pipe(
        HttpClientRequest.bodyJson({ account, action, deferUntil, itemId })
      );

      yield* send(request);
    }).pipe(
      Effect.match({
        onFailure: () => Message.FailedPostMark({ action, itemId }),
        onSuccess: () => Message.SucceededPostMark({ action, itemId }),
      })
    ),
  messages: [Message.SucceededPostMark, Message.FailedPostMark],
});

export const FocusItem = Command.define("FocusItem", {
  args: { domId: Schema.String },
  execute: ({ domId }) =>
    Dom.focus(`#${domId}`).pipe(
      Effect.match({
        onFailure: () => Message.CompletedFocusItem(),
        onSuccess: () => Message.CompletedFocusItem(),
      })
    ),
  messages: [Message.CompletedFocusItem],
});

export const OpenItem = Command.define("OpenItem", {
  args: { url: Schema.String },
  execute: ({ url }) =>
    Effect.sync(() => {
      window.open(url, "_blank", "noopener,noreferrer");

      return Message.CompletedOpenItem();
    }),
  messages: [Message.CompletedOpenItem],
});
