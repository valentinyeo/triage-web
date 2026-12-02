import { expect, it } from "@effect/vitest";
import {
  BriefPort,
  InboxError,
  InboxStore,
  RankedInboxSchema,
} from "@triage-web/core";
import type { BriefItem, BriefSnapshot } from "@triage-web/core";
import { Effect, Layer, Ref, Schema } from "effect";

import { makeInboxHandler } from "../src/handler.js";
import { memoryFeedbackLayer } from "./memory-feedback.js";

const token = "safe-ranked-test-token";

const slackItem: BriefItem = {
  account: "yeo",
  badge: null,
  clientSlug: "acme",
  detail: "Asked for the deploy window",
  headline: "Jonas in #ops",
  id: "slack:jonas-ops",
  occurredAt: "2026-12-01T06:00:00.000Z",
  position: 0,
  section: "act_now",
  source: "slack",
  url: "https://slack.example.invalid/jonas-ops",
};

const snapshot: BriefSnapshot = {
  clients: [
    {
      checkedSummary: "Checked Slack",
      name: "Acme",
      position: 0,
      slug: "acme",
    },
  ],
  items: [slackItem],
  marks: [],
  run: {
    clearedCount: 3,
    clearedSummary: "3 newsletters",
    id: "run-1",
    publishedAt: "2026-12-01T07:00:00.000Z",
    slot: "morning",
    sources: [
      { account: "yeo", count: 1, reason: null, source: "slack", status: "ok" },
    ],
    windowEnd: "2026-12-01T07:00:00.000Z",
    windowStart: "2026-11-30T19:00:00.000Z",
  },
};

const noBatch = Effect.fail(new InboxError({ code: "storage" }));

const inboxLayer = Layer.succeed(InboxStore, {
  ingest: () => noBatch,
  snapshot: () => noBatch,
  sync: () => noBatch,
});

const briefLayer = Layer.effect(
  BriefPort,
  Effect.gen(function* memoryBrief() {
    const state = yield* Ref.make(snapshot);

    return BriefPort.of({
      clearMark: (itemId) =>
        Ref.update(state, (current) => ({
          ...current,
          marks: current.marks.filter((mark) => mark.itemId !== itemId),
        })).pipe(Effect.as(true)),
      getLatest: Ref.get(state),
      listQueuedArchives: Effect.succeed([]),
      publishRun: (run, items) =>
        Effect.succeed({ itemCount: items.length, runId: run.id }),
      recordArchiveSync: () => Effect.succeed(false),
      setMark: (mark) =>
        Ref.update(state, (current) => ({
          ...current,
          marks: [
            ...current.marks.filter((entry) => entry.itemId !== mark.itemId),
            mark,
          ],
        })),
      upsertClients: (clients) => Effect.succeed(clients.length),
    });
  })
);

const openHandler = Effect.acquireRelease(
  Effect.sync(() =>
    makeInboxHandler(
      Layer.mergeAll(inboxLayer, briefLayer, memoryFeedbackLayer),
      token
    )
  ),
  (web) => Effect.promise(web.dispose)
);

const request = (path: string, body?: string) => {
  const url = `https://example.invalid/api/${path}`;

  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };

  return body === undefined
    ? new Request(url, { headers })
    : new Request(url, { body, headers, method: "POST" });
};

it.effect(
  "ranks brief items, moves one to Noise for good, and archives Slack",
  () =>
    Effect.scoped(
      Effect.gen(function* rankedRoundTrip() {
        const web = yield* openHandler;

        const invoke = (path: string, body?: string) =>
          Effect.promise(() => web.handler(request(path, body))).pipe(
            Effect.flatMap((response) => {
              expect(response.status).toBe(200);

              return Effect.promise(() => response.json());
            })
          );

        const feed = () =>
          invoke("inbox/feed").pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(RankedInboxSchema))
          );

        const first = yield* feed();

        expect(
          first.inbox.map((incident) => [incident.id, incident.tier])
        ).toEqual([[slackItem.id, "now"]]);
        expect(first.inbox[0]?.sender).toBe("Acme");
        expect(first.inbox[0]?.incidentNumber).toBe("INC-1");
        expect(first.clearedCount).toBe(3);
        expect(first.updatedAt).toBe(snapshot.run?.publishedAt);

        const moved = yield* invoke(
          "inbox/tier",
          JSON.stringify({
            account: "yeo",
            headline: slackItem.headline,
            itemId: slackItem.id,
            previousTier: "now",
            ruleScope: "sender",
            sender: "Acme",
            source: "slack",
            tier: "noise",
          })
        );

        expect(moved).toMatchObject({
          itemId: slackItem.id,
          rule: { id: "rule:sender:acme", label: "Always mute Acme" },
          tier: "noise",
        });

        const muted = yield* feed();

        expect(muted.inbox).toEqual([]);
        expect(muted.archived[0]?.incidentNumber).toBe("INC-1");
        expect(muted.archived.map((incident) => incident.id)).toEqual([
          slackItem.id,
        ]);
        expect(muted.rules.map((rule) => rule.matchKey)).toEqual([
          "sender:acme",
        ]);
        expect(muted.recentCorrections).toHaveLength(1);

        expect(
          yield* invoke(
            "inbox/rule/delete",
            JSON.stringify({ ruleId: "rule:sender:acme" })
          )
        ).toEqual({ deleted: true, ruleId: "rule:sender:acme" });

        yield* invoke(
          "inbox/tier",
          JSON.stringify({
            account: "yeo",
            headline: slackItem.headline,
            itemId: slackItem.id,
            previousTier: "noise",
            sender: "Acme",
            source: "slack",
            tier: "undo",
          })
        );

        expect((yield* feed()).inbox.map((incident) => incident.id)).toEqual([
          slackItem.id,
        ]);

        expect(
          yield* invoke(
            "brief/mark",
            JSON.stringify({
              account: "yeo",
              action: "archive",
              itemId: slackItem.id,
            })
          )
        ).toEqual({ itemId: slackItem.id, mark: "archive" });

        const archived = yield* feed();

        expect(archived.inbox).toEqual([]);
        expect(archived.archived[0]?.archiveReason).toBe("archived");
      })
    )
);
