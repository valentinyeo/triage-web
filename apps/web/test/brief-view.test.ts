import { expect as assert, it } from "@effect/vitest";
import type { BriefMark, CurrentBriefView } from "@triage-web/core/brief/model";
import { Option } from "effect";
import {
  Command,
  Subscription,
  all,
  click,
  expect,
  expectAll,
  given,
  role,
  scene,
  selector,
  text,
} from "foldkit/scene";

import { domIdOf, tomorrowMorningIso } from "../src/client/brief.js";
import { FetchBrief, FocusItem, PostMark } from "../src/client/command.js";
import { init } from "../src/client/init.js";
import { Message } from "../src/client/message.js";
import { Load, initialModel } from "../src/client/model.js";
import { update } from "../src/client/update.js";
import { view } from "../src/features/app.js";
import {
  acmeUpdate,
  brief,
  contractReply,
  invoiceReply,
  loaded,
  run,
  slackPing,
} from "./brief-fixture.js";

const app = { update, view };

const doneContract = PostMark({
  account: "work",
  action: "done",
  itemId: contractReply.id,
});

const focusOf = (itemId: string) => FocusItem({ domId: domIdOf(itemId) });

it("init starts loading the live brief", () => {
  const started = init();

  assert(Load.guards.Loading(started.model.load)).toBe(true);
  assert(started.commands?.map((command) => command.name)).toEqual([
    "FetchBrief",
  ]);
});

it("renders all four sections from a published brief", () => {
  scene(
    app,
    given(loaded(brief)),
    expect(role("heading", { level: 1, name: "Triage Brief" })).toExist(),
    expect(selector(".brief-meta")).toContainText(
      "Morning brief · Tue 1 Dec, 08:02"
    ),
    expect(role("heading", { level: 2, name: "Act now" })).toExist(),
    expect(text(contractReply.headline)).toExist(),
    expect(text(slackPing.headline)).toExist(),
    expect(text("+3 more")).toExist(),
    expect(role("heading", { name: "Waiting on your reply" })).toExist(),
    expect(text(invoiceReply.headline)).toExist(),
    expect(text("3 days")).toExist(),
    expect(role("heading", { name: "Clients" })).toExist(),
    expect(role("heading", { level: 3, name: "Acme" })).toExist(),
    expect(text(acmeUpdate.headline)).toExist(),
    expect(role("heading", { level: 3, name: "Globex" })).toExist(),
    expectAll(all.text("Nothing new.")).toHaveCount(1),
    expect(role("heading", { name: "Schedule" })).toExist(),
    expect(text("Team standup")).toExist(),
    expect(role("link", { name: "Join" })).toHaveAttr(
      "href",
      "https://meet.example.invalid/standup"
    ),
    expect(role("link", { name: contractReply.headline })).toHaveAttr(
      "rel",
      "noopener noreferrer"
    ),
    expect(text("Cleared 14 items — 9 newsletters and 5 receipts")).toExist(),
    expect(
      text("being rebuilt on the Rat Stack", { exact: false })
    ).toBeAbsent()
  );
});

it("offers Archive only on mail items that carry an account", () => {
  scene(
    app,
    given(loaded(brief)),
    expectAll(all.role("button", { name: /^Done: /u })).toHaveCount(5),
    expectAll(all.role("button", { name: /^Tomorrow: /u })).toHaveCount(5),
    expectAll(all.role("button", { name: /^Archive: /u })).toHaveCount(3),
    expect(
      role("button", { name: `Archive: ${slackPing.headline}` })
    ).toBeAbsent()
  );
});

it("keeps healthy sources behind one quiet line until asked", () => {
  scene(
    app,
    given(loaded(brief)),
    expect(
      role("button", { expanded: false, name: "All 3 sources ok" })
    ).toExist(),
    expect(text("Mail · work")).toBeAbsent(),
    click(role("button", { name: "All 3 sources ok" })),
    expect(
      role("button", { expanded: true, name: "All 3 sources ok" })
    ).toExist(),
    expect(text("Mail · work")).toExist(),
    expect(text("12 items")).toExist()
  );
});

