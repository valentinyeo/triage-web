import { expect as assert, it } from "@effect/vitest";
import type {
  InboxCorrection,
  InboxRule,
  Incident,
} from "@triage-web/core/ranked/model";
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
  type,
} from "foldkit/scene";

import {
  BlurFilter,
  CopyIncidentNumber,
  FetchFeed,
  OpenIncident,
  PopReaderHistory,
  PostDeleteRule,
  PostMark,
  PostTier,
  PushReaderHistory,
  RevealRow,
  ScheduleDismissToast,
  SyncUrlFilters,
} from "../src/client/command.js";
import {
  domIdOf,
  pendingAgeLabel,
  pendingSeverity,
  tomorrowMorningIso,
} from "../src/client/inbox.js";
import { init } from "../src/client/init.js";
import { Message } from "../src/client/message.js";
import { Load, initialModel } from "../src/client/model.js";
import { update } from "../src/client/update.js";
import { view } from "../src/features/app.js";
import {
  acmeCase,
  betaCase,
  croCase,
  csvQuestion,
  feed,
  freeAgent,
  inInbox,
  inneSlack,
  loaded,
  mattDm,
  newsletter,
  nowMillis,
  silent,
  standup,
  stripe,
  wise,
} from "./inbox-fixture.js";

const app = { update, view };

const reveal = (itemId: string) => RevealRow({ domId: domIdOf(itemId) });

const pushedHistory = Command.resolve(
  PushReaderHistory,
  Message.CompletedDomTask()
);

const poppedHistory = Command.resolve(
  PopReaderHistory,
  Message.CompletedDomTask()
);

const expireToast = (toastId: number) =>
  Command.resolve(
    ScheduleDismissToast({ toastId }),
    Message.ExpiredToast({ toastId })
  );

const archiveWise = PostMark({
  account: wise.account,
  action: "archive",
  before: inInbox(wise),
  itemId: wise.id,
});

it("init starts loading the ranked feed", () => {
  const started = init();

  assert(Load.guards.Loading(started.model.load)).toBe(true);
  assert(started.commands?.map((command) => command.name)).toEqual([
    "FetchFeed",
    "DetectPlatform",
  ]);
});

it("groups the inbox into Now, Soon and FYI and reads the top incident", () => {
  scene(
    app,
    given(loaded(feed)),
    expect(role("heading", { level: 1, name: "Triage" })).toExist(),
    expect(role("button", { name: "Inbox 4" })).toHaveAttr(
      "aria-current",
      "page"
    ),
    expect(role("button", { name: "Deferred 1" })).toExist(),
    expect(role("button", { name: "Archived 1" })).toExist(),
    expect(role("heading", { level: 2, name: "Now 2" })).toExist(),
    expect(role("heading", { level: 2, name: "Soon 1" })).toExist(),
    expect(role("heading", { level: 2, name: "FYI 1" })).toExist(),
    expect(role("button", { name: "FYI 1" })).toHaveAttr(
      "aria-expanded",
      "false"
    ),
    expect(text(stripe.headline)).toBeAbsent(),
    expect(role("button", { name: "Rules" })).toBeAbsent(),
    expect(selector(".is-selected")).toContainText(wise.headline),
    expect(role("heading", { level: 2, name: wise.headline })).toExist(),
    expect(role("heading", { name: "Why ranked #1" })).toExist(),
    expect(text("Money issue due today")).toExist(),
    expect(text("Top up the EUR jar before 18:00.")).toExist(),
    expect(role("button", { name: "Now" })).toHaveAttr("aria-pressed", "true"),
    expect(text("Score 96")).toExist(),
    expect(role("button", { name: "2 sources ok" })).toExist(),
    expect(text("Cleared 1 low-priority item")).toExist()
  );
});

it("switches tabs and offers Restore outside the inbox", () => {
  scene(
    app,
    given(loaded(feed)),
    click(role("button", { name: "Deferred 1" })),
    expect(text(freeAgent.headline)).toExist(),
    expect(text(wise.headline)).toBeAbsent(),
    expect(role("button", { name: /Restore to Inbox/u })).toExist(),
    expect(text("Back in the inbox", { exact: false })).toExist(),
    click(role("button", { name: "Archived 1" })),
    expect(text(newsletter.headline)).toExist(),
    expect(
      role("button", { name: `Restore: ${newsletter.headline}` })
    ).toExist()
  );
});

