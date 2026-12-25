import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";

import type {
  BriefItem,
  BriefMark,
  BriefSnapshot,
} from "../src/brief/model.js";
import { InboxDataSchema } from "../src/inbox/contracts.js";
import type { InboxData } from "../src/inbox/contracts.js";
import type { InboxItem, Topic, TopicMember } from "../src/inbox/model.js";
import { setIncidentTier } from "../src/ranked/capabilities.js";
import {
  incidentNumberCandidates,
  mergeRankedInbox,
  predictTier,
} from "../src/ranked/merge.js";
import type { MergeRankedInboxInput } from "../src/ranked/merge.js";
import {
  compareIncidents,
  formatIncidentNumber,
  ruleMatchKey,
} from "../src/ranked/model.js";
import type {
  FeedbackSnapshot,
  Incident,
  InboxRule,
  RankedInbox,
  SetIncidentTierInput,
  TierOverride,
} from "../src/ranked/model.js";
import { InboxFeedbackPort } from "../src/ranked/port.js";

const nowIso = "2026-12-01T08:00:00.000Z";

const member = (overrides: Partial<TopicMember> = {}): TopicMember => ({
  account: "work",
  act: 0.5,
  due: null,
  from: "Wise",
  full: null,
  i: 0,
  know: 0.5,
  last_message_at: "2026-12-01T07:00:00.000Z",
  new: true,
  score: 90,
  source: "mail",
  subject: "VAT payment failed",
  text: null,
  thread_id: "wise-vat",
  turn: "them",
  u: 1,
  url: "https://mail.example.invalid/wise-vat",
  ...overrides,
});

const topic = (overrides: Partial<Topic> = {}): Topic => ({
  account: "work",
  from: "Wise",
  last_message_at: "2026-12-01T07:00:00.000Z",
  noise: 0,
  score: 96,
  source: "mail",
  subject: "VAT payment failed",
  tag: "group-1",
  thread_id: "wise-vat",
  unread: true,
  url: "https://mail.example.invalid/wise-vat",
  why: "Money issue due today",
  ...overrides,
});

const inboxItem = (overrides: Partial<InboxItem> = {}): InboxItem => ({
  account: "work",
  from: "Stripe",
  judgement: {
    band: "likely",
    category: "notification",
    confidence: 0.8,
    needs_reply: 0.1,
    noise: 0.2,
    score: 30,
    why: "Routine billing notice",
  },
  last_message_at: "2026-12-01T05:00:00.000Z",
  source: "mail",
  subject: "December payout schedule",
  thread_id: "stripe-payout",
  unread: null,
  url: "https://mail.example.invalid/stripe-payout",
  ...overrides,
});

const batch = (overrides: Partial<InboxData> = {}): InboxData => ({
  actions: [],
  items: [],
  run: { cost_usd: 0, id: "run-1", state: "ok" },
  sources: [{ account: "work", source: "mail", state: "ok" }],
  todos: [],
  topics: [],
  ...overrides,
});

const briefItem = (overrides: Partial<BriefItem> = {}): BriefItem => ({
  account: "work",
  badge: null,
  clientSlug: null,
  detail: "detail",
  headline: "headline",
  id: "mail:brief-1",
  occurredAt: "2026-12-01T06:00:00.000Z",
  position: 0,
  section: "act_now",
  source: "mail",
  url: null,
  ...overrides,
});

const emptyBrief: BriefSnapshot = {
  clients: [],
  items: [],
  marks: [],
  run: null,
};

const emptyFeedback: FeedbackSnapshot = {
  corrections: [],
  overrides: [],
  rules: [],
};

const merge = (overrides: Partial<MergeRankedInboxInput> = {}) =>
  mergeRankedInbox({
    batch: null,
    brief: emptyBrief,
    feedback: emptyFeedback,
    nowIso,
    ...overrides,
  });

const mark = (overrides: Partial<BriefMark> = {}): BriefMark => ({
  account: "work",
  deferUntil: null,
  itemId: "mail:work:wise-vat",
  kind: "archive",
  syncError: null,
  syncState: "queued",
  updatedAt: nowIso,
  ...overrides,
});

const rule = (overrides: Partial<InboxRule> = {}): InboxRule => ({
  createdAt: nowIso,
  id: "rule:sender:stripe",
  label: "Always Now for Stripe",
  matchKey: ruleMatchKey("sender", "Stripe"),
  scope: "sender",
  tier: "now",
  ...overrides,
});

