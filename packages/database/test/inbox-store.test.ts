import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { InboxError, InboxStore } from "@triage-web/core";
import { Effect, Schema } from "effect";

import { safeInbox } from "../../core/test/fixtures/inbox-data.js";
import { InboxRowsSchema, inboxStoreLayer } from "../src/inbox.js";
import type { InboxQuery } from "../src/inbox.js";
import { openLocalDatabase } from "./local-database.js";

const storageError = () => new InboxError({ code: "storage" });

const withStore = <A>(use: Effect.Effect<A, InboxError, InboxStore>) =>
  Effect.scoped(
    Effect.gen(function* openStore() {
      const database = yield* openLocalDatabase;

      const query: InboxQuery = (sql, values) =>
        Effect.try({
          catch: storageError,
          try: () =>
            database
              .exec(sql, [...values])
              .flatMap((result) =>
                result.values.map((row) =>
                  Object.fromEntries(
                    result.columns.map((name, index) => [name, row[index]])
                  )
                )
              ),
        }).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(InboxRowsSchema)),
          Effect.mapError(storageError)
        );

      return yield* use.pipe(Effect.provide(inboxStoreLayer(query)));
    })
  );

it.layer(NodeServices.layer)("inbox persistence", (test) => {
  test.effect("persists every record and reads it after multiple calls", () =>
    withStore(
      Effect.gen(function* roundTrip() {
        const store = yield* InboxStore;
        expect(yield* store.snapshot()).toEqual({ data: null, seq: 0 });
        expect(yield* store.sync(0)).toEqual({
          changes: [],
          hasMore: false,
          seq: 0,
        });
        expect(yield* store.ingest(safeInbox)).toEqual({
          itemCount: 1,
          seq: 1,
        });
        expect(yield* store.snapshot()).toEqual({ data: safeInbox, seq: 1 });
        expect(yield* store.sync(0)).toEqual({
          changes: [{ data: safeInbox, seq: 1 }],
          hasMore: false,
          seq: 1,
        });
        expect(yield* store.sync(1)).toEqual({
          changes: [],
          hasMore: false,
          seq: 1,
        });

        const cleared = { ...safeInbox, items: [], todos: [], topics: [] };

        expect(yield* store.ingest(cleared)).toEqual({ itemCount: 0, seq: 2 });
        expect(yield* store.snapshot()).toEqual({ data: cleared, seq: 2 });
        expect((yield* store.sync(1)).changes).toEqual([
          { data: cleared, seq: 2 },
        ]);

        const rejected = yield* store.sync(3).pipe(
          Effect.match({
            onFailure: (error) => error.code,
            onSuccess: () => null,
          })
        );

        expect(rejected).toBe("invalid_cursor");
      })
    )
  );

  test.effect(
    "paginates without losing changes or reusing sequence numbers",
    () =>
      withStore(
        Effect.gen(function* pagination() {
          const store = yield* InboxStore;

          for (let count = 0; count < 102; count += 1) {
            yield* store.ingest(safeInbox);
          }

          const first = yield* store.sync(0);

          expect(first.changes).toHaveLength(100);
          expect(first.changes[0]?.seq).toBe(1);
          expect(first.seq).toBe(100);
          expect(first.hasMore).toBe(true);

          const next = yield* store.sync(first.seq);

          expect(next.changes.map((change) => change.seq)).toEqual([101, 102]);
          expect(next.hasMore).toBe(false);
          expect(next.seq).toBe(102);
        })
      )
  );
});
