import { describe, expect, it } from "@effect/vitest";
import { toHttpApi } from "@triage-web/capability";
import { Effect, FileSystem, Layer, Path, Ref, Schema } from "effect";
import { Etag, HttpPlatform } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";

import {
  briefCapabilities,
  getCurrentBrief,
  listQueuedArchives,
  markBriefItem,
  publishBrief,
  recordArchiveSync,
  upsertBriefClients,
} from "../src/brief/capabilities.js";
import { hasNewerActivity, mergeBriefView } from "../src/brief/merge.js";
import type { MergeBriefViewInput } from "../src/brief/merge.js";
import { BriefError, BriefSnapshotSchema } from "../src/brief/model.js";
import type {
  BriefClient,
  BriefItem,
  BriefMark,
  BriefRun,
  BriefSnapshot,
} from "../src/brief/model.js";
import { BriefPort } from "../src/brief/port.js";
import type { BriefPortService } from "../src/brief/port.js";

const nowIso = "2026-12-01T08:00:00.000Z";

const nowMillis = Date.parse(nowIso);

const laterIso = "2026-12-01T08:01:00.000Z";

const laterMillis = Date.parse(laterIso);

const TestServices = Layer.mergeAll(
  Path.layer,
  Etag.layerWeak,
  HttpPlatform.layer
).pipe(Layer.provideMerge(FileSystem.layerNoop({})));

const run: BriefRun = {
  clearedCount: 2,
  clearedSummary: "Two newsletters cleared",
  id: "run-1",
  publishedAt: "2026-12-01T07:00:00.000Z",
  slot: "morning",
  sources: [
    {
      account: "work",
      count: 3,
      reason: null,
      source: "mail",
      status: "ok",
    },
  ],
  windowEnd: "2026-12-01T07:00:00.000Z",
  windowStart: "2026-11-30T19:00:00.000Z",
};

const item = (overrides: Partial<BriefItem> = {}): BriefItem => ({
  account: "work",
  badge: null,
  clientSlug: null,
  detail: "detail",
  headline: "headline",
  id: "mail:item-1",
  occurredAt: "2026-11-30T21:00:00.000Z",
  position: 0,
  section: "act_now",
  source: "mail",
  url: null,
  ...overrides,
});

const mark = (overrides: Partial<BriefMark> = {}): BriefMark => ({
  account: null,
  deferUntil: null,
  itemId: "mail:item-1",
  kind: "done",
  syncError: null,
  syncState: "synced",
  updatedAt: nowIso,
  ...overrides,
});

const client = (overrides: Partial<BriefClient> = {}): BriefClient => ({
  checkedSummary: "All clear",
  name: "Acme",
  position: 0,
  slug: "acme",
  ...overrides,
});

const emptySnapshot: BriefSnapshot = {
  clients: [],
  items: [],
  marks: [],
  run: null,
};

const view = (overrides: Partial<MergeBriefViewInput> = {}) =>
  mergeBriefView({
    clients: [],
    items: [],
    marks: [],
    nowIso,
    run,
    ...overrides,
  });

const positionsOf = (items: readonly BriefItem[]) =>
  items.map((entry) => entry.position);

