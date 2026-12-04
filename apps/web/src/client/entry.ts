import { Effect } from "effect";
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

const registerServiceWorker = () => {
  Effect.tryPromise(() => navigator.serviceWorker.register("/sw.js")).pipe(
    Effect.ignore,
    Effect.runFork
  );
};

if ("serviceWorker" in navigator && !import.meta.env.DEV) {
  globalThis.addEventListener("load", registerServiceWorker, { once: true });
}