it("filters across headline, sender, source and why, and Escape clears it", () => {
  scene(
    app,
    given(loaded(feed)),
    type(role("searchbox", { name: "Filter incidents" }), "billing"),
    expect(text(stripe.headline)).toExist(),
    expect(text(wise.headline, { exact: false })).toBeAbsent(),
    type(role("searchbox", { name: "Filter incidents" }), "SLACK"),
    expect(text(inneSlack.headline)).toExist(),
    expectAll(all.selector(".row")).toHaveCount(1),
    Subscription.emit(Message.PressedShortcut({ shortcut: "escape" })),
    Command.resolve(BlurFilter(), Message.CompletedDomTask()),
    expectAll(all.selector(".row")).toHaveCount(3)
  );
});

it("labels each message with its channel on a multi-channel case", () => {
  scene(
    app,
    given(loaded({ ...feed, inbox: [croCase, mattDm, ...feed.inbox] })),
    click(selector(`#${domIdOf(croCase.id)}`)),
    pushedHistory,
    expect(selector(".is-selected .row-headline")).toHaveText(
      "CRO test results"
    ),
    expectAll(all.selector(".thread .message-context")).toHaveCount(2),
    expect(selector(".thread .message-context")).toHaveText("#cro"),
    expect(selector(".thread")).toContainText("#team-hearts"),
    click(selector(`#${domIdOf(mattDm.id)}`)),
    expectAll(all.selector(".thread .message")).toHaveCount(2),
    expect(selector(".message-context")).toBeAbsent()
  );
});

it("shows a WhatsApp DM once by name with Matt's latest message and thread", () => {
  scene(
    app,
    given(loaded({ ...feed, inbox: [mattDm, ...feed.inbox] })),
    expect(selector(".is-selected .row-headline")).toHaveText("Matt"),
    expect(selector(".is-selected .row-sender")).toBeAbsent(),
    expect(selector(".is-selected .row-preview")).toHaveText(
      "Can you send the signed contract today?"
    ),
    expect(selector(".is-selected .row-why")).toHaveText(
      "person waiting · waiting on you"
    ),
    expect(selector(".detail-meta")).not.toContainText("Matt"),
    expect(selector(".detail-meta")).toContainText("WhatsApp (personal)"),
    expectAll(all.selector(".thread .message")).toHaveCount(2),
    expect(selector(".thread")).toContainText("Hey, quick one"),
    expect(text("No message text captured for this item.")).toBeAbsent(),
    click(selector(`#${domIdOf(wise.id)}`)),
    pushedHistory,
    expect(selector(".is-selected .row-sender")).toHaveText("Wise"),
    expect(selector(".is-selected .row-preview")).toHaveText(
      "Top up the EUR jar before 18:00."
    ),
    expect(selector(".detail-meta")).toContainText("Wise")
  );
});

it("labels how long an incident has been pending and how late that is", () => {
  const cases = [
    ["2026-12-01T07:59:40.000Z", "Pending <1m", "fresh"],
    ["2026-12-01T05:00:00.000Z", "Pending 3h", "fresh"],
    ["2026-11-30T08:00:00.000Z", "Pending 24h", "warn"],
    ["2026-11-29T08:00:00.000Z", "Pending 2d", "warn"],
    ["2026-11-28T08:00:00.000Z", "Pending 3d", "overdue"],
  ] as const;

  for (const [occurredAt, label, severity] of cases) {
    assert(pendingAgeLabel(occurredAt, nowMillis)).toBe(label);
    assert(pendingSeverity(occurredAt, nowMillis)).toBe(severity);
  }

  assert(pendingAgeLabel("2026-11-28T08:00:00.000Z", 0)).toBe("");
  assert(pendingAgeLabel("not a date", nowMillis)).toBe("");
});

