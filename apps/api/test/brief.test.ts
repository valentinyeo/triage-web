import { expect, it } from "@effect/vitest";
import {
  BriefMarkSchema,
  BriefPort,
  CurrentBriefViewSchema,
  InboxError,
  InboxStore,
} from "@triage-web/core";
import type {
  BriefClient,
  BriefItem,
  BriefMark,
  BriefRun,
  BriefSnapshot,
} from "@triage-web/core";
import { Effect, Layer, Ref, Schema } from "effect";

import { makeInboxHandler } from "../src/handler.js";
import { memoryFeedbackLayer } from "./memory-feedback.js";

const token = "safe-brief-test-token";

const run: BriefRun = {
  clearedCount: 2,
  clearedSummary: "Two newsletters cleared",
  id: "run-1",
  publishedAt: "2026-12-01T07:00:00.000Z",
  slot: "morning",
  sources: [
    { account: "work", count: 3, reason: null, source: "mail", status: "ok" },
  ],
  windowEnd: "2026-12-01T07:00:00.000Z",
  windowStart: "2026-11-30T19:00:00.000Z",
};

const item: BriefItem = {
  account: "work",
  badge: "Reply",
  clientSlug: null,
  detail: "Confirm the schedule",
  headline: "Reply to the client",
  id: "mail:item-1",
  occurredAt: "2026-11-30T21:00:00.000Z",
  position: 0,
  section: "act_now",
  source: "mail",
  url: "https://example.invalid/item-1",
};

const client: BriefClient = {
  checkedSummary: "All clear",
  name: "Acme",
  position: 0,
  slug: "acme",
};

const clientItem: BriefItem = {
  ...item,
  clientSlug: client.slug,
  id: "mail:client-1",
  position: 1,
  section: "client",
};

const unusedInbox = Effect.fail(new InboxError({ code: "storage" }));

const inboxLayer = Layer.succeed(InboxStore, {
  ingest: () => unusedInbox,
  snapshot: () => unusedInbox,
  sync: () => unusedInbox,
});

const mailboxArchive = (mark: BriefMark) =>
  mark.kind === "archive" &&
  mark.itemId.startsWith("mail:") &&
  (mark.account ?? "") !== "";

const lockedArchive = (mark: BriefMark) =>
  mailboxArchive(mark) && mark.syncState === "synced";

const queuedArchive = (mark: BriefMark) =>
  mailboxArchive(mark) && mark.syncState === "queued";

const oldestFirst = (left: BriefMark, right: BriefMark) => {
  const byTime = left.updatedAt.localeCompare(right.updatedAt);

  return byTime === 0 ? left.itemId.localeCompare(right.itemId) : byTime;
};

