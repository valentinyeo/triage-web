import type { ApplicationInit } from "foldkit/runtime";

import { FetchBrief } from "./command.js";
import type { AppMessage } from "./message.js";
import { initialModel } from "./model.js";
import type { AppModel } from "./model.js";

export const init: ApplicationInit<AppModel, AppMessage> = () => ({
  commands: [FetchBrief()],
  model: initialModel,
});