it("shows the title, channel, pending badge and current situation", () => {
  scene(
    app,
    given(loaded({ ...feed, inbox: [standup, ...feed.inbox] })),
    expect(selector(".is-selected .row-headline")).toHaveText(
      "Meta & Google Stand-up"
    ),
    expect(selector(".is-selected .row-channel")).toHaveText("#team-hearts"),
    expect(selector(".is-selected .row-age")).toHaveText("Pending 3d"),
    expect(selector(".is-selected .row-age")).toHaveClass("is-pending-overdue"),
    expect(selector(".is-selected .row-preview")).toHaveText(
      "Eirini cannot raise spend until you approve"
    ),
    expect(selector(".detail-meta")).toContainText(
      "Slack (inne) · #team-hearts · Eirini"
    ),
    expect(selector(".pending-badge")).toHaveText("Pending 3d"),
    expect(selector(".pending-badge")).toHaveClass("is-pending-overdue"),
    expect(role("heading", { name: "Current situation" })).toExist(),
    expect(selector(".summary-rank")).toHaveText("#1"),
    expect(selector(".summary-bluf")).toHaveText(
      "Eirini cannot raise spend until you approve"
    ),
    expectAll(all.selector(".summary-bullets li")).toHaveCount(2),
    expect(selector(".summary-foot")).toHaveText(
      "Waiting: Eirini · Due 2026-12-02 · Client waiting on your reply"
    ),
    expect(selector(".why-card")).toBeAbsent(),
    click(selector(`#${domIdOf(wise.id)}`)),
    pushedHistory,
    expect(selector(".is-selected .row-channel")).toBeAbsent(),
    expect(selector(".pending-badge")).toHaveClass("is-pending-fresh"),
    expect(selector(".summary-card")).toBeAbsent(),
    expect(role("heading", { name: "Why ranked #2" })).toExist()
  );
});

it("keeps the plain age outside the inbox", () => {
  scene(
    app,
    given(loaded(feed)),
    click(role("button", { name: "Deferred 1" })),
    expect(selector(".row-age")).toHaveText("1h"),
    expect(selector(".pending-badge")).toBeAbsent()
  );
});

it("names a promoted direct message once and finds it by channel", () => {
  const contract: Incident = {
    ...mattDm,
    channel: "Matt",
    headline: "Signed contract",
  };

  scene(
    app,
    given(loaded({ ...feed, inbox: [contract, standup, ...feed.inbox] })),
    click(selector(`#${domIdOf(contract.id)}`)),
    pushedHistory,
    expect(selector(".is-selected .row-channel")).toHaveText("Matt"),
    expect(selector(".is-selected .row-sender")).toBeAbsent(),
    type(role("searchbox", { name: "Filter incidents" }), "#team-hearts"),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(selector(".row-headline")).toHaveText(standup.headline)
  );
});

it("shows the project logo or monogram on the row and in the reader", () => {
  scene(
    app,
    given(loaded({ ...feed, inbox: [acmeCase, betaCase, wise] })),
    expectAll(all.selector(".row .project-badge")).toHaveCount(2),
    expect(selector(".is-selected .project-label")).toHaveText("Acme"),
    expect(selector(".is-selected .project-icon")).toHaveAttr(
      "src",
      "data:image/png;base64,AAAA"
    ),
    expect(selector(".is-selected .project-monogram")).toBeAbsent(),
    expect(selector(".detail-top .project-icon")).toExist(),
    expect(selector(".detail-top .project-label")).toHaveText("Acme"),
    click(selector(`#${domIdOf(betaCase.id)}`)),
    pushedHistory,
    expect(selector(".is-selected .project-monogram")).toHaveText("B"),
    expect(selector(".is-selected .project-icon")).toBeAbsent(),
    expect(selector(".detail-top .project-label")).toHaveText("Beta"),
    click(selector(`#${domIdOf(wise.id)}`)),
    expect(selector(".is-selected .project-badge")).toBeAbsent(),
    expect(selector(".detail-top .project-badge")).toBeAbsent()
  );
});

it("filters by project name", () => {
  scene(
    app,
    given(loaded({ ...feed, inbox: [acmeCase, betaCase, wise] })),
    type(role("searchbox", { name: "Filter incidents" }), "beta"),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(selector(".row-headline")).toHaveText(betaCase.headline)
  );
});

it("says plainly when an incident carries no message text", () => {
  scene(
    app,
    given(loaded({ ...feed, inbox: [silent, ...feed.inbox] })),
    expect(selector(".is-selected .row-preview")).toBeAbsent(),
    expect(text("No message text captured for this item.")).toExist()
  );
});

