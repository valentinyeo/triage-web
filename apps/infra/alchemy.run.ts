import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { triageWebState } from "./src/state-store.js";

export default Alchemy.Stack(
  "TriageWeb",
  {
    providers: Layer.mergeAll(Cloudflare.providers()),
    state: triageWebState(),
  },
  Effect.gen(function* stack() {
    const website = yield* Cloudflare.Website.Foldkit("Website", {
      domain: "triage-web.yeoux.net",
      rootDir: "../web",
      workersDev: false,
    });

    return { websiteUrl: website.url };
  })
);