describe("mergeBriefView", () => {
  it("caps act_now at five items and reports the overflow", () => {
    const merged = view({
      items: Array.from({ length: 8 }, (_, index) =>
        item({ id: `mail:${index}`, position: index })
      ),
    });

    expect(positionsOf(merged.actNow)).toEqual([0, 1, 2, 3, 4]);
    expect(merged.actNowOverflow).toBe(3);
  });

  it("orders every section by position", () => {
    const merged = view({
      items: [
        item({ id: "mail:b", position: 5, section: "needs_reply" }),
        item({ id: "mail:a", position: 1, section: "needs_reply" }),
        item({ id: "mail:c", position: 9, section: "schedule" }),
      ],
    });

    expect(merged.needsReply.map((entry) => entry.id)).toEqual([
      "mail:a",
      "mail:b",
    ]);
    expect(merged.schedule.map((entry) => entry.id)).toEqual(["mail:c"]);
  });

  it("hides done items, future defers, and archives that synced", () => {
    const merged = view({
      items: [
        item({ id: "mail:done", position: 0 }),
        item({ id: "mail:deferred-future", position: 1 }),
        item({ id: "mail:deferred-past", position: 2 }),
        item({ id: "mail:archived", position: 3 }),
        item({ id: "mail:kept", position: 4 }),
      ],
      marks: [
        mark({ itemId: "mail:done", kind: "done" }),
        mark({
          deferUntil: "2026-12-02T08:00:00.000Z",
          itemId: "mail:deferred-future",
          kind: "defer",
          syncState: "queued",
        }),
        mark({
          deferUntil: "2026-11-30T08:00:00.000Z",
          itemId: "mail:deferred-past",
          kind: "defer",
          syncState: "queued",
        }),
        mark({ itemId: "mail:archived", kind: "archive", syncState: "synced" }),
      ],
    });

    expect(merged.actNow.map((entry) => entry.id)).toEqual([
      "mail:deferred-past",
      "mail:kept",
    ]);
  });

  it("keeps a failed archive visible and lists it loudly", () => {
    const merged = view({
      items: [item({ id: "mail:archived", position: 0 })],
      marks: [
        mark({
          itemId: "mail:archived",
          kind: "archive",
          syncError: "mail_archive_failed",
          syncState: "failed",
        }),
      ],
    });

    expect(merged.actNow.map((entry) => entry.id)).toEqual(["mail:archived"]);
    expect(merged.failedArchives.map((entry) => entry.itemId)).toEqual([
      "mail:archived",
    ]);
  });

  it("lists every configured client in position order, even when empty", () => {
    const merged = view({
      clients: [client({ name: "Beta", position: 1, slug: "beta" }), client()],
      items: [
        item({ clientSlug: "acme", id: "mail:a", section: "client" }),
        item({ clientSlug: "acme", id: "mail:b", section: "client" }),
      ],
    });

    expect(
      merged.clients.map((section) => [
        section.client.slug,
        section.items.length,
      ])
    ).toEqual([
      ["acme", 2],
      ["beta", 0],
    ]);
  });

  it("reports a failed source and the marks that are still active", () => {
    const merged = view({
      items: [item({ id: "mail:kept" })],
      marks: [
        mark({
          deferUntil: "2026-12-05T00:00:00.000Z",
          itemId: "mail:kept",
          kind: "defer",
          syncState: "queued",
        }),
        mark({ itemId: "mail:gone", kind: "done" }),
      ],
      run: {
        ...run,
        sources: [
          {
            account: "work",
            count: null,
            reason: "mail_auth_failed",
            source: "mail",
            status: "fail",
          },
        ],
      },
    });

    expect(merged.hasFailedSource).toBe(true);
    expect(merged.activeMarks.map((entry) => entry.itemId)).toEqual([
      "mail:kept",
    ]);
  });

  it("reports no failed source when every source answered", () => {
    expect(view().hasFailedSource).toBe(false);
    expect(view({ run: null }).hasFailedSource).toBe(false);
  });

  it("resurfaces an archived item once a newer message arrives", () => {
    const merged = view({
      items: [
        item({
          id: "mail:reshown",
          occurredAt: "2026-12-01T09:00:00.000Z",
          position: 0,
        }),
        item({
          id: "mail:still-archived",
          occurredAt: "2026-12-01T07:00:00.000Z",
          position: 1,
        }),
      ],
      marks: [
        mark({ itemId: "mail:reshown", kind: "archive", syncState: "synced" }),
        mark({
          itemId: "mail:still-archived",
          kind: "archive",
          syncState: "synced",
        }),
      ],
    });

    expect(merged.actNow.map((entry) => entry.id)).toEqual(["mail:reshown"]);
    expect(merged.activeMarks.map((entry) => entry.itemId)).toEqual([
      "mail:still-archived",
    ]);
  });

  it("resurfaces a done item once a newer message arrives", () => {
    const merged = view({
      items: [
        item({ id: "mail:done-newer", occurredAt: "2026-12-01T09:30:00Z" }),
      ],
      marks: [mark({ itemId: "mail:done-newer", kind: "done" })],
    });

    expect(merged.actNow.map((entry) => entry.id)).toEqual(["mail:done-newer"]);
    expect(merged.activeMarks).toEqual([]);
  });

  it("keeps hiding an archive saved after the newest message", () => {
    const merged = view({
      items: [
        item({ id: "mail:rearchived", occurredAt: "2026-12-01T09:30:00Z" }),
      ],
      marks: [
        mark({
          itemId: "mail:rearchived",
          kind: "archive",
          syncState: "synced",
          updatedAt: "2026-12-01T10:00:00.000Z",
        }),
      ],
    });

    expect(merged.actNow).toEqual([]);
    expect(merged.activeMarks.map((entry) => entry.itemId)).toEqual([
      "mail:rearchived",
    ]);
  });

  it("keeps an archive hidden without a usable item timestamp", () => {
    const merged = view({
      items: [
        item({ id: "mail:empty", occurredAt: "" }),
        item({ id: "mail:garbage", occurredAt: "not-a-date", position: 1 }),
      ],
      marks: [
        mark({ itemId: "mail:empty", kind: "archive", syncState: "synced" }),
        mark({ itemId: "mail:garbage", kind: "archive", syncState: "synced" }),
      ],
    });

    expect(merged.actNow).toEqual([]);
  });

  it("keeps a future defer hidden while a newer message arrives", () => {
    const merged = view({
      items: [
        item({ id: "mail:deferred", occurredAt: "2026-12-01T09:30:00.000Z" }),
      ],
      marks: [
        mark({
          deferUntil: "2026-12-02T08:00:00.000Z",
          itemId: "mail:deferred",
          kind: "defer",
          syncState: "queued",
        }),
      ],
    });

    expect(merged.actNow).toEqual([]);
    expect(merged.activeMarks.map((entry) => entry.itemId)).toEqual([
      "mail:deferred",
    ]);
  });
});