it("opens a red source strip naming each failed source and keeps the items", () => {
  const failing: CurrentBriefView = {
    ...brief,
    hasFailedSource: true,
    run: {
      ...run,
      sources: [
        ...run.sources,
        {
          account: "personal",
          count: null,
          reason: "token expired",
          source: "whatsapp",
          status: "fail",
        },
      ],
    },
  };

  scene(
    app,
    given(loaded(failing)),
    expect(text("1 source failed. Showing the last good items.")).toExist(),
    expect(text("WhatsApp · personal")).toExist(),
    expect(text("failed: token expired")).toExist(),
    expect(role("button", { name: /sources ok$/u })).toBeAbsent(),
    expect(text(contractReply.headline)).toExist()
  );
});

it("marks an item done at once and undoes it", () => {
  scene(
    app,
    given(loaded(brief)),
    click(role("button", { name: `Done: ${contractReply.headline}` })),
    expect(text(contractReply.headline)).toBeAbsent(),
    expect(role("status")).toContainText(`Done: ${contractReply.headline}`),
    expect(role("button", { name: "Undo" })).toBeDisabled(),
    Command.expectExact(doneContract),
    Command.resolve(
      doneContract,
      Message.SucceededPostMark({ action: "done", itemId: contractReply.id })
    ),
    expect(role("button", { name: "Undo" })).toBeEnabled(),
    click(role("button", { name: "Undo" })),
    expect(text(contractReply.headline)).toExist(),
    expect(role("status")).toBeAbsent(),
    Command.expectExact(
      PostMark({ account: "work", action: "undo", itemId: contractReply.id })
    ),
    Command.resolve(
      PostMark,
      Message.SucceededPostMark({ action: "undo", itemId: contractReply.id })
    ),
    expect(text(contractReply.headline)).toExist()
  );
});

it("defers to tomorrow and archives mail optimistically", () => {
  const deferInvoice = PostMark({
    account: "work",
    action: "defer",
    itemId: invoiceReply.id,
  });

  const archiveAcme = PostMark({
    account: "work",
    action: "archive",
    itemId: acmeUpdate.id,
  });

  scene(
    app,
    given(loaded(brief)),
    click(role("button", { name: `Tomorrow: ${invoiceReply.headline}` })),
    expect(text(invoiceReply.headline)).toBeAbsent(),
    expect(text("Nobody is waiting on you.")).toExist(),
    expect(role("status")).toContainText("Moved to tomorrow 08:00"),
    Command.expectExact(deferInvoice),
    Command.resolve(
      deferInvoice,
      Message.SucceededPostMark({ action: "defer", itemId: invoiceReply.id })
    ),
    click(role("button", { name: `Archive: ${acmeUpdate.headline}` })),
    expect(text(acmeUpdate.headline)).toBeAbsent(),
    expectAll(all.text("Nothing new.")).toHaveCount(2),
    expect(role("status")).toContainText(`Archived: ${acmeUpdate.headline}`),
    Command.expectExact(archiveAcme),
    Command.resolve(
      archiveAcme,
      Message.SucceededPostMark({ action: "archive", itemId: acmeUpdate.id })
    )
  );
});

it("puts the item back and says so loudly when a mark fails", () => {
  scene(
    app,
    given(loaded(brief)),
    click(role("button", { name: `Done: ${contractReply.headline}` })),
    expect(text(contractReply.headline)).toBeAbsent(),
    Command.resolve(
      doneContract,
      Message.FailedPostMark({ action: "done", itemId: contractReply.id })
    ),
    expect(text(contractReply.headline)).toExist(),
    expect(role("alert")).toContainText(
      "Couldn't save that change. The item is back in the list."
    ),
    expect(role("status")).toBeAbsent(),
    click(role("button", { name: "Dismiss" })),
    expect(role("alert")).toBeAbsent()
  );
});

it("keeps the last good brief and offers Retry when a refresh fails", () => {
  scene(
    app,
    given(loaded(brief)),
    click(role("button", { name: "Refresh" })),
    expect(role("button", { name: "Refreshing" })).toExist(),
    Command.expectExact(FetchBrief()),
    Command.resolve(FetchBrief, Message.FailedFetchBrief()),
    expect(role("alert")).toContainText("Couldn't load the brief."),
    expect(text(contractReply.headline)).toExist(),
    click(role("button", { name: "Retry" })),
    Command.resolve(FetchBrief, Message.SucceededFetchBrief({ brief })),
    expect(role("alert")).toBeAbsent()
  );
});

