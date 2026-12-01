import { Runtime } from "foldkit";

import { configuration } from "./configuration.js";
import { Message } from "./message.js";
import { subscriptions } from "./subscriptions.js";

import "./app.css";

const application = Runtime.makeApplication({
  ...configuration,
  container: document.querySelector("#root"),
  devTools: import.meta.env.DEV ? { Message } : false,
  subscriptions,
});

Runtime.hydrate(application);
