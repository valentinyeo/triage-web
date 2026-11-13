import type { Update } from "foldkit";

import type { AppMessage } from "./message.js";
import type { AppModel } from "./model.js";

export const update = (
  model: AppModel,
  _message: AppMessage
): Update.Return<AppModel, AppMessage> => ({ model });
