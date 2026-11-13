import type { Document, HtmlBuilder } from "foldkit/html";

import type { AppMessage } from "../client/message.js";
import type { AppModel } from "../client/model.js";

export const view = (
  model: AppModel,
  h: HtmlBuilder<AppMessage>
): Document => ({
  body: h.main(
    [],
    [
      h.h1([], [model.heading]),
      h.p([], ["The triage inbox app is being rebuilt on the Rat Stack."]),
    ]
  ),
  title: "Triage",
});
