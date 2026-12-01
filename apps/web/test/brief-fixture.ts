import type {
  BriefItem,
  BriefRun,
  CurrentBriefView,
} from "@triage-web/core/brief/model";
import { Option } from "effect";

import { Load, initialModel } from "../src/client/model.js";
import type { AppModel } from "../src/client/model.js";

export const run: BriefRun = {
  clearedCount: 14,
  clearedSummary: "9 newsletters and 5 receipts",
  id: "run-2026-12-01-morning",
  publishedAt: "2026-12-01T07:02:00.000Z",
  slot: "morning",
  sources: [
    { account: "work", count: 12, reason: null, source: "mail", status: "ok" },
    { account: "yeo", count: 4, reason: null, source: "slack", status: "ok" },
    {
      account: "work",
      count: 3,
      reason: null,
      source: "calendar",
      status: "ok",
    },
  ],
  windowEnd: "2026-12-01T07:00:00.000Z",
  windowStart: "2026-11-30T15:00:00.000Z",
};

const item = (
  overrides: Partial<BriefItem> & Pick<BriefItem, "id">
): BriefItem => ({
  account: "work",
  badge: null,
  clientSlug: null,
  detail: "",
  headline: overrides.id,
  occurredAt: "2026-12-01T06:00:00.000Z",
  position: 0,
  section: "act_now",
  source: "mail",
  url: null,
  ...overrides,
});

export const contractReply = item({
  badge: "2h",
  detail: "She needs the signed contract before her 11:00 call.",
  headline: "Reply to Anna about the contract",
  id: "mail:anna-contract",
  url: "https://mail.example.invalid/anna-contract",
});

export const slackPing = item({
  account: "yeo",
  detail: "Asked for the deploy window.",
  headline: "Jonas in #ops",
  id: "slack:jonas-ops",
  position: 1,
  source: "slack",
  url: "https://slack.example.invalid/jonas-ops",
});

export const invoiceReply = item({
  badge: "3 days",
  detail: "Waiting on your confirmation of the December invoice.",
  headline: "Mara at Acme asked about the invoice",
  id: "mail:mara-invoice",
  section: "needs_reply",
  url: "https://mail.example.invalid/mara-invoice",
});

export const acmeUpdate = item({
  clientSlug: "acme",
  detail: "Staging is ready for review.",
  headline: "Acme staging handoff",
  id: "mail:acme-staging",
  section: "client",
  url: "https://mail.example.invalid/acme-staging",
});

export const standup = item({
  account: "work",
  badge: "10:00",
  detail: "Clashes with the dentist at 10:30. Prep: sprint notes.",
  headline: "Team standup",
  id: "calendar:standup",
  section: "schedule",
  source: "calendar",
  url: "https://meet.example.invalid/standup",
});

export const brief: CurrentBriefView = {
  actNow: [contractReply, slackPing],
  actNowOverflow: 3,
  activeMarks: [],
  clients: [
    {
      client: {
        checkedSummary: "Checked mail and Slack.",
        name: "Acme",
        position: 0,
        slug: "acme",
      },
      items: [acmeUpdate],
    },
    {
      client: {
        checkedSummary: "Checked mail.",
        name: "Globex",
        position: 1,
        slug: "globex",
      },
      items: [],
    },
  ],
  failedArchives: [],
  hasFailedSource: false,
  needsReply: [invoiceReply],
  run,
  schedule: [standup],
};

export const loaded = (current: CurrentBriefView): AppModel => ({
  ...initialModel,
  brief: Option.some(current),
  load: Load.Ready(),
});
