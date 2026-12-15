import { expect, it } from "@effect/vitest";

import {
  detectOpenPlatform,
  isAndroidIntentUrl,
  resolveOpenUrl,
} from "../src/client/external-link.js";

const slackThread =
  "https://innebyferal.slack.com/archives/C044Q5Z9F/p1700000000123456?thread_ts=1699999999.654321";

const fallbackOf = (url: string) => encodeURIComponent(url);

const channelIntent = (
  team: string,
  channel: string,
  message: string,
  url: string
) =>
  `intent://channel?team=${team}&id=${channel}&message=${message}#Intent;scheme=slack;package=com.Slack;S.browser_fallback_url=${fallbackOf(url)};end`;

const threadIntent = (
  team: string,
  channel: string,
  message: string,
  threadTs: string,
  url: string
) =>
  `intent://channel?team=${team}&id=${channel}&message=${message}&thread_ts=${threadTs}#Intent;scheme=slack;package=com.Slack;S.browser_fallback_url=${fallbackOf(url)};end`;

const httpsIntent = (host: string, path: string, url: string) =>
  `intent://${host}${path}#Intent;scheme=https;package=com.Slack;S.browser_fallback_url=${fallbackOf(url)};end`;

it("sends an Android Slack thread to the Slack app with its thread", () => {
  expect(resolveOpenUrl(slackThread, "android")).toBe(
    threadIntent(
      "T41T937Q9",
      "C044Q5Z9F",
      "1700000000.123456",
      "1699999999.654321",
      slackThread
    )
  );
});

it("sends Android Slack messages to every known workspace", () => {
  const cases = [
    ["hypertasks", "T05GVE0N9FX"],
    ["yeoux", "T0C9S20LW"],
    ["arvinsroombaybella", "T075LKWRMU0"],
  ] as const;

  for (const [workspace, team] of cases) {
    const url = `https://${workspace}.slack.com/archives/D0123ABCD/p1700000000123456`;

    expect(resolveOpenUrl(url, "android")).toBe(
      channelIntent(team, "D0123ABCD", "1700000000.123456", url)
    );
  }
});

it("falls back to the https handoff for an unknown Slack workspace", () => {
  const url =
    "https://unknownworkspace.slack.com/archives/C0ABCDEFG/p1700000000123456";

  expect(resolveOpenUrl(url, "android")).toBe(
    httpsIntent(
      "unknownworkspace.slack.com",
      "/archives/C0ABCDEFG/p1700000000123456",
      url
    )
  );
});

it("prefers an explicit team over the workspace mapping", () => {
  const url =
    "https://acme.slack.com/archives/C0ABCDEFG/p1700000000123456#team=T123ABC";

  expect(resolveOpenUrl(url, "android")).toBe(
    channelIntent(
      "T123ABC",
      "C0ABCDEFG",
      "1700000000.123456",
      "https://acme.slack.com/archives/C0ABCDEFG/p1700000000123456"
    )
  );
});

it("strips the team fragment on desktop and keeps the permalink", () => {
  const url = `https://innebyferal.slack.com/archives/C044Q5Z9F/p1700000000123456#team=T41T937Q9`;

  expect(resolveOpenUrl(url, "other")).toBe(
    "https://innebyferal.slack.com/archives/C044Q5Z9F/p1700000000123456"
  );
  expect(resolveOpenUrl(slackThread, "other")).toBe(slackThread);
});

it("sends Android Superhuman mail threads to the Superhuman app", () => {
  const url =
    "https://mail.superhuman.com/valentin%40example.com/thread/19b0c0ffee";

  const fallback =
    "https://mail.google.com/mail/?authuser=valentin%40example.com#all/19b0c0ffee";

  expect(resolveOpenUrl(url, "android")).toBe(
    `intent://mail.superhuman.com/valentin%40example.com/thread/19b0c0ffee#Intent;scheme=https;package=com.superhuman.mail;S.browser_fallback_url=${fallbackOf(fallback)};end`
  );
});

it("falls back to plain Gmail for a generic Superhuman thread", () => {
  const url = "https://mail.superhuman.com/inbox/thread/1";
  const fallback = "https://mail.google.com/mail/#all/1";

  expect(resolveOpenUrl(url, "android")).toBe(
    `intent://mail.superhuman.com/inbox/thread/1#Intent;scheme=https;package=com.superhuman.mail;S.browser_fallback_url=${fallbackOf(fallback)};end`
  );
});

it("keeps Superhuman mail threads as plain links on desktop", () => {
  const url =
    "https://mail.superhuman.com/valentin%40example.com/thread/19b0c0ffee";

  expect(resolveOpenUrl(url, "other")).toBe(url);
});

it("leaves non-thread Superhuman links alone on every platform", () => {
  const urls = [
    "https://mail.superhuman.com/",
    "https://mail.superhuman.com/settings",
  ];

  for (const url of urls) {
    expect(resolveOpenUrl(url, "android")).toBe(url);
    expect(resolveOpenUrl(url, "other")).toBe(url);
  }
});

it("leaves non-Slack links alone on every platform", () => {
  const urls = [
    "https://wa.me/447700900123",
    "https://hypertask.ai/tickets/SOFT-3217",
  ];

  for (const url of urls) {
    expect(resolveOpenUrl(url, "android")).toBe(url);
    expect(resolveOpenUrl(url, "other")).toBe(url);
  }
});

it("leaves a Slack workspace URL without a permalink path alone", () => {
  const url = "https://yeoux.slack.com/messages/C0C9S20LW";

  expect(resolveOpenUrl(url, "android")).toBe(url);
  expect(resolveOpenUrl(url, "other")).toBe(url);
});

it("recognises Android intent URLs", () => {
  const intent = "intent://channel?team=T41T937Q9#Intent;end";

  expect(isAndroidIntentUrl(intent)).toBe(true);
  expect(isAndroidIntentUrl("https://triage-web.yeoux.net/")).toBe(false);
});

it("does not call this server Android", () => {
  expect(detectOpenPlatform()).toBe("other");
});
