import { Option } from "effect";
import type { ApplicationInit } from "foldkit/runtime";

import { DetectPlatform, FetchFeed } from "./command.js";
import type { AppMessage } from "./message.js";
import { initialModel } from "./model.js";
import type { AppModel } from "./model.js";
import { readUrlFilters } from "./url-filter.js";

export const init: ApplicationInit<AppModel, AppMessage> = () => {
  const filters = readUrlFilters(globalThis.location?.search ?? "");

  return {
    commands: [FetchFeed(), DetectPlatform()],
    model: {
      ...initialModel,
      channelFilter: Option.fromNullishOr(filters.channel),
      projectFilter: Option.fromNullishOr(filters.project),
    },
  };
};
