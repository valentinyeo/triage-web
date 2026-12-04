/* oxlint-disable typescript/no-unsafe-argument, typescript/no-unsafe-call, typescript/no-unsafe-member-access -- The lint program types this file with the DOM lib, which has no service worker globals or events. */

const apiPrefix = "/api/";

/** @param {Request} request */
const passesThrough = (request) => {
  if (request.method !== "GET") {
    return false;
  }

  const url = new URL(request.url);

  return (
    url.origin === globalThis.location.origin &&
    !url.pathname.startsWith(apiPrefix)
  );
};

globalThis.addEventListener("install", (event) => {
  event.waitUntil(globalThis.skipWaiting());
});

globalThis.addEventListener("activate", (event) => {
  event.waitUntil(globalThis.clients.claim());
});

globalThis.addEventListener("fetch", (event) => {
  if (passesThrough(event.request)) {
    event.respondWith(fetch(event.request));
  }
});