const override = (overrides: Partial<TierOverride> = {}): TierOverride => ({
  account: "work",
  itemId: "mail:work:wise-vat",
  previousTier: "now",
  sender: "Wise",
  source: "mail",
  tier: "fyi",
  updatedAt: nowIso,
  ...overrides,
});

const idsAndTiers = (incidents: readonly { id: string; tier: string }[]) =>
  incidents.map((incident) => [incident.id, incident.tier]);

describe("ranked inbox merge", () => {
  it("maps topics with their full thread and adds items no topic covers", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem(),
          inboxItem({ subject: "covered", thread_id: "wise-vat" }),
        ],
        topics: [
          topic({
            members: [
              member({
                full: [
                  {
                    f: "Wise",
                    t: "2026-12-01T06:59:00.000Z",
                    x: "Retry at 18:00",
                  },
                  {
                    f: "Wise",
                    t: "2026-12-01T06:58:00.000Z",
                    x: "Payment failed",
                  },
                ],
              }),
              member({
                from: "FreeAgent",
                i: 1,
                last_message_at: "2026-12-01T06:00:00.000Z",
                text: "VAT return filed",
                thread_id: "freeagent-vat",
              }),
            ],
          }),
        ],
      }),
    });

    expect(idsAndTiers(ranked.inbox)).toEqual([
      ["mail:work:wise-vat", "now"],
      ["mail:work:stripe-payout", "fyi"],
    ]);

    const [wise] = ranked.inbox;

    expect(wise).toMatchObject({
      canSyncMailboxArchive: true,
      rank: 1,
      sender: "Wise",
      why: "Money issue due today",
    });
    expect(wise?.messages.map((message) => message.text)).toEqual([
      "VAT return filed",
      "Payment failed",
      "Retry at 18:00",
    ]);
    expect(ranked.sources).toEqual([
      {
        account: "work",
        count: null,
        reason: null,
        source: "mail",
        status: "ok",
      },
    ]);
  });

  it("predicts tiers from score, noise, category, and saved labels", () => {
    expect([
      predictTier(80, 0, null),
      predictTier(50, 0, null),
      predictTier(10, 0, null),
      predictTier(99, 0.9, null),
      predictTier(5, 0.9, "now"),
    ]).toEqual(["now", "soon", "fyi", "noise", "now"]);

    const ranked = merge({
      batch: batch({
        actions: [
          {
            account: "work",
            at: nowIso,
            kind: "label",
            label: "soon",
            thread_id: "stripe-payout",
          },
          {
            account: "work",
            at: nowIso,
            kind: "archive",
            thread_id: "archived-thread",
          },
        ],
        items: [
          inboxItem(),
          inboxItem({
            judgement: {
              ...inboxItem().judgement,
              category: "receipt",
              score: 90,
            },
            thread_id: "receipt",
          }),
          inboxItem({ thread_id: "archived-thread" }),
        ],
      }),
    });

    expect(idsAndTiers(ranked.inbox)).toEqual([
      ["mail:work:stripe-payout", "soon"],
    ]);
    expect(
      ranked.archived.map((incident) => [incident.id, incident.archiveReason])
    ).toEqual([
      ["mail:work:archived-thread", "archived"],
      ["mail:work:receipt", "noise"],
    ]);
    expect(ranked.clearedCount).toBe(1);
  });

  it("falls back to the latest brief run and maps its sections to tiers", () => {
    const ranked = merge({
      brief: {
        clients: [
          { checkedSummary: "", name: "Acme", position: 0, slug: "acme" },
        ],
        items: [
          briefItem({
            id: "calendar:standup",
            section: "schedule",
            source: "calendar",
          }),
          briefItem({ clientSlug: "acme", id: "mail:acme", section: "client" }),
          briefItem({ id: "slack:ops", position: 1, source: "slack" }),
          briefItem({ id: "mail:reply", section: "needs_reply" }),
          briefItem({ id: "mail:first" }),
        ],
        marks: [],
        run: {
          clearedCount: 14,
          clearedSummary: "9 newsletters",
          id: "run-1",
          publishedAt: "2026-12-01T07:02:00.000Z",
          slot: "morning",
          sources: [
            {
              account: "yeo",
              count: null,
              reason: "token expired",
              source: "slack",
              status: "fail",
            },
          ],
          windowEnd: nowIso,
          windowStart: nowIso,
        },
      },
    });

    expect(idsAndTiers(ranked.inbox)).toEqual([
      ["mail:first", "now"],
      ["slack:ops", "now"],
      ["mail:acme", "soon"],
      ["mail:reply", "soon"],
      ["calendar:standup", "fyi"],
    ]);
    expect(
      ranked.inbox.find((incident) => incident.id === "mail:acme")?.sender
    ).toBe("Acme");
    expect(
      ranked.inbox.find((incident) => incident.id === "slack:ops")
        ?.canSyncMailboxArchive
    ).toBe(false);
    expect(ranked).toMatchObject({
      clearedCount: 14,
      clearedSummary: "9 newsletters",
      hasFailedSource: true,
      updatedAt: "2026-12-01T07:02:00.000Z",
    });
  });

  it("applies a sender rule, lets an override win, and routes Noise to Archived", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem(),
          inboxItem({ from: "Newsletter Co", thread_id: "news" }),
        ],
        topics: [topic()],
      }),
      feedback: {
        corrections: [],
        overrides: [override()],
        rules: [
          rule(),
          rule({
            id: "rule:sender:newsletter co",
            label: "Always mute Newsletter Co",
            matchKey: ruleMatchKey("sender", "  newsletter   CO "),
            tier: "noise",
          }),
        ],
      },
    });

    expect(idsAndTiers(ranked.inbox)).toEqual([
      ["mail:work:stripe-payout", "now"],
      ["mail:work:wise-vat", "fyi"],
    ]);
    expect(ranked.inbox[0]?.appliedRule).toEqual({
      id: "rule:sender:stripe",
      label: "Always Now for Stripe",
      scope: "sender",
      tier: "now",
    });
    expect(ranked.inbox[1]).toMatchObject({
      appliedRule: null,
      overridden: true,
      predictedTier: "now",
    });
    expect(
      ranked.archived.map((incident) => [incident.id, incident.archiveReason])
    ).toEqual([["mail:work:news", "rule"]]);
    expect(ranked.clearedCount).toBe(0);
  });

  it("hides archived, done, and deferred incidents but keeps failed archives loud", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({ thread_id: "archived" }),
          inboxItem({ thread_id: "done" }),
          inboxItem({ thread_id: "later" }),
          inboxItem({ thread_id: "expired" }),
          inboxItem({ thread_id: "failed" }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [
          mark({ itemId: "mail:work:archived" }),
          mark({ itemId: "mail:work:done", kind: "done" }),
          mark({
            deferUntil: "2026-12-02T07:00:00.000Z",
            itemId: "mail:work:later",
            kind: "defer",
          }),
          mark({
            deferUntil: "2026-12-01T07:00:00.000Z",
            itemId: "mail:work:expired",
            kind: "defer",
          }),
          mark({
            itemId: "mail:work:failed",
            syncError: "rejected",
            syncState: "failed",
          }),
        ],
      },
    });

    expect(ranked.inbox.map((incident) => incident.id)).toEqual([
      "mail:work:expired",
      "mail:work:failed",
    ]);
    expect(
      ranked.deferred.map((incident) => [incident.id, incident.deferUntil])
    ).toEqual([["mail:work:later", "2026-12-02T07:00:00.000Z"]]);
    expect(
      ranked.archived.map((incident) => [incident.id, incident.archiveReason])
    ).toEqual([
      ["mail:work:archived", "archived"],
      ["mail:work:done", "done"],
    ]);
    expect(ranked.failedArchives.map((entry) => entry.itemId)).toEqual([
      "mail:work:failed",
    ]);
  });

  it("resurfaces an archived incident when a newer message arrives", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({
            last_message_at: "2026-12-01T09:00:00.000Z",
            thread_id: "fresh",
          }),
          inboxItem({
            last_message_at: "2026-12-01T08:00:00.000Z",
            thread_id: "quiet",
          }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [
          mark({ itemId: "mail:work:fresh" }),
          mark({ itemId: "mail:work:quiet" }),
        ],
      },
    });

    expect(ranked.inbox.map((incident) => incident.id)).toEqual([
      "mail:work:fresh",
    ]);
    expect(
      ranked.archived.map((incident) => [incident.id, incident.archiveReason])
    ).toEqual([["mail:work:quiet", "archived"]]);
  });

  it("compares the message and mark instants across ISO formats", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({
            last_message_at: "2026-12-01T03:00:00-05:00",
            thread_id: "same-instant",
          }),
          inboxItem({
            last_message_at: "2026-12-01T08:00:00.001Z",
            thread_id: "one-ms-later",
          }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [
          mark({ itemId: "mail:work:same-instant" }),
          mark({ itemId: "mail:work:one-ms-later" }),
        ],
      },
    });

    expect(ranked.inbox.map((incident) => incident.id)).toEqual([
      "mail:work:one-ms-later",
    ]);
    expect(ranked.archived.map((incident) => incident.id)).toEqual([
      "mail:work:same-instant",
    ]);
  });

  it("resurfaces a done incident once a newer message arrives", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({
            last_message_at: "2026-12-01T09:00:00.000Z",
            thread_id: "done-fresh",
          }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [mark({ itemId: "mail:work:done-fresh", kind: "done" })],
      },
    });

    expect(ranked.inbox.map((incident) => incident.id)).toEqual([
      "mail:work:done-fresh",
    ]);
    expect(ranked.archived).toEqual([]);
  });

  it("hides the incident again when a later archive is saved", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({
            last_message_at: "2026-12-01T09:00:00.000Z",
            thread_id: "rearchived",
          }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [
          mark({
            itemId: "mail:work:rearchived",
            updatedAt: "2026-12-01T09:30:00.000Z",
          }),
        ],
      },
    });

    expect(ranked.inbox).toEqual([]);
    expect(
      ranked.archived.map((incident) => [incident.id, incident.archiveReason])
    ).toEqual([["mail:work:rearchived", "archived"]]);
  });

  it("keeps noise and muted senders archived on newer messages", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({
            last_message_at: "2026-12-01T09:00:00.000Z",
            thread_id: "muted",
          }),
          inboxItem({
            from: "Newsletter",
            judgement: { ...inboxItem().judgement, noise: 0.9 },
            last_message_at: "2026-12-01T09:00:00.000Z",
            thread_id: "noisy",
          }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [
          mark({ itemId: "mail:work:muted" }),
          mark({ itemId: "mail:work:noisy" }),
        ],
      },
      feedback: {
        ...emptyFeedback,
        rules: [
          rule({
            id: "rule:sender:stripe-mute",
            label: "Always mute Stripe",
            tier: "noise",
          }),
        ],
      },
    });

    expect(ranked.inbox).toEqual([]);
    expect(
      ranked.archived.map((incident) => [incident.id, incident.archiveReason])
    ).toEqual([
      ["mail:work:muted", "rule"],
      ["mail:work:noisy", "noise"],
    ]);
  });

  it("keeps an archive hidden without a usable incident timestamp", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({ last_message_at: "", thread_id: "empty" }),
          inboxItem({ last_message_at: "not-a-date", thread_id: "garbage" }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [
          mark({ itemId: "mail:work:empty" }),
          mark({ itemId: "mail:work:garbage" }),
        ],
      },
    });

    expect(ranked.inbox).toEqual([]);
    expect(ranked.archived).toHaveLength(2);
  });

  it("keeps a deferred incident deferred on newer messages", () => {
    const ranked = merge({
      batch: batch({
        items: [
          inboxItem({
            last_message_at: "2026-12-01T09:00:00.000Z",
            thread_id: "later",
          }),
        ],
      }),
      brief: {
        ...emptyBrief,
        marks: [
          mark({
            deferUntil: "2026-12-02T07:00:00.000Z",
            itemId: "mail:work:later",
            kind: "defer",
          }),
        ],
      },
    });

    expect(ranked.inbox).toEqual([]);
    expect(
      ranked.deferred.map((incident) => [incident.id, incident.deferUntil])
    ).toEqual([["mail:work:later", "2026-12-02T07:00:00.000Z"]]);
  });

  it("sorts by tier, then score, then the newest incident", () => {
    const incidents: readonly Pick<
      Incident,
      "id" | "occurredAt" | "score" | "tier"
    >[] = [
      {
        id: "c",
        occurredAt: "2026-12-01T05:00:00.000Z",
        score: 50,
        tier: "soon",
      },
      {
        id: "b",
        occurredAt: "2026-12-01T06:00:00.000Z",
        score: 50,
        tier: "soon",
      },
      {
        id: "a",
        occurredAt: "2026-12-01T01:00:00.000Z",
        score: 10,
        tier: "now",
      },
      {
        id: "d",
        occurredAt: "2026-12-01T07:00:00.000Z",
        score: 90,
        tier: "soon",
      },
    ];

    expect(
      incidents.toSorted(compareIncidents).map((incident) => incident.id)
    ).toEqual(["a", "d", "b", "c"]);
  });
});

