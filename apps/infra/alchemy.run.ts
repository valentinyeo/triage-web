import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { localState } from "alchemy/State/LocalState";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export default Alchemy.Stack(
  "TriageWeb",
  {
    providers: Layer.mergeAll(Cloudflare.providers()),
    state: localState(),
  },
  Effect.gen(function* stack() {
    const website = yield* Cloudflare.Website.Foldkit("Website", {
      domain: "triage-web.yeoux.net",
      name: "triage-web",
      rootDir: "../web",
      workersDev: false,
    });

    return { websiteUrl: website.url };
  })
);
