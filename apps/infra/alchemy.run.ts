import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Drizzle from "@alchemy.run/drizzle/Providers";
import { DatabaseVendor } from "@triage-web/database";
import { D1Vendor } from "@triage-web/database/d1";
import * as Alchemy from "alchemy";
import { localState } from "alchemy/State/LocalState";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export default Alchemy.Stack(
  "TriageWeb",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Drizzle.providers()),
    state: localState(),
  },
  Effect.gen(function* stack() {
    const { database } = yield* DatabaseVendor.pipe(
      Effect.provide(D1Vendor({ id: "Inbox" }))
    );

    const api = yield* Cloudflare.Worker("InboxApi", {
      domain: "triage-web-api.yeoux.net",
      env: {
        INBOX: database,
        INGEST_TOKEN: Config.Redacted("INGEST_TOKEN"),
        LIVE_ROOM: Cloudflare.DurableObject("LiveRoom"),
      },
      main: "../api/src/worker.ts",
      name: "triage-web-api",
      workersDev: false,
    });

    const website = yield* Cloudflare.Website.Foldkit("Website", {
      domain: "triage-web.yeoux.net",
      env: { BACKEND: api, INGEST_TOKEN: Config.Redacted("INGEST_TOKEN") },
      name: "triage-web",
      rootDir: "../web",
      workersDev: false,
    });

    return { apiUrl: api.url, websiteUrl: website.url };
  })
);
