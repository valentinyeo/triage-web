import { expect as assert, it } from "@effect/vitest";
import { Option } from "effect";

import { Message } from "../src/client/message.js";
import { update } from "../src/client/update.js";
import { feed, inneSlack, loaded, wise } from "./inbox-fixture.js";

const names = (result: ReturnType<typeof update>) =>
  (result.commands ?? []).map((command) => command.name);

const openReader = () =>
  update(loaded(feed), Message.ClickedIncident({ itemId: wise.id }));

it("pushes one history entry when a row opens the reader", () => {
  const opened = openReader();

  assert(opened.model.readerOpen).toBe(true);
  assert(opened.model.readerHistoryPushed).toBe(true);
  assert(names(opened)).toEqual(["PushReaderHistory"]);
  assert((opened.commands ?? []).at(0)?.args).toEqual({ itemId: wise.id });
});

it("keeps one history entry when j steps to another case", () => {
  const opened = openReader();

  const stepped = update(
    opened.model,
    Message.PressedShortcut({ shortcut: "next" })
  );

  assert(stepped.model.readerOpen).toBe(true);
  assert(stepped.model.readerHistoryPushed).toBe(true);
  assert(names(stepped)).toEqual(["RevealRow"]);
  assert(Option.getOrNull(stepped.model.selectedId)).toBe(inneSlack.id);
});

it("keeps one history entry when another row is picked while reading", () => {
  const opened = openReader();

  const picked = update(
    opened.model,
    Message.ClickedIncident({ itemId: inneSlack.id })
  );

  assert(picked.model.readerOpen).toBe(true);
  assert(picked.model.readerHistoryPushed).toBe(true);
  assert(names(picked)).toEqual([]);
  assert(Option.getOrNull(picked.model.selectedId)).toBe(inneSlack.id);
});

it("returns to the inbox when the browser pops the reader history", () => {
  const opened = openReader();

  const popped = update(opened.model, Message.PoppedHistory());

  assert(popped.model.readerOpen).toBe(false);
  assert(popped.model.readerHistoryPushed).toBe(false);
  assert(names(popped)).toEqual(["SyncUrlFilters"]);
});

it("pops the history entry when Back closes the reader", () => {
  const opened = openReader();

  const closed = update(opened.model, Message.ClickedBack());

  assert(closed.model.readerOpen).toBe(false);
  assert(closed.model.readerHistoryPushed).toBe(false);
  assert(names(closed)).toEqual(["PopReaderHistory"]);
});

it("leaves history alone when Back closes a reader that pushed nothing", () => {
  const unbacked = { ...loaded(feed), readerOpen: true };

  const closed = update(unbacked, Message.ClickedBack());

  assert(closed.model.readerOpen).toBe(false);
  assert(closed.model.readerHistoryPushed).toBe(false);
  assert(names(closed)).toEqual([]);
});

it("pops the history entry when a tab click closes the reader", () => {
  const opened = openReader();

  const switched = update(
    opened.model,
    Message.ClickedTab({ tab: "deferred" })
  );

  assert(switched.model.readerOpen).toBe(false);
  assert(switched.model.readerHistoryPushed).toBe(false);
  assert(switched.model.tab).toBe("deferred");
  assert(names(switched)).toEqual(["PopReaderHistory"]);
});

it("ignores a popstate while the inbox is already showing", () => {
  const inbox = loaded(feed);

  const popped = update(inbox, Message.PoppedHistory());

  assert(popped.model.readerOpen).toBe(false);
  assert(popped.model.readerHistoryPushed).toBe(false);
  assert(names(popped)).toEqual(["SyncUrlFilters"]);
});
