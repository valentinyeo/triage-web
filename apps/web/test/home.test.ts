import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { renderToString } from "foldkit/experimental/server";

import { configuration } from "../src/client/configuration.js";

it.effect("renders the inbox shell", () =>
  Effect.gen(function* rendersInboxShell() {
    const rendered = yield* renderToString(configuration, {
      isHydratable: false,
    });

    expect(rendered.title).toBe("Triage");
    expect(rendered.html).toContain("Triage");
  })
);
