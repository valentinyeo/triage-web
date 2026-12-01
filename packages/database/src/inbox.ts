import type { D1Database } from "@cloudflare/workers-types";
import {
  InboxDataSchema,
  InboxError,
  InboxStore,
  InboxVersionSchema,
} from "@triage-web/core";
import type { InboxData, Snapshot } from "@triage-web/core";
import { Effect, Layer, Schema } from "effect";

const RowSchema = Schema.Struct({
  body: Schema.String,
  seq: Schema.Int,
});

export const InboxRowsSchema = Schema.Array(RowSchema);

export type InboxQuery = (
  sql: string,
  values: readonly (string | number)[]
) => Effect.Effect<typeof InboxRowsSchema.Type, InboxError>;

const storageError = () => new InboxError({ code: "storage" });

const decodeRows = Schema.decodeUnknownEffect(InboxRowsSchema);

const decodeData = Schema.decodeEffect(Schema.fromJsonString(InboxDataSchema));

const decodeVersion = (row: typeof RowSchema.Type) =>
  decodeData(row.body).pipe(
    Effect.flatMap((data) =>
      Schema.decodeEffect(InboxVersionSchema)({ data, seq: row.seq })
    ),
    Effect.mapError(storageError)
  );

export const inboxStoreLayer = (query: InboxQuery) => {
  const latest = (): Effect.Effect<Snapshot, InboxError> =>
    query(
      "SELECT seq, body FROM inbox_batches ORDER BY seq DESC LIMIT 1",
      []
    ).pipe(
      Effect.flatMap(
        ([row]): Effect.Effect<Snapshot, InboxError> =>
          row === undefined
            ? Effect.succeed<Snapshot>({ data: null, seq: 0 })
            : decodeVersion(row)
      )
    );

  return Layer.succeed(InboxStore, {
    ingest: Effect.fn("InboxD1.ingest")(function* ingest(data: InboxData) {
      const body = yield* Schema.encodeEffect(
        Schema.fromJsonString(InboxDataSchema)
      )(data).pipe(Effect.mapError(storageError));

      const [row] = yield* query(
        "INSERT INTO inbox_batches (body) VALUES (?) RETURNING seq, body",
        [body]
      );

      if (row === undefined) {
        return yield* storageError();
      }

      return { itemCount: data.items.length, seq: row.seq };
    }),
    snapshot: latest,
    sync: Effect.fn("InboxD1.sync")(function* sync(since: number) {
      const current = yield* latest();

      if (since > current.seq) {
        return yield* new InboxError({ code: "invalid_cursor" });
      }

      const rows = yield* query(
        "SELECT seq, body FROM inbox_batches WHERE seq > ? ORDER BY seq LIMIT 101",
        [since]
      );

      const changes = [];

      for (const row of rows.slice(0, 100)) {
        changes.push(yield* decodeVersion(row));
      }

      return {
        changes,
        hasMore: rows.length > 100,
        seq: changes.at(-1)?.seq ?? since,
      };
    }),
  });
};

export const inboxD1Layer = (database: Pick<D1Database, "prepare">) => {
  const query = (sql: string, values: readonly (string | number)[]) =>
    Effect.tryPromise({
      catch: storageError,
      try: () =>
        database
          .prepare(sql)
          .bind(...values)
          .all(),
    }).pipe(
      Effect.flatMap((result) => decodeRows(result.results)),
      Effect.mapError(storageError)
    );

  return inboxStoreLayer(query);
};
