import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
import { renderToString } from "foldkit/experimental/server";

import { configuration } from "../src/client/configuration.js";
import { renderDocument } from "../src/server/document.js";

const publicDirectory = new URL("../public/", import.meta.url).pathname;

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

const Manifest = Schema.Struct({
  display: Schema.String,
  icons: Schema.Array(
    Schema.Struct({
      purpose: Schema.String,
      sizes: Schema.String,
      src: Schema.String,
    })
  ),
  id: Schema.String,
  name: Schema.String,
  scope: Schema.String,
  short_name: Schema.String,
  start_url: Schema.String,
});

const pngSize = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  return `${view.getUint32(16)}x${view.getUint32(20)}`;
};

const readPublicFile = (name: string) =>
  Effect.gen(function* readPublic() {
    const fileSystem = yield* FileSystem.FileSystem;

    return yield* fileSystem.readFile(`${publicDirectory}${name}`);
  });

const expectPng = (name: string, size: string) =>
  Effect.gen(function* checksPng() {
    const bytes = yield* readPublicFile(name);

    expect([...bytes.subarray(0, 8)]).toEqual(pngSignature);
    expect(pngSize(bytes)).toBe(size);
  });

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

it.effect("renders an installable document that fills the phone screen", () =>
  Effect.gen(function* rendersInstallableDocument() {
    const application = yield* renderToString(configuration, {
      isHydratable: true,
    });

    const page = renderDocument(application, {
      entryScript: "/src/client/entry.ts",
      modulePreloads: [],
      stylesheets: [],
    });

    expect(page).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">'
    );
    expect(page.match(/name="viewport"/gu)).toHaveLength(1);
    expect(page).not.toContain("user-scalable");
    expect(page).not.toContain("maximum-scale");
    expect(page).toContain(
      '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">'
    );
    expect(page).toContain(
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">'
    );
    expect(page).toContain(
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#09090b">'
    );
    expect(page).toContain(
      '<meta name="apple-mobile-web-app-capable" content="yes">'
    );
    expect(page).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'
    );
    expect(page).toContain(
      '<link rel="icon" type="image/svg+xml" href="/icon.svg">'
    );
  })
);

it.layer(NodeServices.layer)("install files", (test) => {
  test.effect("ships a standalone manifest whose icons exist", () =>
    Effect.gen(function* readsManifest() {
      const text = new TextDecoder().decode(
        yield* readPublicFile("manifest.webmanifest")
      );

      const manifest = yield* Schema.decodeEffect(
        Schema.fromJsonString(Manifest)
      )(text);

      expect(manifest.display).toBe("standalone");
      expect(manifest.id).toBe("/");
      expect(manifest.start_url).toBe("/");
      expect(manifest.scope).toBe("/");
      expect(manifest.name).toBe("Triage");
      expect(manifest.short_name).toBe("Triage");
      expect(
        manifest.icons.map(
          (icon) => `${icon.src} ${icon.sizes} ${icon.purpose}`
        )
      ).toEqual([
        "/icon-192.png 192x192 any",
        "/icon-512.png 512x512 any",
        "/icon-maskable-512.png 512x512 maskable",
      ]);

      for (const icon of manifest.icons) {
        yield* expectPng(icon.src.slice(1), icon.sizes);
      }
    })
  );

  test.effect("ships the touch icon, the svg icon and the service worker", () =>
    Effect.gen(function* readsInstallFiles() {
      yield* expectPng("apple-touch-icon.png", "180x180");

      const svg = new TextDecoder().decode(yield* readPublicFile("icon.svg"));
      const worker = new TextDecoder().decode(yield* readPublicFile("sw.js"));

      expect(svg).toContain("<svg");
      expect(worker).toContain('"/api/"');
      expect(worker).not.toContain("caches");
    })
  );
});
