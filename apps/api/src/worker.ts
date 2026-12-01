import type { D1Database } from "@cloudflare/workers-types";
import { briefD1Layer } from "@triage-web/database/brief";
import { inboxD1Layer } from "@triage-web/database/inbox";
import { inboxFeedbackD1Layer } from "@triage-web/database/ranked";
import { Effect, Layer, ManagedRuntime } from "effect";

import { InboxHandler, inboxHandlerLayer } from "./handler.js";

interface Environment {
  readonly INBOX: D1Database;
  readonly INGEST_TOKEN: string;
}

const handlers = new WeakMap<
  Environment,
  ManagedRuntime.ManagedRuntime<InboxHandler, never>
>();

export default {
  fetch(request: Request, environment: Environment): Promise<Response> {
    let web = handlers.get(environment);

    if (web === undefined) {
      web = ManagedRuntime.make(
        inboxHandlerLayer(
          Layer.mergeAll(
            inboxD1Layer(environment.INBOX),
            briefD1Layer(environment.INBOX),
            inboxFeedbackD1Layer(environment.INBOX)
          ),
          environment.INGEST_TOKEN ?? ""
        )
      );
      handlers.set(environment, web);
    }

    return web.runPromise(
      Effect.gen(function* handleRequest() {
        const handler = yield* InboxHandler;

        return yield* Effect.promise(() => handler.handler(request));
      })
    );
  },
};
