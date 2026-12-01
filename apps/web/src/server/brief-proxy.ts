import { Effect } from "effect";

export interface BriefBackend {
  readonly fetch: (request: Request) => Promise<Response>;
}

const backendOrigin = "https://triage-web-api.yeoux.net";

const apiPrefix = "/api/";

const forwardedRoutes = new Map([
  ["/api/brief/current", "GET"],
  ["/api/brief/mark", "POST"],
  ["/api/inbox/feed", "GET"],
  ["/api/inbox/tier", "POST"],
  ["/api/inbox/rule/delete", "POST"],
]);

const noStore = { "cache-control": "no-store" };

const failure = (code: string, status: number) =>
  Response.json({ code }, { headers: noStore, status });

export const isApiRequest = (request: Request) =>
  new URL(request.url).pathname.startsWith(apiPrefix);

const forwardedRequest = (request: Request, target: URL, token: string) =>
  Effect.gen(function* buildForwardedRequest() {
    const headers = new Headers({ authorization: `Bearer ${token}` });

    if (request.method === "GET") {
      return new Request(target, { headers, method: "GET" });
    }

    const body = yield* Effect.promise(() => request.text());

    headers.set("content-type", "application/json");

    return new Request(target, { body, headers, method: request.method });
  });

export const forwardBriefRequest = (
  request: Request,
  backend: BriefBackend,
  token: string
) =>
  Effect.gen(function* forwardBrief() {
    const { pathname } = new URL(request.url);

    if (forwardedRoutes.get(pathname) !== request.method) {
      return failure("not_found", 404);
    }

    const forwarded = yield* forwardedRequest(
      request,
      new URL(pathname, backendOrigin),
      token
    );

    return yield* Effect.tryPromise(() => backend.fetch(forwarded)).pipe(
      Effect.map((response) => {
        const headers = new Headers(response.headers);

        headers.set("cache-control", "no-store");

        return new Response(response.body, {
          headers,
          status: response.status,
        });
      }),
      Effect.orElseSucceed(() => failure("backend_unavailable", 502))
    );
  });
