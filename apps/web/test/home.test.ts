import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { renderToString } from "foldkit/experimental/server";

import { configuration } from "../src/client/configuration.js";

it.effect("server-renders the Triage Brief shell", () =>
  Effect.gen(function* rendersBriefShell() {
    const rendered = yield* renderToString(configuration, {
      isHydratable: false,
    });

    expect(rendered.title).toBe("Triage Brief");
    expect(rendered.html).toContain("Triage Brief");
    expect(rendered.html).toContain("Loading the brief");
    expect(rendered.html).not.toContain("being rebuilt on the Rat Stack");
  })
);