describe("incident message text", () => {
  const mattDm = inboxItem({
    from: "Matt",
    full: [
      {
        f: "Matt",
        t: "2026-12-02T02:04:00.000Z",
        x: "Can you send the signed contract today?",
      },
      {
        f: "Matt",
        t: "2026-12-02T02:01:00.000Z",
        x: "Hey, quick one",
      },
    ],
    source: "whatsapp",
    subject: "Matt",
    text: null,
    thread_id: "matt-dm",
  });

  it.effect("fills the thread and body from an item's own messages", () =>
    Effect.sync(() => {
      const ranked = merge({ batch: batch({ items: [mattDm] }) });
      const [matt] = ranked.inbox;

      expect(matt?.messages).toEqual([
        {
          sender: "Matt",
          sentAt: "2026-12-02T02:01:00.000Z",
          text: "Hey, quick one",
        },
        {
          sender: "Matt",
          sentAt: "2026-12-02T02:04:00.000Z",
          text: "Can you send the signed contract today?",
        },
      ]);
      expect(matt?.body).toBe("Can you send the signed contract today?");
    })
  );

  it.effect("prefers the item's trimmed text for the body", () =>
    Effect.sync(() => {
      const ranked = merge({
        batch: batch({
          items: [
            inboxItem({
              text: "  Payout lands Friday.  ",
              thread_id: "stripe-text",
            }),
          ],
        }),
      });

      const [stripe] = ranked.inbox;

      expect(stripe?.body).toBe("Payout lands Friday.");
      expect(stripe?.messages.map((message) => message.text)).toEqual([
        "  Payout lands Friday.  ",
      ]);
    })
  );

  it.effect("falls back to the matching item when a topic has no text", () =>
    Effect.sync(() => {
      const ranked = merge({
        batch: batch({
          items: [mattDm],
          topics: [
            topic({
              from: "Matt",
              source: "whatsapp",
              subject: "Matt",
              thread_id: "matt-dm",
              why: "person waiting",
            }),
          ],
        }),
      });

      expect(ranked.inbox.map((incident) => incident.id)).toEqual([
        "whatsapp:work:matt-dm",
      ]);
      expect(ranked.inbox[0]?.body).toBe(
        "Can you send the signed contract today?"
      );
      expect(ranked.inbox[0]?.messages).toHaveLength(2);
    })
  );

  it.effect("still decodes and merges a stored batch without text", () =>
    Effect.gen(function* decodesOldBatch() {
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(InboxDataSchema)
      )(JSON.stringify(batch({ items: [inboxItem()] })));

      const ranked = merge({ batch: decoded });

      expect(decoded.items[0]).not.toHaveProperty("text");
      expect(decoded.items[0]).not.toHaveProperty("full");
      expect(ranked.inbox[0]).toMatchObject({
        body: "",
        messages: [],
        sender: "Stripe",
      });
    })
  );
});

