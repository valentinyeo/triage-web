import { Runtime } from "foldkit";

import { configuration } from "./configuration.js";
import { Message } from "./message.js";

import "./app.css";

const application = Runtime.makeApplication({
  ...configuration,
  container: document.querySelector("#root"),
  devTools: import.meta.env.DEV ? { Message } : false,
});

Runtime.hydrate(application);
