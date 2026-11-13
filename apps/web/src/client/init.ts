import type { ApplicationInit } from "foldkit/runtime";

import type { AppMessage } from "./message.js";
import type { AppModel } from "./model.js";

export const init: ApplicationInit<AppModel, AppMessage> = () => ({
  model: { heading: "Triage" },
});