const firstOf = (overrides: Partial<Topic>) =>
  merge({ batch: batch({ topics: [topic(overrides)] }) }).inbox[0];

describe("topic summaries and titles", () => {
  const summary = {
    due: "2026-12-02",
    new: "Ben shared the numbers",
    next_action: "Approve the budget",
    people: [],
    sources: [],
    what: "Budget sign-off is open",
    who_waits: "Eirini",
    why_now: "Eirini is blocked until you approve",
  };

  it("maps the topic summary to a headline and bullets", () => {
    expect(firstOf({ summary })?.summary).toEqual({
      bullets: [
        "Budget sign-off is open",
        "Ben shared the numbers",
        "Approve the budget",
      ],
      due: "2026-12-02",
      headline: "Eirini is blocked until you approve",
      whoWaits: "Eirini",
    });
  });

  it("drops empty and repeated summary lines", () => {
    expect(
      firstOf({
        summary: {
          ...summary,
          due: "",
          new: "Approve the budget",
          who_waits: " ",
          why_now: "",
        },
      })?.summary
    ).toEqual({
      bullets: ["Approve the budget"],
      due: null,
      headline: "Budget sign-off is open",
      whoWaits: null,
    });
  });

  it("has no summary when the topic carries none or an empty one", () => {
    expect(firstOf({})?.summary).toBeNull();
    expect(
      firstOf({
        summary: {
          ...summary,
          new: "",
          next_action: "",
          what: "",
          why_now: "",
        },
      })?.summary
    ).toBeNull();
  });

  it("promotes the case title over a Slack or WhatsApp conversation name", () => {
    expect(
      firstOf({
        case: "Meta & Google Stand-up",
        source: "slack",
        subject: "#team-hearts",
      })
    ).toMatchObject({
      channel: "#team-hearts",
      headline: "Meta & Google Stand-up",
    });
    expect(
      firstOf({
        case: "Signed contract",
        source: "whatsapp",
        subject: "Matt",
      })
    ).toMatchObject({ channel: "Matt", headline: "Signed contract" });
  });

  it("keeps the subject as headline for mail and untitled conversations", () => {
    expect(firstOf({ case: "VAT" })).toMatchObject({
      channel: "VAT",
      headline: "VAT payment failed",
    });
    expect(firstOf({ source: "slack", subject: "#ops" })).toMatchObject({
      channel: null,
      headline: "#ops",
    });
  });
});

