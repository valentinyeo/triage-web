import type { D1Database } from "@cloudflare/workers-types";
import { inboxD1Layer } from "@triage-web/database/inbox";

import { makeInboxHandler } from "./handler.js";

interface Environment {
  readonly INBOX: D1Database;
  readonly INGEST_TOKEN: string;
}

const handlers = new WeakMap<Environment, ReturnType<typeof makeInboxHandler>>();

export default {
  fetch(request: Request, environment: Environment): Promise<Response> {
    let web = handlers.get(environment);

    if (web === undefined) {
      web = makeInboxHandler(inboxD1Layer(environment.INBOX), environment.INGEST_TOKEN ?? "");
      handlers.set(environment, web);
    }

    return web.handler(request);
  },
};