const briefLayer = Layer.effect(
  BriefPort,
  Effect.gen(function* memoryBrief() {
    const state = yield* Ref.make<BriefSnapshot>({
      clients: [],
      items: [],
      marks: [],
      run: null,
    });

    return BriefPort.of({
      clearMark: (itemId) =>
        Ref.modify(state, (snapshot) =>
          snapshot.marks.some(
            (mark) => mark.itemId === itemId && lockedArchive(mark)
          )
            ? [false, snapshot]
            : [
                true,
                {
                  ...snapshot,
                  marks: snapshot.marks.filter(
                    (mark) => mark.itemId !== itemId
                  ),
                },
              ]
        ),
      getLatest: Ref.get(state),
      listQueuedArchives: Ref.get(state).pipe(
        Effect.map((snapshot) =>
          snapshot.marks.filter(queuedArchive).toSorted(oldestFirst)
        )
      ),
      publishRun: (published, items) =>
        Ref.update(state, (snapshot) => ({
          ...snapshot,
          items,
          run: published,
        })).pipe(Effect.as({ itemCount: items.length, runId: published.id })),
      recordArchiveSync: (sync) =>
        Ref.modify(state, (snapshot) => {
          const existing = snapshot.marks.find(
            (mark) =>
              mark.itemId === sync.itemId &&
              mark.kind === "archive" &&
              mark.syncState === "queued" &&
              (sync.expectedUpdatedAt === undefined ||
                mark.updatedAt === sync.expectedUpdatedAt)
          );

          return existing === undefined
            ? [false, snapshot]
            : [
                true,
                {
                  ...snapshot,
                  marks: snapshot.marks.map((mark) =>
                    mark === existing
                      ? {
                          ...mark,
                          syncError: sync.syncError,
                          syncState: sync.syncState,
                          updatedAt: sync.updatedAt,
                        }
                      : mark
                  ),
                },
              ];
        }),
      setMark: (mark) =>
        Ref.update(state, (snapshot) => ({
          ...snapshot,
          marks: [
            ...snapshot.marks.filter((value) => value.itemId !== mark.itemId),
            mark,
          ],
        })),
      upsertClients: (clients) =>
        Ref.update(state, (snapshot) => ({
          ...snapshot,
          clients: [
            ...snapshot.clients.filter(
              (value) => !clients.some((entry) => entry.slug === value.slug)
            ),
            ...clients,
          ],
        })).pipe(Effect.as(clients.length)),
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

const request = (
  path: string,
  body?: string,
  authorization = `Bearer ${token}`
) => {
  const url = `https://example.invalid/api/brief/${path}`;

  const headers = { authorization, "content-type": "application/json" };

  return body === undefined
    ? new Request(url, { headers })
    : new Request(url, { body, headers, method: "POST" });
};

const readJson = (response: Response) => {
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");

  return Effect.promise(() => response.json());
};

const onlyValue = <A>(values: readonly A[]): A => {
  const [value, ...rest] = values;

  if (value === undefined || rest.length > 0) {
    throw new Error("expected exactly one value");
  }

  return value;
};

it.effect(
  "refuses unauthenticated brief reads and publishes before parsing",
  () =>
    Effect.scoped(
      Effect.gen(function* unauthorized() {
        const web = yield* openHandler;

        for (const authorization of ["", "Bearer wrong", "Basic wrong"]) {
          for (const input of [
            request("current", undefined, authorization),
            request("publish", "not json", authorization),
            request("marks/queued", undefined, authorization),
            request("marks/sync", "not json", authorization),
          ]) {
            const response = yield* Effect.promise(() => web.handler(input));

            expect(response.status).toBe(401);
            expect(response.headers.get("cache-control")).toBe("no-store");
            expect(yield* Effect.promise(() => response.json())).toEqual({
              code: "unauthorized",
            });
          }
        }
      })
    )
);

it.effect(
  "round-trips clients, publishes, marks and preserves marks on republish",
  () =>
    Effect.scoped(
      Effect.gen(function* roundTrip() {
        const web = yield* openHandler;

        const invoke = (path: string, body?: string) =>
          Effect.promise(() => web.handler(request(path, body))).pipe(
            Effect.flatMap(readJson)
          );

        const current = () =>
          invoke("current").pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(CurrentBriefViewSchema))
          );

        expect(yield* current()).toEqual({
          actNow: [],
          actNowOverflow: 0,
          activeMarks: [],
          clients: [],
          failedArchives: [],
          hasFailedSource: false,
          needsReply: [],
          run: null,
          schedule: [],
        });
        expect(
          yield* invoke("clients", JSON.stringify({ clients: [] }))
        ).toEqual({
          count: 0,
        });
        expect(
          yield* invoke("clients", JSON.stringify({ clients: [client] }))
        ).toEqual({
          count: 1,
        });

        const updatedClient = { ...client, checkedSummary: "One reply needed" };

        expect(
          yield* invoke("clients", JSON.stringify({ clients: [updatedClient] }))
        ).toEqual({ count: 1 });

        const payload = { items: [item, clientItem], run };

        expect(yield* invoke("publish", JSON.stringify(payload))).toEqual({
          itemCount: 2,
          runId: run.id,
        });
        expect(yield* current()).toEqual({
          actNow: [item],
          actNowOverflow: 0,
          activeMarks: [],
          clients: [{ client: updatedClient, items: [clientItem] }],
          failedArchives: [],
          hasFailedSource: false,
          needsReply: [],
          run,
          schedule: [],
        });

        const mark = (
          action: "done" | "undo" | "defer" | "archive",
          extra: Partial<Pick<BriefMark, "account" | "deferUntil">> = {}
        ) =>
          invoke("mark", JSON.stringify({ action, itemId: item.id, ...extra }));

        expect(yield* mark("done")).toEqual({ itemId: item.id, mark: "done" });

        const done = yield* current();

        expect(done.actNow).toEqual([]);
        expect(done.activeMarks).toEqual([
          expect.objectContaining({
            account: null,
            deferUntil: null,
            itemId: item.id,
            kind: "done",
            syncError: null,
            syncState: "synced",
          }),
        ]);
        expect(done.activeMarks[0]?.updatedAt).toEqual(expect.any(String));
        expect(yield* invoke("publish", JSON.stringify(payload))).toEqual({
          itemCount: 2,
          runId: run.id,
        });
        expect(yield* current()).toEqual(done);
        expect(yield* mark("undo")).toEqual({ itemId: item.id, mark: null });
        expect((yield* current()).actNow).toEqual([item]);
        expect((yield* current()).activeMarks).toEqual([]);

        const deferUntil = "9999-12-01T07:00:00.000Z";

        expect(yield* mark("defer", { deferUntil })).toEqual({
          itemId: item.id,
          mark: "defer",
        });

        const deferred = yield* current();

        expect(deferred.actNow).toEqual([]);
        expect(deferred.activeMarks).toEqual([
          expect.objectContaining({
            deferUntil,
            itemId: item.id,
            kind: "defer",
            syncState: "queued",
          }),
        ]);
        yield* invoke("publish", JSON.stringify(payload));
        expect(yield* current()).toEqual(deferred);
        expect(yield* mark("undo")).toEqual({ itemId: item.id, mark: null });
        expect((yield* current()).actNow).toEqual([item]);
        expect(yield* mark("archive", { account: item.account })).toEqual({
          itemId: item.id,
          mark: "archive",
        });

        const archived = yield* current();

        expect(archived.actNow).toEqual([]);
        expect(archived.activeMarks).toEqual([
          expect.objectContaining({
            account: item.account,
            itemId: item.id,
            kind: "archive",
            syncState: "queued",
          }),
        ]);
        yield* invoke("publish", JSON.stringify(payload));
        expect(yield* current()).toEqual(archived);

        const nextRun = {
          ...run,
          id: "run-2",
          publishedAt: "2026-12-01T12:00:00.000Z",
        };

        expect(
          yield* invoke("publish", JSON.stringify({ ...payload, run: nextRun }))
        ).toEqual({
          itemCount: 2,
          runId: nextRun.id,
        });
        expect(yield* current()).toEqual({ ...archived, run: nextRun });
        expect(yield* mark("undo")).toEqual({ itemId: item.id, mark: null });
        expect((yield* current()).actNow).toEqual([item]);
      })
    )
);

const queuedItems: readonly BriefItem[] = [
  { ...item, id: "mail:queued-a", position: 0 },
  { ...item, id: "mail:queued-b", position: 1 },
  { ...item, id: "slack:local", position: 2, source: "slack" },
  { ...item, id: "mail:deferred", position: 3 },
  { ...item, id: "mail:done", position: 4 },
];

const QueuedArchivesSchema = Schema.Struct({
  marks: Schema.Array(BriefMarkSchema),
});

const openBrief = Effect.gen(function* openPublishedBrief() {
  const web = yield* openHandler;

  const send = (path: string, body?: string) =>
    Effect.promise(() => web.handler(request(path, body)));

  const invoke = (path: string, body?: string) =>
    send(path, body).pipe(Effect.flatMap(readJson));

  const current = () =>
    invoke("current").pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(CurrentBriefViewSchema))
    );

  const queuedMarks = () =>
    invoke("marks/queued").pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(QueuedArchivesSchema)),
      Effect.map((body) => body.marks)
    );

  const queuedIds = () =>
    queuedMarks().pipe(
      Effect.map((marks) => marks.map((entry) => entry.itemId))
    );

  const mark = (body: Record<string, string>) =>
    invoke("mark", JSON.stringify(body));

  const sync = (body: Record<string, string>) =>
    invoke("marks/sync", JSON.stringify(body));

  yield* invoke("publish", JSON.stringify({ items: queuedItems, run }));

  return { current, mark, queuedIds, queuedMarks, send, sync };
});