describe("project badges", () => {
  const icon = "data:image/svg+xml;base64,PHN2Zy8+";

  const projectsOf = (overrides: Partial<InboxData>) =>
    merge({ batch: batch(overrides) }).inbox.map(
      (incident) => incident.project
    );

  it("reads the project from the topic tag before the account", () => {
    expect(
      projectsOf({
        account_tags: { work: "Beta" },
        tag_badges: { ACME: { bg: " #112233 ", fg: "#fff", icon } },
        topics: [topic({ tag: "Acme" })],
      })
    ).toEqual([{ bg: "#112233", fg: "#fff", icon, label: "Acme" }]);
  });

  it("falls back to the account for an Other topic and a plain item", () => {
    const beta = { bg: null, fg: null, icon: null, label: "Beta" };

    expect(
      projectsOf({
        account_tags: { "Alex@Acme.example": "Beta" },
        items: [inboxItem({ account: "alex@acme.example" })],
        topics: [topic({ account: "ALEX@acme.example", tag: "Other" })],
      })
    ).toEqual([beta, beta]);
  });

  it("shows no project for Other, blank or unknown tags", () => {
    expect(
      projectsOf({
        account_tags: { work: "Other" },
        items: [inboxItem(), inboxItem({ account: "new", thread_id: "new" })],
        topics: [topic({ tag: " " })],
      })
    ).toEqual([null, null, null]);
    expect(projectsOf({ topics: [topic({ tag: "Other" })] })).toEqual([null]);
  });

  it("drops icons that are not inline images and colors that are not hex", () => {
    const unsafe = [
      "https://acme.example/logo.png",
      "data:text/html;base64,PHN2Zy8+",
      "data:image/svg+xml,<svg/>",
    ];

    for (const candidate of unsafe) {
      expect(
        projectsOf({
          tag_badges: {
            Acme: { bg: "red", fg: "url(x)", icon: candidate },
          },
          topics: [topic({ tag: "Acme" })],
        })
      ).toEqual([{ bg: null, fg: null, icon: null, label: "Acme" }]);
    }
  });

  it("has no project on brief items", () => {
    expect(
      merge({ brief: { ...emptyBrief, items: [briefItem()] } }).inbox[0]
        ?.project
    ).toBeNull();
  });

  it.effect("keeps badge settings when a stored batch is decoded", () =>
    Effect.gen(function* decodes() {
      const stored = batch({
        account_tags: { work: "Acme" },
        tag_badges: { Acme: { icon } },
      });

      const decoded = yield* Schema.decodeEffect(
        Schema.fromJsonString(InboxDataSchema)
      )(JSON.stringify(stored));

      expect(decoded).toEqual(stored);
    })
  );
});

