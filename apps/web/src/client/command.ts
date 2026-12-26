import {
  InboxRuleSchema,
  RankedInboxSchema,
  SetIncidentTierInputSchema,
} from "@triage-web/core/ranked/model";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { Command, Dom } from "foldkit";

import {
  OpenPlatformSchema,
  detectOpenPlatform,
  isAndroidIntentUrl,
  resolveOpenUrl,
} from "./external-link.js";
import { tomorrowMorningIso } from "./inbox.js";
import { MarkAction, Message } from "./message.js";
import { Placement } from "./model.js";
import { writeUrlFilters } from "./url-filter.js";

const feedPath = "/api/inbox/feed";

const markPath = "/api/brief/mark";

const tierPath = "/api/inbox/tier";

const deleteRulePath = "/api/inbox/rule/delete";

const toastDuration = Duration.millis(3500);

export const filterInputId = "inbox-filter";

class InboxRequestError extends Schema.TaggedError<
  InboxRequestError,
  { readonly brand: unique symbol }
>()("InboxRequestError", {
  code: Schema.Literals(["transport", "status", "decode"]),
}) {}

const decodeFeed = Schema.decodeUnknownEffect(
  Schema.fromJsonString(RankedInboxSchema)
);

const send = (request: HttpClientRequest.HttpClientRequest) =>
  Effect.gen(function* sendInboxRequest() {
    const client = yield* HttpClient.HttpClient;

    const response = yield* client.execute(request);

    if (response.status !== 200) {
      return yield* new InboxRequestError({ code: "status" });
    }

    return yield* response.text;
  }).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { cache: "no-store" }),
    Effect.provide(FetchHttpClient.layer)
  );

export const FetchFeed = Command.define("FetchFeed", {
  execute: Effect.gen(function* fetchFeed() {
    const text = yield* send(HttpClientRequest.get(feedPath));

    const feed = yield* decodeFeed(text).pipe(
      Effect.mapError(() => new InboxRequestError({ code: "decode" }))
    );

    return { feed, nowMillis: yield* Clock.currentTimeMillis };
  }).pipe(
    Effect.match({
      onFailure: () => Message.FailedFetchFeed(),
      onSuccess: ({ feed, nowMillis }) =>
        Message.SucceededFetchFeed({ feed, nowMillis }),
    })
  ),
  interrupt: true,
  messages: [Message.SucceededFetchFeed, Message.FailedFetchFeed],
});

export const PostMark = Command.define("PostMark", {
  args: {
    account: Schema.String,
    action: MarkAction,
    before: Placement,
    itemId: Schema.String,
  },
  execute: ({ account, action, before, itemId }) =>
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
        onFailure: () =>
          Message.FailedPostMark({ before, isUndo: action === "undo" }),
        onSuccess: () => Message.SucceededPostMark({ itemId }),
      })
    ),
  messages: [Message.SucceededPostMark, Message.FailedPostMark],
});

export const PostTier = Command.define("PostTier", {
  args: { before: Placement, input: SetIncidentTierInputSchema },
  execute: ({ before, input }) => {
    const isRule =
      input.ruleScope === "sender" || input.ruleScope === "channel";

    return HttpClientRequest.post(tierPath).pipe(
      HttpClientRequest.bodyJson(input),
      Effect.flatMap(send),
      Effect.match({
        onFailure: () =>
          Message.FailedPostTier({
            before,
            isRule,
            isUndo: input.tier === "undo",
          }),
        onSuccess: () =>
          Message.SucceededPostTier({ isRule, itemId: input.itemId }),
      })
    );
  },
  messages: [Message.SucceededPostTier, Message.FailedPostTier],
});

export const PostDeleteRule = Command.define("PostDeleteRule", {
  args: { rule: InboxRuleSchema },
  execute: ({ rule }) =>
    HttpClientRequest.post(deleteRulePath).pipe(
      HttpClientRequest.bodyJson({ ruleId: rule.id }),
      Effect.flatMap(send),
      Effect.match({
        onFailure: () => Message.FailedDeleteRule({ rule }),
        onSuccess: () => Message.SucceededDeleteRule({ ruleId: rule.id }),
      })
    ),
  messages: [Message.SucceededDeleteRule, Message.FailedDeleteRule],
});

const completed = Effect.match({
  onFailure: () => Message.CompletedDomTask(),
  onSuccess: () => Message.CompletedDomTask(),
});

export const FocusFilter = Command.define("FocusFilter", {
  execute: Dom.focus(`#${filterInputId}`).pipe(completed),
  messages: [Message.CompletedDomTask],
});

