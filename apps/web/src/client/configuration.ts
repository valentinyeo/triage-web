import { view } from "../features/app.js";
import { init } from "./init.js";
import { Model } from "./model.js";
import { update } from "./update.js";

export const configuration = { Model, init, update, view };