const slackMember = (
  subject: string,
  thread: string,
  messages: readonly { f: string; t: string; x: string }[]
): TopicMember =>
  member({
    from: messages[0]?.f ?? "",
    full: [...messages],
    source: "slack",
    subject,
    thread_id: thread,
    url: `https://slack.example.invalid/${thread}`,
  });

const threadOf = (topics: readonly Topic[]) =>
  merge({ batch: batch({ topics: [...topics] }) }).inbox[0]?.messages ?? [];

describe("case threads", () => {
  it.effect(
    "labels each message with its channel on a multi-channel case",
    () =>
      Effect.sync(() => {
        const messages = threadOf([
          topic({
            members: [
              slackMember("#cro", "cro-1", [
                { f: "Anna", t: "2026-12-01T06:10:00.000Z", x: "B won" },
              ]),
              slackMember("#team-hearts", "hearts-1", [
                { f: "Ben", t: "2026-12-01T06:20:00.000Z", x: "Ship B" },
              ]),
              member({
                from: "Wise",
                last_message_at: "2026-12-01T06:30:00.000Z",
                subject:
                  "Your VAT payment failed and needs a retry before the cut-off",
                text: "Retry today",
              }),
            ],
          }),
        ]);

        expect(messages).toEqual([
          {
            context: "#cro",
            sender: "Anna",
            sentAt: "2026-12-01T06:10:00.000Z",
            text: "B won",
          },
          {
            context: "#team-hearts",
            sender: "Ben",
            sentAt: "2026-12-01T06:20:00.000Z",
            text: "Ship B",
          },
          {
            context: "Mail · Your VAT payment failed and needs a…",
            sender: "Wise",
            sentAt: "2026-12-01T06:30:00.000Z",
            text: "Retry today",
          },
        ]);
      })
  );

  it.effect("leaves a single-channel thread unlabelled", () =>
    Effect.sync(() => {
      const messages = threadOf([
        topic({
          members: [
            slackMember("#cro", "cro-1", [
              { f: "Anna", t: "2026-12-01T06:10:00.000Z", x: "B won" },
              { f: "Ben", t: "2026-12-01T06:20:00.000Z", x: "Ship B" },
            ]),
            slackMember("#cro", "cro-2", [
              { f: "Cleo", t: "2026-12-01T06:30:00.000Z", x: "Agreed" },
            ]),
          ],
        }),
      ]);

      expect(messages.map((message) => message.text)).toEqual([
        "B won",
        "Ship B",
        "Agreed",
      ]);

      for (const message of messages) {
        expect(message).not.toHaveProperty("context");
      }
    })
  );

  it.effect("drops a todo copy of a Slack message from the same second", () =>
    Effect.sync(() => {
      const messages = threadOf([
        topic({
          members: [
            member({
              from: "Valentin",
              last_message_at: "2026-12-01T06:10:00.000Z",
              source: "todo",
              subject: "Follow up on CRO",
              text: "follow up",
              thread_id: "todo-1",
            }),
            slackMember("#cro", "cro-1", [
              {
                f: "Anna",
                t: "2026-12-01T06:10:00.450Z",
                x: "Can you follow up on the checkout test?",
              },
              { f: "Ben", t: "2026-12-01T06:20:00.000Z", x: "On it" },
            ]),
          ],
        }),
      ]);

      expect(messages).toEqual([
        {
          sender: "Anna",
          sentAt: "2026-12-01T06:10:00.450Z",
          text: "Can you follow up on the checkout test?",
        },
        { sender: "Ben", sentAt: "2026-12-01T06:20:00.000Z", text: "On it" },
      ]);
      expect(messages[0]).not.toHaveProperty("context");
    })
  );

  it.effect("keeps one copy of the same text sent in the same second", () =>
    Effect.sync(() => {
      const messages = threadOf([
        topic({
          members: [
            slackMember("#cro", "cro-1", [
              { f: "Anna", t: "2026-12-01T06:10:00.100Z", x: "B  won" },
            ]),
            slackMember("#team-hearts", "hearts-1", [
              { f: "Anna", t: "2026-12-01T06:10:00.900Z", x: "b won " },
              { f: "Ben", t: "2026-12-01T06:20:00.000Z", x: "Ship B" },
            ]),
          ],
        }),
      ]);

      expect(
        messages.map((message) => [message.context, message.text])
      ).toEqual([
        ["#cro", "B  won"],
        ["#team-hearts", "Ship B"],
      ]);
    })
  );
});

