import { expect as assert, it } from "@effect/vitest";
import { Effect, Fiber, Option } from "effect";
import { TestClock } from "effect/testing";

import { ScheduleDismissToast } from "../src/client/command.js";
import { Message } from "../src/client/message.js";
import type { AppMessage } from "../src/client/message.js";
import type { AppModel } from "../src/client/model.js";
import { update } from "../src/client/update.js";
import { feed, inInbox, inneSlack, loaded, wise } from "./inbox-fixture.js";

const archive = (model: AppModel, itemId: string) =>
  update(model, Message.ClickedArchive({ itemId }));

const timerIds = (result: ReturnType<typeof update>) =>
  (result.commands ?? []).flatMap((command) =>
    command.name === ScheduleDismissToast.name ? [command.args] : []
  );

const lastItemId = (model: AppModel) =>
  Option.getOrNull(model.lastChange)?.itemId;

const archiveTwo = () =>
  archive(archive(loaded(feed), wise.id).model, inneSlack.id);

it("shows a toast and starts its timer on archive, defer and tier change", () => {
  const messages: readonly AppMessage[] = [
    Message.ClickedArchive({ itemId: wise.id }),
    Message.ClickedDefer({ itemId: wise.id }),
    Message.ClickedTier({ itemId: wise.id, tier: "soon" }),
    Message.ClickedTier({ itemId: wise.id, tier: "noise" }),
  ];

  for (const message of messages) {
    const changed = update(loaded(feed), message);

    assert(changed.model.toastVisible).toBe(true);
    assert(changed.model.toastId).toBe(1);
    assert(timerIds(changed)).toEqual([{ toastId: 1 }]);
  }
});

it("hides the toast on expiry and still undoes with z", () => {
  const archived = archive(loaded(feed), wise.id);

  const saved = update(
    archived.model,
    Message.SucceededPostMark({ itemId: wise.id })
  );

  const expired = update(saved.model, Message.ExpiredToast({ toastId: 1 }));

  assert(expired.model.toastVisible).toBe(false);
  assert(lastItemId(expired.model)).toBe(wise.id);

  const undone = update(
    expired.model,
    Message.PressedShortcut({ shortcut: "undo" })
  );

  assert(Option.isNone(undone.model.lastChange)).toBe(true);
  assert((undone.commands ?? []).map((command) => command.name)).toEqual([
    "PostMark",
  ]);
});

it("ignores the first timer once a second archive shows its own toast", () => {
  const second = archiveTwo();

  assert(timerIds(second)).toEqual([{ toastId: 2 }]);

  const stale = update(second.model, Message.ExpiredToast({ toastId: 1 }));

  assert(stale.model.toastVisible).toBe(true);
  assert(lastItemId(stale.model)).toBe(inneSlack.id);

  const current = update(stale.model, Message.ExpiredToast({ toastId: 2 }));

  assert(current.model.toastVisible).toBe(false);
});

it("clears the change and hides the toast when Undo is clicked", () => {
  const archived = archive(loaded(feed), wise.id);

  const saved = update(
    archived.model,
    Message.SucceededPostMark({ itemId: wise.id })
  );

  const undone = update(saved.model, Message.ClickedUndo());

  assert(Option.isNone(undone.model.lastChange)).toBe(true);
  assert(undone.model.toastVisible).toBe(false);
});

it("hides the toast only when its own save fails", () => {
  const second = archiveTwo();

  const firstFailed = update(
    second.model,
    Message.FailedPostMark({ before: inInbox(wise), isUndo: false })
  );

  assert(firstFailed.model.toastVisible).toBe(true);

  const secondFailed = update(
    firstFailed.model,
    Message.FailedPostMark({ before: inInbox(inneSlack), isUndo: false })
  );

  assert(secondFailed.model.toastVisible).toBe(false);
  assert(Option.isNone(secondFailed.model.lastChange)).toBe(true);
});

it("retries failed archives without a toast or a timer", () => {
  const archived = archive(loaded(feed), wise.id);

  const failing: AppModel = {
    ...archived.model,
    feed: Option.some({
      ...feed,
      failedArchives: [
        {
          account: inneSlack.account,
          deferUntil: null,
          itemId: inneSlack.id,
          kind: "archive",
          syncError: "offline",
          syncState: "failed",
          updatedAt: "2026-12-01T07:30:00.000Z",
        },
      ],
    }),
  };

  const retried = update(failing, Message.ClickedRetryArchives());

  assert((retried.commands ?? []).map((command) => command.name)).toEqual([
    "PostMark",
  ]);
  assert(retried.model.toastVisible).toBe(false);
  assert(Option.isNone(retried.model.lastChange)).toBe(true);
});

it.effect("expires the toast after 3.5 seconds", () =>
  Effect.gen(function* expiresToast() {
    const fiber = yield* Effect.forkChild(
      ScheduleDismissToast({ toastId: 7 }).effect
    );

    yield* TestClock.adjust("3499 millis");
    assert(fiber.pollUnsafe()).toBeUndefined();

    yield* TestClock.adjust("1 millis");
    assert(yield* Fiber.join(fiber)).toEqual(
      Message.ExpiredToast({ toastId: 7 })
    );
  })
);