export const BlurFilter = Command.define("BlurFilter", {
  execute: Effect.sync(() => {
    const active = document.activeElement;

    if (active instanceof HTMLElement && active.id === filterInputId) {
      active.blur();
    }

    return Message.CompletedDomTask();
  }),
  messages: [Message.CompletedDomTask],
});

export const RevealRow = Command.define("RevealRow", {
  args: { domId: Schema.String },
  execute: ({ domId }) =>
    Dom.scrollIntoViewIfNotVisible(`#${domId}`, { block: "nearest" }).pipe(
      completed
    ),
  messages: [Message.CompletedDomTask],
});

export const ScheduleDismissToast = Command.define("ScheduleDismissToast", {
  args: { toastId: Schema.Number },
  execute: ({ toastId }) =>
    Effect.sleep(toastDuration).pipe(
      Effect.as(Message.ExpiredToast({ toastId }))
    ),
  messages: [Message.ExpiredToast],
});

export const CopyIncidentNumber = Command.define("CopyIncidentNumber", {
  args: { incidentNumber: Schema.String, itemId: Schema.String },
  execute: ({ incidentNumber, itemId }) =>
    Effect.tryPromise({
      catch: () => new InboxRequestError({ code: "transport" }),
      try: () => navigator.clipboard.writeText(incidentNumber),
    }).pipe(
      Effect.match({
        onFailure: () => Message.FailedCopyIncidentNumber(),
        onSuccess: () => Message.SucceededCopyIncidentNumber({ itemId }),
      })
    ),
  messages: [
    Message.SucceededCopyIncidentNumber,
    Message.FailedCopyIncidentNumber,
  ],
});

export const DetectPlatform = Command.define("DetectPlatform", {
  execute: Effect.sync(() =>
    Message.DetectedPlatform({ platform: detectOpenPlatform() })
  ),
  messages: [Message.DetectedPlatform],
});

export const OpenIncident = Command.define("OpenIncident", {
  args: { platform: OpenPlatformSchema, url: Schema.String },
  execute: ({ platform, url }) =>
    Effect.sync(() => {
      const resolved = resolveOpenUrl(url, platform);

      if (isAndroidIntentUrl(resolved)) {
        globalThis.location.assign(resolved);
      } else {
        window.open(resolved, "_blank", "noopener,noreferrer");
      }

      return Message.CompletedDomTask();
    }),
  messages: [Message.CompletedDomTask],
});

const ReaderHistoryEntry = Schema.Struct({
  state: Schema.Struct({ triageView: Schema.Literal("reader") }),
});

const decodeReaderHistoryEntry = Schema.decodeUnknownOption(ReaderHistoryEntry);

const isReaderHistoryEntry = (history: History) =>
  Option.isSome(decodeReaderHistoryEntry(history));

export const PushReaderHistory = Command.define("PushReaderHistory", {
  args: { itemId: Schema.String },
  execute: ({ itemId }) =>
    Effect.sync(() =>
      Option.match(Option.fromNullishOr(globalThis.history), {
        onNone: () => Message.CompletedDomTask(),
        onSome: (history) => {
          history.pushState({ itemId, triageView: "reader" }, "");

          return Message.CompletedDomTask();
        },
      })
    ),
  messages: [Message.CompletedDomTask],
});

export const SyncUrlFilters = Command.define("SyncUrlFilters", {
  args: {
    channel: Schema.NullOr(Schema.String),
    project: Schema.NullOr(Schema.String),
  },
  execute: ({ channel, project }) =>
    Effect.sync(() =>
      Option.match(Option.fromNullishOr(globalThis.history), {
        onNone: () => Message.CompletedDomTask(),
        onSome: (history) => {
          const { href } = globalThis.location;
          const nextHref = writeUrlFilters(href, project, channel);

          if (nextHref !== href) {
            history.replaceState(history.state, "", nextHref);
          }

          return Message.CompletedDomTask();
        },
      })
    ),
  messages: [Message.CompletedDomTask],
});

export const PopReaderHistory = Command.define("PopReaderHistory", {
  execute: Effect.sync(() =>
    Option.match(Option.fromNullishOr(globalThis.history), {
      onNone: () => Message.CompletedDomTask(),
      onSome: (history) => {
        if (isReaderHistoryEntry(history)) {
          history.back();
        }

        return Message.CompletedDomTask();
      },
    })
  ),
  messages: [Message.CompletedDomTask],
});