const briefWith = (items: readonly BriefItem[]): BriefSnapshot => ({
  ...emptyBrief,
  items: [...items],
});

const numberOf = (ranked: RankedInbox) =>
  ranked.inbox.map((incident) => [incident.id, incident.incidentNumber]);

describe("incident numbers", () => {
  const older = briefItem({
    id: "mail:older",
    occurredAt: "2026-12-01T05:00:00.000Z",
    position: 3,
  });

  const newer = briefItem({
    id: "mail:newer",
    occurredAt: "2026-12-01T07:00:00.000Z",
    position: 0,
  });

  it("asks for numbers oldest first, once per item", () => {
    expect(
      incidentNumberCandidates({
        batch: null,
        brief: briefWith([newer, older, newer]),
      })
    ).toEqual(["mail:older", "mail:newer"]);
  });

  it("keeps each saved number when the rank changes", () => {
    const incidentNumbers = new Map([
      ["mail:older", 41],
      ["mail:newer", 42],
    ]);

    const first = merge({ brief: briefWith([newer, older]), incidentNumbers });

    const reranked = merge({
      brief: briefWith([
        { ...newer, position: 5 },
        { ...older, position: 0 },
      ]),
      incidentNumbers,
    });

    expect(numberOf(first)).toEqual([
      ["mail:newer", "INC-42"],
      ["mail:older", "INC-41"],
    ]);
    expect(numberOf(reranked)).toEqual([
      ["mail:older", "INC-41"],
      ["mail:newer", "INC-42"],
    ]);
  });

  it("numbers by age when no saved numbers are given", () => {
    expect(numberOf(merge({ brief: briefWith([newer, older]) }))).toEqual([
      ["mail:newer", "INC-2"],
      ["mail:older", "INC-1"],
    ]);
  });

  it("formats a saved number as INC-N", () => {
    expect(formatIncidentNumber(7)).toBe("INC-7");
  });
});