it("filters by what someone actually wrote", () => {
  scene(
    app,
    given(
      loaded({
        ...feed,
        inbox: [
          mattDm,
          { ...csvQuestion, body: "Customers want a monthly CSV export" },
          ...feed.inbox.filter((incident) => incident.id !== csvQuestion.id),
        ],
      })
    ),
    type(role("searchbox", { name: "Filter incidents" }), "signed"),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(selector(".row-headline")).toHaveText("Matt"),
    type(role("searchbox", { name: "Filter incidents" }), "monthly csv"),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(selector(".row-headline")).toHaveText(csvQuestion.headline),
    type(role("searchbox", { name: "Filter incidents" }), "eur jar"),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(selector(".row-headline")).toHaveText(wise.headline)
  );
});

it("copies the incident number with one click or c, and filters by it", () => {
  scene(
    app,
    given(loaded(feed)),
    expect(selector(".is-selected .row-id")).toHaveText("INC-42"),
    click(role("button", { name: "Copy incident number INC-42" })),
    Command.expectExact(
      CopyIncidentNumber({ incidentNumber: "INC-42", itemId: wise.id })
    ),
    Command.resolve(
      CopyIncidentNumber,
      Message.SucceededCopyIncidentNumber({ itemId: wise.id })
    ),
    expect(text("Copied INC-42")).toExist(),
    expect(selector(".copy-id-label")).toHaveText("Copied"),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(reveal(inneSlack.id), Message.CompletedDomTask()),
    expect(selector(".copy-id-label")).toHaveText("Copy"),
    expect(text("Copied INC-42")).toBeAbsent(),
    Subscription.emit(Message.PressedShortcut({ shortcut: "copyId" })),
    Command.expectExact(
      CopyIncidentNumber({ incidentNumber: "INC-7", itemId: inneSlack.id })
    ),
    Command.resolve(CopyIncidentNumber, Message.FailedCopyIncidentNumber()),
    expect(role("alert")).toContainText("Couldn't copy incident number."),
    type(role("searchbox", { name: "Filter incidents" }), "inc-13"),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(text(csvQuestion.headline)).toExist()
  );
});

it("moves the selection with j and k and updates the reader", () => {
  scene(
    app,
    given(loaded(feed)),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(reveal(inneSlack.id), Message.CompletedDomTask()),
    expect(selector(".is-selected")).toContainText(inneSlack.headline),
    expect(role("heading", { level: 2, name: inneSlack.headline })).toExist(),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(reveal(csvQuestion.id), Message.CompletedDomTask()),
    Subscription.emit(Message.PressedShortcut({ shortcut: "previous" })),
    Command.resolve(reveal(inneSlack.id), Message.CompletedDomTask()),
    expect(selector(".is-selected")).toContainText(inneSlack.headline)
  );
});

it("moves an incident to Now with 1 and saves Always Now for the sender", () => {
  const stripeRule: InboxRule = {
    createdAt: "2026-12-01T07:05:00.000Z",
    id: "rule:sender:stripe",
    label: "Always Now for Stripe",
    matchKey: "sender:stripe",
    scope: "sender",
    tier: "now",
  };

  scene(
    app,
    given(loaded(feed)),
    click(role("button", { name: "FYI 1" })),
    click(selector(`#${domIdOf(stripe.id)}`)),
    pushedHistory,
    Subscription.emit(Message.PressedShortcut({ shortcut: "now" })),
    expect(role("heading", { level: 2, name: "Now 3" })).toExist(),
    expect(role("heading", { level: 2, name: /^FYI/u })).toBeAbsent(),
    expect(text("Moved to Now.")).toExist(),
    Command.resolve(
      PostTier,
      Message.SucceededPostTier({ isRule: false, itemId: stripe.id })
    ),
    expireToast(1),
    click(role("button", { name: "Always Now for Stripe" })),
    expect(text("Moved to Now.")).toBeAbsent(),
    expect(role("button", { name: "Rules" })).toExist(),
    Command.resolve(
      PostTier,
      Message.SucceededPostTier({ isRule: true, itemId: stripe.id })
    ),
    Command.resolve(
      FetchFeed,
      Message.SucceededFetchFeed({
        feed: { ...feed, rules: [stripeRule] },
        nowMillis: 0,
      })
    ),
    click(role("button", { name: "Rules" })),
    expect(role("dialog", { name: "Rules" })).toContainText(
      "Always Now for Stripe"
    )
  );
});