it.effect(
  "lists queued mailbox archives and records synced and failed results",
  () =>
    Effect.scoped(
      Effect.gen(function* queuedArchives() {
        const { current, mark, queuedIds, send, sync } = yield* openBrief;

        yield* mark({
          account: "work",
          action: "archive",
          itemId: "mail:queued-a",
        });
        yield* mark({
          account: "yeo",
          action: "archive",
          itemId: "slack:local",
        });
        yield* mark({
          action: "defer",
          deferUntil: "9999-12-01T07:00:00.000Z",
          itemId: "mail:deferred",
        });
        yield* mark({ action: "done", itemId: "mail:done" });
        yield* mark({
          account: "work",
          action: "archive",
          itemId: "mail:queued-b",
        });

        expect(yield* queuedIds()).toEqual(["mail:queued-a", "mail:queued-b"]);
        expect(
          yield* sync({ itemId: "mail:queued-a", syncState: "synced" })
        ).toEqual({ itemId: "mail:queued-a", updated: true });
        expect(yield* queuedIds()).toEqual(["mail:queued-b"]);

        const lockedUndo = yield* send(
          "mark",
          JSON.stringify({ action: "undo", itemId: "mail:queued-a" })
        );

        expect(lockedUndo.status).toBe(422);
        expect((yield* current()).activeMarks).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              itemId: "mail:queued-a",
              kind: "archive",
              syncError: null,
              syncState: "synced",
            }),
          ])
        );
        expect(
          yield* sync({
            itemId: "mail:queued-b",
            syncError: "  mailbox_timeout  ",
            syncState: "failed",
          })
        ).toEqual({ itemId: "mail:queued-b", updated: true });
        expect(yield* queuedIds()).toEqual([]);

        const failed = yield* current();

        expect(failed.failedArchives).toEqual([
          expect.objectContaining({
            itemId: "mail:queued-b",
            kind: "archive",
            syncError: "mailbox_timeout",
            syncState: "failed",
          }),
        ]);
        expect(failed.actNow.map((entry) => entry.id)).toEqual([
          "mail:queued-b",
        ]);
      })
    )
);

