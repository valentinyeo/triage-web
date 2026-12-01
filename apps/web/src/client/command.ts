import { CurrentBriefViewSchema } from "@triage-web/core/brief/model";
import { Clock, Effect, Option, Schema } from "effect";
import { Command, Dom } from "foldkit";

import { tomorrowMorningIso } from "./brief.js";
import { MarkAction, Message } from "./message.js";

const currentPath = "/api/brief/current";

const markPath = "/api/brief/mark";

class BriefRequestError extends Schema.TaggedError<
  BriefRequestError,
  { readonly brand: unique symbol }
>()("BriefRequestError", {
  code: Schema.Literals(["network", "status", "decode"]),
}) {}

const decodeBrief = Schema.decodeUnknownEffect(
  Schema.fromJsonString(CurrentBriefViewSchema)
);

const request = (path: string, init: RequestInit) =>
  Effect.tryPromise({
    catch: () => new BriefRequestError({ code: "network" }),
    try: () => fetch(path, init),
  }).pipe(
    Effect.filterOrFail(
      (response) => response.ok,
      () => new BriefRequestError({ code: "status" })
    )
  );

const readText = (response: Response) =>
  Effect.tryPromise({
    catch: () => new BriefRequestError({ code: "network" }),
    try: () => response.text(),
  });

export const FetchBrief = Command.define("FetchBrief", {
  execute: request(currentPath, { cache: "no-store", method: "GET" }).pipe(
    Effect.flatMap(readText),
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

      yield* request(markPath, {
        body: JSON.stringify({ account, action, deferUntil, itemId }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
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