it("marks Noise with 4, moves it to Archived, and offers Always mute", () => {
  scene(
    app,
    given(loaded(feed)),
    Subscription.emit(Message.PressedShortcut({ shortcut: "noise" })),
    expect(text(wise.headline)).toBeAbsent(),
    expect(role("button", { name: "Archived 2" })).toExist(),
    expect(text("Marked as Noise.")).toExist(),
    expect(role("button", { name: "Always mute Wise" })).toExist(),
    expect(selector(".is-selected")).toContainText(inneSlack.headline),
    Command.resolve(
      PostTier,
      Message.SucceededPostTier({ isRule: false, itemId: wise.id })
    ),
    expireToast(1),
    click(role("button", { name: "Just once" })),
    expect(text("Marked as Noise.")).toBeAbsent(),
    Subscription.emit(Message.PressedShortcut({ shortcut: "undo" })),
    expect(text(wise.headline)).toExist(),
    Command.resolve(
      PostTier,
      Message.SucceededPostTier({ isRule: false, itemId: wise.id })
    )
  );
});

it("archives optimistically, undoes with z, and rolls back on failure", () => {
  scene(
    app,
    given(loaded(feed)),
    Subscription.emit(Message.PressedShortcut({ shortcut: "archive" })),
    expect(text(wise.headline)).toBeAbsent(),
    expect(role("status")).toContainText(`Archived: ${wise.headline}`),
    expect(role("button", { name: "Undo" })).toBeDisabled(),
    Command.expectExact(archiveWise, ScheduleDismissToast({ toastId: 1 })),
    Command.resolve(
      archiveWise,
      Message.SucceededPostMark({ itemId: wise.id })
    ),
    expect(role("button", { name: "Undo" })).toBeEnabled(),
    expireToast(1),
    expect(role("status")).toBeAbsent(),
    Subscription.emit(Message.PressedShortcut({ shortcut: "undo" })),
    expect(text(wise.headline)).toExist(),
    expect(role("status")).toBeAbsent(),
    Command.resolve(PostMark, Message.SucceededPostMark({ itemId: wise.id })),
    click(role("button", { name: `Archive: ${inneSlack.headline}` })),
    expect(text(inneSlack.headline)).toBeAbsent(),
    Command.resolve(
      PostMark,
      Message.FailedPostMark({ before: inInbox(inneSlack), isUndo: false })
    ),
    expect(text(inneSlack.headline)).toExist(),
    expect(role("alert")).toContainText("Couldn't save that change."),
    expect(role("status")).toBeAbsent(),
    expireToast(2),
    click(role("button", { name: "Dismiss" })),
    expect(role("alert")).toBeAbsent()
  );
});

it("defers to tomorrow 08:00 Berlin and restores from Deferred", () => {
  scene(
    app,
    given(loaded(feed)),
    click(role("button", { name: `Defer: ${csvQuestion.headline}` })),
    expect(text(csvQuestion.headline)).toBeAbsent(),
    expect(role("button", { name: "Deferred 2" })).toExist(),
    expect(role("status")).toContainText("Deferred to tomorrow 08:00"),
    Command.resolve(
      PostMark,
      Message.SucceededPostMark({ itemId: csvQuestion.id })
    ),
    expireToast(1),
    click(role("button", { name: "Deferred 2" })),
    click(role("button", { name: `Restore: ${freeAgent.headline}` })),
    expect(role("button", { name: "Deferred 1" })).toExist(),
    Command.resolve(
      PostMark,
      Message.SucceededPostMark({ itemId: freeAgent.id })
    )
  );
});

it("removes a rule from the drawer and puts it back when the delete fails", () => {
  const rule: InboxRule = {
    createdAt: "2026-12-01T07:00:00.000Z",
    id: "rule:sender:wise",
    label: "Always Now for Wise",
    matchKey: "sender:wise",
    scope: "sender",
    tier: "now",
  };

  scene(
    app,
    given(loaded({ ...feed, rules: [rule] })),
    click(role("button", { name: "Rules" })),
    click(role("button", { name: "Remove rule: Always Now for Wise" })),
    expect(text("No rules yet.", { exact: false })).toExist(),
    Command.expectExact(PostDeleteRule({ rule })),
    Command.resolve(
      PostDeleteRule({ rule }),
      Message.FailedDeleteRule({ rule })
    ),
    expect(role("dialog", { name: "Rules" })).toContainText(
      "Always Now for Wise"
    ),
    expect(role("alert")).toContainText("Couldn't save that rule change.")
  );
});