describe("hasNewerActivity", () => {
  it("compares instants across ISO formats and rejects bad stamps", () => {
    const markedAt = "2026-12-01T08:00:00.000Z";

    expect(hasNewerActivity("2026-12-01T09:00:00Z", markedAt)).toBe(true);
    expect(hasNewerActivity("2026-12-01T08:00:00.001Z", markedAt)).toBe(true);
    expect(hasNewerActivity("2026-12-01T03:00:00-05:00", markedAt)).toBe(false);
    expect(hasNewerActivity(markedAt, markedAt)).toBe(false);
    expect(hasNewerActivity("", markedAt)).toBe(false);
    expect(hasNewerActivity(markedAt, "")).toBe(false);
    expect(hasNewerActivity("not-a-date", "also-not-a-date")).toBe(false);
  });
});

const memoryPortLayer = Layer.effect(
  BriefPort,
  Effect.gen(function* buildMemoryPort() {
    const state = yield* Ref.make(emptySnapshot);

    const service: BriefPortService = {
      clearMark: (itemId) =>
        Ref.modify(state, (current) => [
          true,
          {
            ...current,
            marks: current.marks.filter((entry) => entry.itemId !== itemId),
          },
        ]),
      getLatest: Ref.get(state),
      listQueuedArchives: Ref.get(state).pipe(
        Effect.map((current) =>
          current.marks.filter(
            (entry) => entry.kind === "archive" && entry.syncState === "queued"
          )
        )
      ),
      publishRun: (nextRun, items) =>
        Ref.modify(state, (current) => [
          { itemCount: items.length, runId: nextRun.id },
          { ...current, items: [...items], run: nextRun },
        ]),
      recordArchiveSync: (sync) =>
        Ref.modify(state, (current) => {
          const existing = current.marks.find(
            (entry) =>
              entry.itemId === sync.itemId &&
              entry.kind === "archive" &&
              entry.syncState === "queued" &&
              (sync.expectedUpdatedAt === undefined ||
                entry.updatedAt === sync.expectedUpdatedAt)
          );

          return existing === undefined
            ? [false, current]
            : [
                true,
                {
                  ...current,
                  marks: current.marks.map((entry) =>
                    entry === existing
                      ? {
                          ...entry,
                          syncError: sync.syncError,
                          syncState: sync.syncState,
                          updatedAt: sync.updatedAt,
                        }
                      : entry
                  ),
                },
              ];
        }),
      setMark: (nextMark) =>
        Ref.update(state, (current) => ({
          ...current,
          marks: [
            ...current.marks.filter(
              (entry) => entry.itemId !== nextMark.itemId
            ),
            nextMark,
          ],
        })),
      upsertClients: (clients) =>
        Ref.update(state, (current) => ({
          ...current,
          clients: [...clients],
        })).pipe(Effect.as(clients.length)),
    };

    return BriefPort.of(service);
  })
);

