import { renderDocument as renderFoldkitDocument } from "foldkit/experimental/server";
import type {
  DocumentAssets,
  RenderedApplication,
} from "foldkit/experimental/server";

const foldkitViewport =
  '<meta name="viewport" content="width=device-width, initial-scale=1.0">';

const appViewport =
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">';

const installHead = [
  '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">',
  '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">',
  '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#09090b">',
  '<meta name="color-scheme" content="light dark">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<meta name="apple-mobile-web-app-title" content="Triage">',
  '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
  '<link rel="icon" type="image/svg+xml" href="/icon.svg">',
].join("\n");

export const renderDocument = (
  application: RenderedApplication,
  assets: DocumentAssets
) =>
  renderFoldkitDocument(application, assets, { head: installHead }).replace(
    foldkitViewport,
    appViewport
  );