it("names every failing source in a red alert bar", () => {
  scene(
    app,
    given(
      loaded({
        ...feed,
        hasFailedSource: true,
        sources: [
          ...feed.sources,
          {
            account: "personal",
            count: null,
            reason: "token expired",
            source: "whatsapp",
            status: "fail",
          },
        ],
      })
    ),
    expect(role("alert")).toContainText("WhatsApp · personal (token expired)"),
    expect(role("button", { name: "1 source failing" })).toExist()
  );
});

it("opens the reader on mobile and goes back to the list", () => {
  scene(
    app,
    given(loaded(feed)),
    click(selector(`#${domIdOf(csvQuestion.id)}`)),
    pushedHistory,
    expect(selector(".app")).toHaveClass("is-reading"),
    click(role("button", { name: "Back" })),
    poppedHistory,
    expect(selector(".app")).not.toHaveClass("is-reading")
  );
});

it("returns to the inbox when Android back pops the reader history", () => {
  scene(
    app,
    given(loaded(feed)),
    click(selector(`#${domIdOf(csvQuestion.id)}`)),
    pushedHistory,
    expect(selector(".app")).toHaveClass("is-reading"),
    Subscription.emit(Message.PoppedHistory()),
    Command.resolve(SyncUrlFilters, Message.CompletedDomTask()),
    expect(selector(".app")).not.toHaveClass("is-reading")
  );
});

it("hands a Slack thread to the Slack app from a real link on Android", () => {
  const threadHref =
    "https://innebyferal.slack.com/archives/C044Q5Z9F/p1700000000123456?thread_ts=1699999999.654321";

  const slackThread: Incident = { ...inneSlack, url: threadHref };

  const androidHref = `intent://channel?team=T41T937Q9&id=C044Q5Z9F&message=1700000000.123456&thread_ts=1699999999.654321#Intent;scheme=slack;package=com.Slack;S.browser_fallback_url=${encodeURIComponent(threadHref)};end`;

  scene(
    app,
    given(
      loaded({
        ...feed,
        inbox: [
          slackThread,
          ...feed.inbox.filter((item) => item.id !== slackThread.id),
        ],
      })
    ),
    Subscription.emit(Message.DetectedPlatform({ platform: "android" })),
    click(selector(`#${domIdOf(slackThread.id)}`)),
    pushedHistory,
    expect(role("link", { name: /Open/u })).toHaveAttr("href", androidHref),
    expect(role("link", { name: /Open/u })).not.toHaveAttr("target"),
    Subscription.emit(Message.PressedShortcut({ shortcut: "open" })),
    Command.expectExact(OpenIncident({ platform: "android", url: threadHref })),
    Command.resolve(OpenIncident, Message.CompletedDomTask())
  );
});

it("opens a Slack thread in a new tab from a real link on desktop", () => {
  const threadHref =
    "https://innebyferal.slack.com/archives/C044Q5Z9F/p1700000000123456?thread_ts=1699999999.654321";

  const slackThread: Incident = { ...inneSlack, url: threadHref };

  scene(
    app,
    given(
      loaded({
        ...feed,
        inbox: [
          slackThread,
          ...feed.inbox.filter((item) => item.id !== slackThread.id),
        ],
      })
    ),
    click(selector(`#${domIdOf(slackThread.id)}`)),
    pushedHistory,
    expect(role("link", { name: /Open/u })).toHaveAttr("href", threadHref),
    expect(role("link", { name: /Open/u })).toHaveAttr("target", "_blank"),
    expect(role("link", { name: /Open/u })).toHaveAttr(
      "rel",
      "noopener noreferrer"
    ),
    Subscription.emit(Message.PressedShortcut({ shortcut: "open" })),
    Command.expectExact(OpenIncident({ platform: "other", url: threadHref })),
    Command.resolve(OpenIncident, Message.CompletedDomTask())
  );
});

it("shows a quiet loading line before the feed arrives", () => {
  scene(
    app,
    given(initialModel),
    expect(text("Loading incidents…")).toExist(),
    expect(role("heading", { name: "Why ranked #1" })).toBeAbsent()
  );
});