const projection = toHttpApi("BriefApi", briefCapabilities);

const HandlersLayer = projection.layer.pipe(Layer.provide(memoryPortLayer));

const errorOf = <A, E>(effect: Effect.Effect<A, E, BriefPort>) =>
  Effect.flip(effect).pipe(Effect.provide(memoryPortLayer));

describe("brief capabilities", () => {
  it.effect("publishes a run and reads it back as the merged view", () =>
    Effect.gen(function* roundTrip() {
      const published = yield* publishBrief.handler({
        items: [item({ id: "mail:kept" })],
        run,
      });

      const current = yield* getCurrentBrief.handler({});

      expect(published).toEqual({ itemCount: 1, runId: "run-1" });
      expect(current.run?.id).toBe("run-1");
      expect(current.actNow.map((entry) => entry.id)).toEqual(["mail:kept"]);
    }).pipe(Effect.provide(memoryPortLayer))
  );

  it.effect("refuses a client item without a client slug", () =>
    Effect.gen(function* refuses() {
      const failure = yield* errorOf(
        publishBrief.handler({
          items: [item({ clientSlug: null, section: "client" })],
          run,
        })
      );

      expect(failure).toBeInstanceOf(BriefError);
      expect(failure.code).toBe("invalid_brief_item");
    })
  );

  it.effect("marks items done, deferred, and archived, then undoes", () =>
    Effect.gen(function* marks() {
      yield* TestClock.setTime(nowMillis);
      yield* publishBrief.handler({ items: [item({ id: "mail:kept" })], run });

      const done = yield* markBriefItem.handler({
        action: "done",
        itemId: "mail:kept",
      });

      const deferred = yield* markBriefItem.handler({
        action: "defer",
        deferUntil: "2026-12-05T00:00:00.000Z",
        itemId: "mail:kept",
      });

      const archived = yield* markBriefItem.handler({
        account: "work",
        action: "archive",
        itemId: "mail:kept",
      });

      const undone = yield* markBriefItem.handler({
        action: "undo",
        itemId: "mail:kept",
      });

      expect([done, deferred, archived, undone]).toEqual([
        { itemId: "mail:kept", mark: "done" },
        { itemId: "mail:kept", mark: "defer" },
        { itemId: "mail:kept", mark: "archive" },
        { itemId: "mail:kept", mark: null },
      ]);

      const current = yield* getCurrentBrief.handler({});

      expect(current.actNow).toHaveLength(1);
    }).pipe(Effect.provide(memoryPortLayer))
  );

  it.effect("archives every source and queues only mailbox archives", () =>
    Effect.gen(function* archivesEverySource() {
      yield* TestClock.setTime(nowMillis);
      yield* publishBrief.handler({
        items: [
          item({ id: "mail:queued" }),
          item({ id: "slack:local", position: 1, source: "slack" }),
          item({ id: "mail:no-account", position: 2 }),
        ],
        run,
      });

      const archived = [
        yield* markBriefItem.handler({
          account: "work",
          action: "archive",
          itemId: "mail:queued",
        }),
        yield* markBriefItem.handler({
          account: "yeo",
          action: "archive",
          itemId: "slack:local",
        }),
        yield* markBriefItem.handler({
          action: "archive",
          itemId: "mail:no-account",
        }),
      ];

      const current = yield* getCurrentBrief.handler({});

      expect(archived.map((entry) => entry.mark)).toEqual([
        "archive",
        "archive",
        "archive",
      ]);
      expect(current.actNow).toEqual([]);
      expect(
        current.activeMarks.map((entry) => [entry.itemId, entry.syncState])
      ).toEqual([
        ["mail:no-account", "synced"],
        ["mail:queued", "queued"],
        ["slack:local", "synced"],
      ]);
    }).pipe(Effect.provide(memoryPortLayer))
  );

  it.effect("records a mailbox archive sync with a trimmed error", () =>
    Effect.gen(function* recordsSync() {
      yield* TestClock.setTime(nowMillis);
      yield* publishBrief.handler({
        items: [
          item({ id: "mail:failed" }),
          item({ id: "mail:synced", position: 1 }),
        ],
        run,
      });

      for (const itemId of ["mail:failed", "mail:synced"]) {
        yield* markBriefItem.handler({
          account: "work",
          action: "archive",
          itemId,
        });
      }

      const queued = yield* listQueuedArchives.handler({});

      const results = [
        yield* recordArchiveSync.handler({
          itemId: "mail:failed",
          syncError: "  mailbox_timeout  ",
          syncState: "failed",
        }),
        yield* recordArchiveSync.handler({
          itemId: "mail:synced",
          syncError: "ignored",
          syncState: "synced",
        }),
        yield* recordArchiveSync.handler({
          itemId: "mail:missing",
          syncState: "synced",
        }),
      ];

      const current = yield* getCurrentBrief.handler({});

      expect(queued.marks.map((entry) => entry.itemId).toSorted()).toEqual([
        "mail:failed",
        "mail:synced",
      ]);
      expect(results).toEqual([
        { itemId: "mail:failed", updated: true },
        { itemId: "mail:synced", updated: true },
        { itemId: "mail:missing", updated: false },
      ]);
      expect(yield* listQueuedArchives.handler({})).toEqual({ marks: [] });
      expect(
        current.activeMarks.map((entry) => [
          entry.itemId,
          entry.syncState,
          entry.syncError,
        ])
      ).toEqual([["mail:synced", "synced", null]]);
      expect(
        current.failedArchives.map((entry) => [
          entry.itemId,
          entry.syncState,
          entry.syncError,
        ])
      ).toEqual([["mail:failed", "failed", "mailbox_timeout"]]);
      expect(current.actNow.map((entry) => entry.id)).toEqual(["mail:failed"]);
    }).pipe(Effect.provide(memoryPortLayer))
  );

  it.effect("records a sync only for the archive attempt it names", () =>
    Effect.gen(function* attemptToken() {
      yield* TestClock.setTime(nowMillis);
      yield* publishBrief.handler({ items: [item({ id: "mail:race" })], run });
      yield* markBriefItem.handler({
        account: "work",
        action: "archive",
        itemId: "mail:race",
      });

      expect(yield* listQueuedArchives.handler({})).toEqual({
        marks: [
          expect.objectContaining({ itemId: "mail:race", updatedAt: nowIso }),
        ],
      });

      yield* TestClock.setTime(laterMillis);
      yield* markBriefItem.handler({ action: "undo", itemId: "mail:race" });
      yield* markBriefItem.handler({
        account: "work",
        action: "archive",
        itemId: "mail:race",
      });

      const stale = yield* recordArchiveSync.handler({
        expectedUpdatedAt: nowIso,
        itemId: "mail:race",
        syncState: "synced",
      });

      const queuedAfterStale = yield* listQueuedArchives.handler({});

      const current = yield* recordArchiveSync.handler({
        expectedUpdatedAt: laterIso,
        itemId: "mail:race",
        syncState: "synced",
      });

      expect(stale).toEqual({ itemId: "mail:race", updated: false });
      expect(queuedAfterStale).toEqual({
        marks: [
          expect.objectContaining({
            itemId: "mail:race",
            syncState: "queued",
            updatedAt: laterIso,
          }),
        ],
      });
      expect(current).toEqual({ itemId: "mail:race", updated: true });
      expect(yield* listQueuedArchives.handler({})).toEqual({ marks: [] });
    }).pipe(Effect.provide(memoryPortLayer))
  );

  it.effect("records a sync for a queued archive without a token", () =>
    Effect.gen(function* untokened() {
      yield* TestClock.setTime(nowMillis);
      yield* publishBrief.handler({
        items: [item({ id: "mail:legacy" })],
        run,
      });
      yield* markBriefItem.handler({
        account: "work",
        action: "archive",
        itemId: "mail:legacy",
      });

      const synced = yield* recordArchiveSync.handler({
        itemId: "mail:legacy",
        syncState: "synced",
      });

      expect(synced).toEqual({ itemId: "mail:legacy", updated: true });
      expect(yield* listQueuedArchives.handler({})).toEqual({ marks: [] });
    }).pipe(Effect.provide(memoryPortLayer))
  );

  it.effect("refuses a defer without a date", () =>
    Effect.gen(function* refuses() {
      const failure = yield* errorOf(
        markBriefItem.handler({ action: "defer", itemId: "mail:item-1" })
      );

      expect(failure.code).toBe("invalid_mark");
    })
  );

  it.effect("upserts clients and reports how many it wrote", () =>
    Effect.gen(function* upserts() {
      const written = yield* upsertBriefClients.handler({
        clients: [client()],
      });

      const current = yield* getCurrentBrief.handler({});

      expect(written).toEqual({ count: 1 });
      expect(current.clients.map((section) => section.client.slug)).toEqual([
        "acme",
      ]);
    }).pipe(Effect.provide(memoryPortLayer))
  );

  it("declares one annotation per capability", () => {
    expect(
      Object.fromEntries(
        briefCapabilities.map((capability) => [
          capability.contract.name,
          capability.contract.annotations,
        ])
      )
    ).toEqual({
      getCurrentBrief: {
        destructive: false,
        idempotent: true,
        openWorld: false,
        readOnly: true,
      },
      listQueuedArchives: {
        destructive: false,
        idempotent: true,
        openWorld: false,
        readOnly: true,
      },
      markBriefItem: {
        destructive: false,
        idempotent: true,
        openWorld: false,
        readOnly: false,
      },
      publishBrief: {
        destructive: false,
        idempotent: true,
        openWorld: false,
        readOnly: false,
      },
      recordArchiveSync: {
        destructive: false,
        idempotent: true,
        openWorld: false,
        readOnly: false,
      },
      upsertBriefClients: {
        destructive: false,
        idempotent: true,
        openWorld: false,
        readOnly: false,
      },
    });
  });

  it("projects every route at its own method and path", () => {
    const { paths } = projection.openApi();

    expect(
      Object.fromEntries(
        Object.entries(paths).map(([path, operations]) => [
          path,
          Object.keys(operations).toSorted(),
        ])
      )
    ).toEqual({
      "/brief/clients": ["post"],
      "/brief/current": ["get"],
      "/brief/mark": ["post"],
      "/brief/marks/queued": ["get"],
      "/brief/marks/sync": ["post"],
      "/brief/publish": ["post"],
    });
  });
});

