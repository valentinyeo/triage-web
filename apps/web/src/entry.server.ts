import { env } from "cloudflare:workers";
import { Effect } from "effect";
import {
  Rendered,
  Responded,
  renderToString,
} from "foldkit/experimental/server";

import { configuration } from "./client/configuration.js";
import { forwardBriefRequest, isApiRequest } from "./server/brief-proxy.js";

export { renderDocument } from "foldkit/experimental/server";

export const prerenderPaths = ["/"];

export const renderPage = (request: Request) =>
  Effect.runPromise(
    Effect.gen(function* renderRequest() {
      if (isApiRequest(request)) {
        const response = yield* forwardBriefRequest(
          request,
          env.BACKEND,
          env.INGEST_TOKEN
        );

        return Responded(response);
      }

      const application = yield* renderToString(configuration, {
        isHydratable: true,
      });

      return Rendered(application);
    })
  );
