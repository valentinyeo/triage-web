import type { Incident, RankedInbox } from "@triage-web/core/ranked/model";
import { Option } from "effect";

import { Load, initialModel } from "../src/client/model.js";
import type { AppModel, IncidentPlacement } from "../src/client/model.js";

export const nowMillis = Date.parse("2026-12-01T08:00:00.000Z");

const incident = (
  overrides: Partial<Incident> & Pick<Incident, "id">
): Incident => ({
  account: "work",
  appliedRule: null,
  archiveReason: null,
  body: "",
  canSyncMailboxArchive: true,
  channel: null,
  deferUntil: null,
  headline: overrides.id,
  incidentNumber: "INC-1",
  messages: [],
  occurredAt: "2026-12-01T07:00:00.000Z",
  overridden: false,
  predictedTier: overrides.tier ?? "now",
  project: null,
  rank: 1,
  score: 50,
  sender: "",
  source: "mail",
  tier: "now",
  url: null,
  why: "",
  ...overrides,
});

export const wise = incident({
  headline: "VAT payment failed on Yeo UX account",
  id: "mail:work:wise-vat",
  incidentNumber: "INC-42",
  messages: [
    {
      sender: "noreply@wise.com",
      sentAt: "2026-12-01T07:48:00.000Z",
      text: "Top up the EUR jar before 18:00.",
    },
  ],
  occurredAt: "2026-12-01T07:48:00.000Z",
  score: 96,
  sender: "Wise",
  url: "https://mail.example.invalid/wise-vat",
  why: "Money issue due today",
});

export const inneSlack = incident({
  account: "inne",
  canSyncMailboxArchive: false,
  headline: "Eirini asked for final sign-off",
  id: "slack:inne:signoff",
  incidentNumber: "INC-7",
  occurredAt: "2026-12-01T07:19:00.000Z",
  rank: 2,
  score: 88,
  sender: "Eirini",
  source: "slack",
  why: "Client waiting on your reply",
});

export const csvQuestion = incident({
  account: "hypertask",
  canSyncMailboxArchive: false,
  headline: "Two customers asked about CSV export",
  id: "hypertask:support:csv",
  incidentNumber: "INC-13",
  rank: 3,
  score: 60,
  sender: "Support",
  source: "hypertask",
  tier: "soon",
  why: "Product decision waiting",
});

export const stripe = incident({
  headline: "December payout schedule",
  id: "mail:work:stripe-payout",
  incidentNumber: "INC-5",
  rank: 4,
  score: 20,
  sender: "Stripe",
  tier: "fyi",
  why: "Routine billing notice",
});

export const freeAgent = incident({
  deferUntil: "2026-12-02T07:00:00.000Z",
  headline: "Unreconciled Wise transfer",
  id: "mail:work:freeagent",
  incidentNumber: "INC-3",
  sender: "FreeAgent",
  tier: "soon",
});

export const newsletter = incident({
  archiveReason: "noise",
  headline: "Weekly growth newsletter",
  id: "mail:work:newsletter",
  incidentNumber: "INC-2",
  predictedTier: "noise",
  sender: "Growth Weekly",
  tier: "noise",
});

export const mattDm = incident({
  account: "personal",
  canSyncMailboxArchive: false,
  headline: "Matt",
  id: "whatsapp:personal:matt",
  incidentNumber: "INC-60",
  messages: [
    {
      sender: "Matt",
      sentAt: "2026-12-01T07:50:00.000Z",
      text: "Hey, quick one",
    },
    {
      sender: "Matt",
      sentAt: "2026-12-01T07:55:00.000Z",
      text: "Can you send the signed\ncontract today?",
    },
  ],
  occurredAt: "2026-12-01T07:55:00.000Z",
  score: 99,
  sender: "Matt",
  source: "whatsapp",
  why: "person waiting · waiting on you",
});

export const croCase = incident({
  headline: "CRO test results",
  id: "case:work:cro",
  incidentNumber: "INC-70",
  messages: [
    {
      context: "#cro",
      sender: "Anna",
      sentAt: "2026-12-01T07:40:00.000Z",
      text: "Variant B won the checkout test",
    },
    {
      context: "#team-hearts",
      sender: "Ben",
      sentAt: "2026-12-01T07:45:00.000Z",
      text: "Shipping B to everyone tomorrow",
    },
  ],
  occurredAt: "2026-12-01T07:45:00.000Z",
  score: 98,
  sender: "Anna",
  source: "case",
});

export const standup = incident({
  account: "inne",
  canSyncMailboxArchive: false,
  channel: "#team-hearts",
  headline: "Meta & Google Stand-up",
  id: "slack:inne:standup",
  incidentNumber: "INC-80",
  messages: [
    {
      sender: "Eirini",
      sentAt: "2026-11-28T07:00:00.000Z",
      text: "gotit",
    },
  ],
  occurredAt: "2026-11-28T07:00:00.000Z",
  score: 100,
  sender: "Eirini",
  source: "slack",
  summary: {
    bullets: ["Spend is up 12%", "Approve the new budget"],
    due: "2026-12-02",
    headline: "Eirini cannot raise spend until you approve",
    whoWaits: "Eirini",
  },
  why: "Client waiting on your reply",
});

export const acmeCase = incident({
  account: "alex@acme.example",
  headline: "Homepage copy review",
  id: "mail:acme:homepage",
  incidentNumber: "INC-90",
  project: {
    bg: "#112233",
    fg: "#ffffff",
    icon: "data:image/png;base64,AAAA",
    label: "Acme",
  },
  score: 100,
  sender: "Alex",
});

export const betaCase = incident({
  account: "sam@beta.example",
  headline: "Launch checklist",
  id: "mail:beta:launch",
  incidentNumber: "INC-91",
  project: { bg: null, fg: null, icon: null, label: "Beta" },
  score: 99,
  sender: "Sam",
});

export const silent = incident({
  headline: "Calendar ping",
  id: "mail:work:silent",
  incidentNumber: "INC-61",
  rank: 2,
  score: 98,
  sender: "Calendar",
});

export const feed: RankedInbox = {
  archived: [newsletter],
  clearedCount: 1,
  clearedSummary: "",
  deferred: [freeAgent],
  failedArchives: [],
  hasFailedSource: false,
  inbox: [wise, inneSlack, csvQuestion, stripe],
  recentCorrections: [],
  rules: [],
  sources: [
    {
      account: "work",
      count: null,
      reason: null,
      source: "mail",
      status: "ok",
    },
    {
      account: "inne",
      count: null,
      reason: null,
      source: "slack",
      status: "ok",
    },
  ],
  updatedAt: "2026-12-01T07:02:00.000Z",
};

export const loaded = (current: RankedInbox): AppModel => ({
  ...initialModel,
  feed: Option.some(current),
  load: Load.Ready(),
  nowMillis,
});

export const inInbox = (value: Incident): IncidentPlacement => ({
  bucket: "inbox",
  incident: value,
});
