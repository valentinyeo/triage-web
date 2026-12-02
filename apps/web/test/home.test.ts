import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { renderDocument, renderToString } from "foldkit/experimental/server";

import { configuration } from "../src/client/configuration.js";

it.effect("server-renders the ranked inbox shell", () =>
  Effect.gen(function* rendersInboxShell() {
    const rendered = yield* renderToString(configuration, {
      isHydratable: false,
    });

    expect(rendered.title).toBe("Triage");
    expect(rendered.html).toContain("Triage");
    expect(rendered.html).toContain("Filter incidents");
    expect(rendered.html).toContain("Loading incidents");
    expect(rendered.html).not.toContain("Triage Brief");
  })
);

it.effect("renders a document that phones lay out at device width", () =>
  Effect.gen(function* rendersPhoneViewport() {
    const application = yield* renderToString(configuration, {
      isHydratable: true,
    });

    const page = renderDocument(application, {
      entryScript: "/src/client/entry.ts",
      modulePreloads: [],
      stylesheets: [],
    });

    expect(page).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">'
    );
    expect(page.match(/name="viewport"/gu)).toHaveLength(1);
  })
);