describe("brief capabilities over HTTP", () => {
  it.layer(TestServices)("an in-process client", (test) => {
    test.effect("publishes and reads the current brief", () =>
      Effect.gen(function* overHttp() {
        const httpClient = yield* HttpApiTest.groups(projection.api, [
          "capabilities",
        ]).pipe(Effect.provide(HandlersLayer));

        const published = yield* httpClient.capabilities.publishBrief({
          payload: { items: [item({ id: "mail:kept" })], run },
        });

        const current = yield* httpClient.capabilities.getCurrentBrief({
          query: {},
        });

        expect(published).toEqual({ itemCount: 1, runId: "run-1" });
        expect(current.actNow.map((entry) => entry.id)).toEqual(["mail:kept"]);
      })
    );

    test.effect("answers a declared failure with its 422 status", () =>
      Effect.gen(function* failureStatus() {
        const httpClient = yield* HttpApiTest.groups(projection.api, [
          "capabilities",
        ]).pipe(Effect.provide(HandlersLayer));

        const response = yield* httpClient.capabilities.publishBrief({
          payload: {
            items: [item({ clientSlug: null, section: "client" })],
            run,
          },
          responseMode: "response-only",
        });

        expect(response.status).toBe(422);
      })
    );
  });
});

describe("brief snapshot schema", () => {
  it.effect("accepts an empty snapshot", () =>
    Effect.gen(function* decodes() {
      const decoded =
        yield* Schema.decodeEffect(BriefSnapshotSchema)(emptySnapshot);

      expect(decoded.run).toBeNull();
    })
  );
});