const memoryFeedback = Layer.effect(
  InboxFeedbackPort,
  Effect.gen(function* buildMemoryFeedback() {
    const state = yield* Ref.make(emptyFeedback);

    return InboxFeedbackPort.of({
      clearTier: (itemId) =>
        Ref.update(state, (current) => ({
          ...current,
          overrides: current.overrides.filter(
            (entry) => entry.itemId !== itemId
          ),
        })),
      deleteRule: () => Effect.succeed(false),
      ensureIncidentNumbers: (itemIds) =>
        Effect.succeed(
          new Map(itemIds.map((itemId, index) => [itemId, index + 1]))
        ),
      getFeedback: Ref.get(state),
      recordTier: (change) =>
        Ref.update(state, (current) => ({
          corrections: [change.correction, ...current.corrections],
          overrides: [change.override],
          rules: change.rule === null ? current.rules : [change.rule],
        })),
    });
  })
);

describe("setIncidentTier", () => {
  const input = {
    account: "work",
    headline: "VAT payment failed",
    itemId: "mail:work:wise-vat",
    previousTier: "now",
    sender: "Wise",
    source: "mail",
  } satisfies Omit<SetIncidentTierInput, "tier">;

  it.effect(
    "records an override, a sender rule, and a correction, then undoes",
    () =>
      Effect.gen(function* records() {
        const result = yield* setIncidentTier.handler({
          ...input,
          ruleScope: "sender",
          tier: "noise",
        });

        const port = yield* InboxFeedbackPort;
        const saved = yield* port.getFeedback;

        expect(result.rule).toMatchObject({
          id: "rule:sender:wise",
          label: "Always mute Wise",
          matchKey: "sender:wise",
          tier: "noise",
        });
        expect(
          saved.overrides.map((entry) => [entry.itemId, entry.tier])
        ).toEqual([["mail:work:wise-vat", "noise"]]);
        expect(saved.corrections[0]).toMatchObject({
          chosenTier: "noise",
          predictedTier: "now",
          ruleId: "rule:sender:wise",
        });

        const undone = yield* setIncidentTier.handler({
          ...input,
          tier: "undo",
        });

        expect(undone).toEqual({
          itemId: input.itemId,
          rule: null,
          tier: null,
        });
        expect((yield* port.getFeedback).overrides).toEqual([]);
      }).pipe(Effect.provide(memoryFeedback))
  );

  it.effect("refuses a permanent rule for an empty sender", () =>
    Effect.gen(function* refuses() {
      const failure = yield* Effect.flip(
        setIncidentTier.handler({
          ...input,
          ruleScope: "sender",
          sender: "  ",
          tier: "noise",
        })
      );

      expect(failure.code).toBe("invalid_rule");
    }).pipe(Effect.provide(memoryFeedback))
  );
});
