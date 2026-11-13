import { Effect } from "effect";
import { Rendered, renderToString } from "foldkit/experimental/server";

import { configuration } from "./client/configuration.js";

export { renderDocument } from "foldkit/experimental/server";

export const prerenderPaths = ["/"];

export const renderPage = () =>
  Effect.runPromise(
    renderToString(configuration, { isHydratable: true }).pipe(
      Effect.map((application) => Rendered(application))
    )
  );
