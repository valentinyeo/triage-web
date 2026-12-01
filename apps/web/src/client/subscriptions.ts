import { Dom, Subscription } from "foldkit";

import { Message } from "./message.js";
import type { AppMessage, BriefShortcut } from "./message.js";
import type { AppModel } from "./model.js";

const binding = (keys: string, shortcut: BriefShortcut) => ({
  keys,
  mapEvent: () => Message.PressedShortcut({ shortcut }),
});

export const subscriptions = Subscription.make<AppModel, AppMessage>()(() => ({
  shortcuts: Subscription.persistentEntry(
    Dom.streamFromKeyBindings<AppMessage>({
      bindings: [
        binding("j", "next"),
        binding("k", "previous"),
        binding("o", "open"),
        binding("e", "done"),
        binding("h", "defer"),
        binding("a", "archive"),
        binding("z", "undo"),
        binding("r", "refresh"),
      ],
    })
  ),
}));
