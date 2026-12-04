import { Dom, Subscription } from "foldkit";

import { Message } from "./message.js";
import type { AppMessage, InboxShortcut } from "./message.js";
import type { AppModel } from "./model.js";

const binding = (keys: string, shortcut: InboxShortcut) => ({
  keys,
  mapEvent: () => Message.PressedShortcut({ shortcut }),
});

const isControl = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest("a, button, input, select, textarea, [role='button']") !==
    null;

export const subscriptions = Subscription.make<AppModel, AppMessage>()(() => ({
  history: Subscription.persistentEntry(
    Dom.streamFromEvent({
      mapEvent: () => Message.PoppedHistory(),
      target: () => globalThis.window,
      type: "popstate",
    })
  ),
  shortcuts: Subscription.persistentEntry(
    Dom.streamFromKeyBindings<AppMessage>({
      bindings: [
        binding("j", "next"),
        binding("k", "previous"),
        binding("1", "now"),
        binding("2", "soon"),
        binding("3", "fyi"),
        binding("4", "noise"),
        binding("e", "archive"),
        binding("c", "copyId"),
        binding("h", "defer"),
        binding("o", "open"),
        binding("/", "filter"),
        binding("Shift+/", "filter"),
        binding("z", "undo"),
        binding("r", "refresh"),
        {
          keys: "Escape",
          mapEvent: () => Message.PressedShortcut({ shortcut: "escape" }),
          preventDefault: false,
          whileTyping: "Allow",
        },
        {
          keys: "Enter",
          mapEvent: (event) =>
            Message.PressedEnter({ onControl: isControl(event.target) }),
          preventDefault: false,
        },
      ],
    })
  ),
}));