it("defers to 08:00 Berlin on the next calendar day", () => {
  assert(tomorrowMorningIso(Date.parse("2026-12-01T20:00:00.000Z"))).toEqual(
    Option.some("2026-12-02T07:00:00.000Z")
  );
  assert(tomorrowMorningIso(Date.parse("2026-12-01T23:30:00.000Z"))).toEqual(
    Option.some("2026-12-03T07:00:00.000Z")
  );
});

it("collapses FYI by default and keeps j/k on visible rows", () => {
  scene(
    app,
    given(loaded(feed)),
    expect(role("button", { name: "FYI 1" })).toHaveAttr(
      "aria-expanded",
      "false"
    ),
    expectAll(all.selector(".row")).toHaveCount(3),
    expect(text(stripe.headline)).toBeAbsent(),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(reveal(inneSlack.id), Message.CompletedDomTask()),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(reveal(csvQuestion.id), Message.CompletedDomTask()),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(reveal(csvQuestion.id), Message.CompletedDomTask()),
    expect(selector(".is-selected")).toContainText(csvQuestion.headline),
    click(role("button", { name: "FYI 1" })),
    expect(role("button", { name: "FYI 1" })).toHaveAttr(
      "aria-expanded",
      "true"
    ),
    expectAll(all.selector(".row")).toHaveCount(4),
    expect(text(stripe.headline)).toExist(),
    Subscription.emit(Message.PressedShortcut({ shortcut: "next" })),
    Command.resolve(reveal(stripe.id), Message.CompletedDomTask()),
    expect(selector(".is-selected")).toContainText(stripe.headline),
    click(role("button", { name: "FYI 1" })),
    expect(role("button", { name: "FYI 1" })).toHaveAttr(
      "aria-expanded",
      "false"
    ),
    expectAll(all.selector(".row")).toHaveCount(3),
    expect(text(stripe.headline)).toBeAbsent(),
    expect(selector(".is-selected")).toContainText(wise.headline)
  );
});

it("auto-expands FYI matches while filtering", () => {
  scene(
    app,
    given(loaded(feed)),
    expect(text(stripe.headline)).toBeAbsent(),
    type(role("searchbox", { name: "Filter incidents" }), "payout"),
    expect(role("button", { name: "FYI 1" })).toHaveAttr(
      "aria-expanded",
      "true"
    ),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(text(stripe.headline)).toExist(),
    Subscription.emit(Message.PressedShortcut({ shortcut: "escape" })),
    Command.resolve(BlurFilter(), Message.CompletedDomTask()),
    expect(role("button", { name: "FYI 1" })).toHaveAttr(
      "aria-expanded",
      "false"
    ),
    expectAll(all.selector(".row")).toHaveCount(3),
    expect(text(stripe.headline)).toBeAbsent()
  );
});

it("shows FYI expanded when Now and Soon are empty", () => {
  scene(
    app,
    given(loaded({ ...feed, inbox: [stripe] })),
    expect(role("button", { name: "FYI 1" })).toHaveAttr(
      "aria-expanded",
      "true"
    ),
    expectAll(all.selector(".row")).toHaveCount(1),
    expect(selector(".is-selected")).toContainText(stripe.headline)
  );
});

it("hides Rules when empty and shows it for rules or corrections", () => {
  const rule: InboxRule = {
    createdAt: "2026-12-01T07:00:00.000Z",
    id: "rule:sender:stripe",
    label: "Always Now for Stripe",
    matchKey: "sender:stripe",
    scope: "sender",
    tier: "now",
  };

  const correction: InboxCorrection = {
    account: "work",
    chosenTier: "now",
    createdAt: "2026-12-01T07:05:00.000Z",
    headline: stripe.headline,
    id: "corr:1",
    itemId: stripe.id,
    predictedTier: "fyi",
    ruleId: null,
    sender: stripe.sender,
    source: stripe.source,
  };

  scene(
    app,
    given(loaded(feed)),
    expect(role("button", { name: "Rules" })).toBeAbsent()
  );

  scene(
    app,
    given(loaded({ ...feed, rules: [rule] })),
    expect(role("button", { name: "Rules" })).toExist()
  );

  scene(
    app,
    given(loaded({ ...feed, recentCorrections: [correction] })),
    expect(role("button", { name: "Rules" })).toExist()
  );
});
