import * as Cloudflare from "@alchemy.run/cloudflare";
import { expect, it } from "@effect/vitest";

import { triageWebState } from "../src/state-store.js";

it("asks Alchemy for the triage-web state store Worker", () => {
  const requested: Parameters<typeof Cloudflare.state>[0][] = [];

  triageWebState((options) => {
    requested.push(options);

    return Cloudflare.state(options);
  });

  expect(requested).toEqual([
    { workerName: "alchemy-state-store-triage-web-state-store" },
  ]);
});
