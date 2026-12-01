import { expect, it } from "@effect/vitest";
import { Effect, pipe } from "effect";

import {
  forwardBriefRequest,
  isApiRequest,
} from "../src/server/brief-proxy.js";

const site = "https://triage-web.yeoux.net";

const token = "server-side-test-token";

const recordingBackend = () => {
  const seen: Request[] = [];

  const backend = {
    fetch: (request: Request) => {
      seen.push(request);

      return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
    },
  };

  return { backend, seen };
};

it.effect("forwards the current brief read with the server-side token", () =>
  Effect.gen(function* forwardsCurrent() {
    const { backend, seen } = recordingBackend();

    const response = yield* forwardBriefRequest(
      new Request(`${site}/api/brief/current`, {
        headers: { authorization: "Bearer from-the-browser", cookie: "a=b" },
      }),
      backend,
      token
    );

    const [forwarded] = seen;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(forwarded?.url).toBe(
      "https://triage-web-api.yeoux.net/api/brief/current"
    );
    expect(forwarded?.method).toBe("GET");
    expect(forwarded?.headers.get("authorization")).toBe(`Bearer ${token}`);
    expect(forwarded?.headers.get("cookie")).toBeNull();
  })
);

it.effect("forwards a mark with its JSON body", () =>
  Effect.gen(function* forwardsMark() {
    const { backend, seen } = recordingBackend();

    const body = JSON.stringify({ action: "done", itemId: "mail:one" });

    yield* forwardBriefRequest(
      new Request(`${site}/api/brief/mark`, { body, method: "POST" }),
      backend,
      token
    );

    const [forwarded] = seen;

    const forwardedBody = yield* Effect.promise(
      () => forwarded?.text() ?? Promise.resolve("")
    );

    expect(forwarded?.method).toBe("POST");
    expect(forwarded?.headers.get("content-type")).toBe("application/json");
    expect(forwardedBody).toBe(body);
  })
);

it.effect("forwards the ranked inbox routes with the server-side token", () =>
  Effect.gen(function* forwardsRanked() {
    const { backend, seen } = recordingBackend();

    const statuses = yield* pipe(
      [
        new Request(`${site}/api/inbox/feed`),
        new Request(`${site}/api/inbox/tier`, { body: "{}", method: "POST" }),
        new Request(`${site}/api/inbox/rule/delete`, {
          body: "{}",
          method: "POST",
        }),
      ],
      Effect.forEach((request) =>
        forwardBriefRequest(request, backend, token).pipe(
          Effect.map((response) => response.status)
        )
      )
    );

    expect(statuses).toEqual([200, 200, 200]);
    expect(seen.map((request) => [request.method, request.url])).toEqual([
      ["GET", "https://triage-web-api.yeoux.net/api/inbox/feed"],
      ["POST", "https://triage-web-api.yeoux.net/api/inbox/tier"],
      ["POST", "https://triage-web-api.yeoux.net/api/inbox/rule/delete"],
    ]);
    expect(
      seen.every(
        (request) => request.headers.get("authorization") === `Bearer ${token}`
      )
    ).toBe(true);
  })
);

it.effect("refuses every other API route without calling the backend", () =>
  Effect.gen(function* refusesOthers() {
    const { backend, seen } = recordingBackend();

    const refused = [
      new Request(`${site}/api/brief/publish`, { body: "{}", method: "POST" }),
      new Request(`${site}/api/brief/clients`, { body: "{}", method: "POST" }),
      new Request(`${site}/api/brief/mark`),
      new Request(`${site}/api/brief/current`, { body: "{}", method: "POST" }),
      new Request(`${site}/api/ingest`, { body: "{}", method: "POST" }),
      new Request(`${site}/api/inbox/feed`, { body: "{}", method: "POST" }),
      new Request(`${site}/api/inbox/tier`),
    ];

    const statuses = yield* pipe(
      refused,
      Effect.forEach((request) =>
        forwardBriefRequest(request, backend, token).pipe(
          Effect.map((response) => response.status)
        )
      )
    );

    expect(statuses).toEqual([404, 404, 404, 404, 404, 404, 404]);
    expect(seen).toEqual([]);
  })
);

it.effect("answers 502 when the API Worker cannot be reached", () =>
  Effect.gen(function* answersBadGateway() {
    const response = yield* forwardBriefRequest(
      new Request(`${site}/api/brief/current`),
      { fetch: () => Promise.reject(new Error("unreachable")) },
      token
    );

    expect(response.status).toBe(502);
  })
);

it("routes only /api paths to the proxy", () => {
  expect(isApiRequest(new Request(`${site}/api/brief/current`))).toBe(true);
  expect(isApiRequest(new Request(`${site}/`))).toBe(false);
  expect(isApiRequest(new Request(`${site}/apiary`))).toBe(false);
});