it("moves focus with j and k and clears the focused item with e", () => {
  scene(
    app,
    given(loaded(brief)),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(focusOf(contractReply.id), Message.CompletedFocusItem()),
    expect(selector(".is-focused")).toContainText(contractReply.headline),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(focusOf(slackPing.id), Message.CompletedFocusItem()),
    expect(selector(".is-focused")).toContainText(slackPing.headline),
    Subscription.emit(Message.PressedShortcut({ shortcut: "previous" })),
    Command.resolve(focusOf(contractReply.id), Message.CompletedFocusItem()),
    expect(selector(".is-focused")).toContainText(contractReply.headline),
    Subscription.emit(Message.PressedShortcut({ shortcut: "done" })),
    expect(text(contractReply.headline)).toBeAbsent(),
    expect(selector(".is-focused")).toContainText(slackPing.headline),
    Command.expectExact(doneContract, focusOf(slackPing.id)),
    Command.resolve(focusOf(slackPing.id), Message.CompletedFocusItem()),
    Command.resolve(
      doneContract,
      Message.SucceededPostMark({ action: "done", itemId: contractReply.id })
    ),
    Subscription.emit(Message.PressedShortcut({ shortcut: "undo" })),
    expect(text(contractReply.headline)).toExist(),
    Command.resolve(
      PostMark,
      Message.SucceededPostMark({ action: "undo", itemId: contractReply.id })
    )
  );
});

it("retries mail archives that failed to sync", () => {
  const failedArchive: BriefMark = {
    account: "work",
    deferUntil: null,
    itemId: acmeUpdate.id,
    kind: "archive",
    syncError: "gmail_rejected",
    syncState: "failed",
    updatedAt: "2026-12-01T07:30:00.000Z",
  };

  const retry = PostMark({
    account: "work",
    action: "archive",
    itemId: acmeUpdate.id,
  });

  scene(
    app,
    given(loaded({ ...brief, failedArchives: [failedArchive] })),
    expect(role("alert")).toContainText("1 archive didn't reach the mailbox."),
    click(role("button", { name: "Retry archive" })),
    expect(role("alert")).toBeAbsent(),
    expect(text(acmeUpdate.headline)).toBeAbsent(),
    Command.expectExact(retry),
    Command.resolve(
      retry,
      Message.SucceededPostMark({ action: "archive", itemId: acmeUpdate.id })
    )
  );
});

it("shows the empty state before the first run", () => {
  scene(
    app,
    given(loaded({ ...brief, run: null })),
    expect(
      text("No brief published yet. Runs at 08:00, 12:00, and 16:00 Berlin.")
    ).toExist(),
    expect(role("button", { name: "Refresh" })).toExist(),
    expect(role("heading", { name: "Act now" })).toBeAbsent()
  );
});

it("shows a quiet loading line before the first brief arrives", () => {
  scene(
    app,
    given(initialModel),
    expect(text("Loading the brief…")).toExist(),
    expect(role("heading", { name: "Act now" })).toBeAbsent()
  );
});

it("defers to 08:00 Berlin on the next calendar day", () => {
  assert(tomorrowMorningIso(Date.parse("2026-12-01T20:00:00.000Z"))).toEqual(
    Option.some("2026-12-02T07:00:00.000Z")
  );
  assert(tomorrowMorningIso(Date.parse("2026-12-01T23:30:00.000Z"))).toEqual(
    Option.some("2026-12-03T07:00:00.000Z")
  );
  assert(tomorrowMorningIso(Date.parse("2026-07-01T09:00:00.000Z"))).toEqual(
    Option.some("2026-07-02T06:00:00.000Z")
  );
});

it("gives every item a selector-safe DOM id", () => {
  assert(domIdOf("mail:anna_contract/1")).toBe(
    "brief-item-mail_3a_anna_5f_contract_2f_1"
  );
});