it.effect("does not recreate an archive that Undo cleared before sync", () =>
  Effect.scoped(
    Effect.gen(function* undoBeforeSync() {
      const { current, mark, queuedIds, sync } = yield* openBrief;

      yield* mark({
        account: "work",
        action: "archive",
        itemId: "mail:queued-a",
      });
      expect(yield* mark({ action: "undo", itemId: "mail:queued-a" })).toEqual({
        itemId: "mail:queued-a",
        mark: null,
      });
      expect(
        yield* sync({ itemId: "mail:queued-a", syncState: "synced" })
      ).toEqual({ itemId: "mail:queued-a", updated: false });
      expect(yield* queuedIds()).toEqual([]);

      const afterRace = yield* current();

      expect(afterRace.activeMarks).toEqual([]);
      expect(afterRace.actNow.map((entry) => entry.id)).toContain(
        "mail:queued-a"
      );
    })
  )
);

it.effect("records a sync only for the archive attempt it names", () =>
  Effect.scoped(
    Effect.gen(function* attemptToken() {
      const { mark, queuedMarks, sync } = yield* openBrief;

      yield* mark({
        account: "work",
        action: "archive",
        itemId: "mail:queued-a",
      });
      yield* mark({
        account: "work",
        action: "archive",
        itemId: "mail:queued-b",
      });

      const firstAttempt = onlyValue(
        (yield* queuedMarks()).flatMap((entry) =>
          entry.itemId === "mail:queued-a" ? [entry.updatedAt] : []
        )
      );

      const stale = yield* sync({
        expectedUpdatedAt: "1999-01-01T00:00:00.000Z",
        itemId: "mail:queued-a",
        syncState: "synced",
      });

      const afterStale = yield* queuedMarks();

      const matching = yield* sync({
        expectedUpdatedAt: firstAttempt,
        itemId: "mail:queued-a",
        syncState: "synced",
      });

      const untokened = yield* sync({
        itemId: "mail:queued-b",
        syncState: "synced",
      });

      expect(stale).toEqual({ itemId: "mail:queued-a", updated: false });
      expect(afterStale).toEqual([
        expect.objectContaining({
          itemId: "mail:queued-a",
          syncState: "queued",
          updatedAt: firstAttempt,
        }),
        expect.objectContaining({ itemId: "mail:queued-b" }),
      ]);
      expect(matching).toEqual({ itemId: "mail:queued-a", updated: true });
      expect(untokened).toEqual({ itemId: "mail:queued-b", updated: true });
      expect(yield* queuedMarks()).toEqual([]);
    })
  )
);
