import type { D1Database } from "@cloudflare/workers-types";
import { InboxError } from "@triage-web/core";
import { ItemMarkSchema } from "@triage-web/core/inbox/live";
import type { ItemAction } from "@triage-web/core/inbox/live";
import { Effect, Schema } from "effect";

const storageError = () => new InboxError({ code: "storage" });

const selectMark = `SELECT action_id AS actionId, item_id AS itemId, kind, seq FROM live_actions`;

export const commitAction = (database: D1Database, input: ItemAction) =>
  Effect.gen(function* commit() {
    const results = yield* Effect.tryPromise({
      catch: storageError,
      try: () =>
        database.batch([
          database
            .prepare(
              "INSERT INTO live_actions (action_id, item_id, kind) VALUES (?, ?, ?) ON CONFLICT (action_id) DO NOTHING"
            )
            .bind(input.actionId, input.itemId, input.kind),
          database
            .prepare(
              `INSERT INTO live_marks (item_id, seq) SELECT item_id, seq FROM live_actions WHERE action_id = ? ON CONFLICT (item_id) DO UPDATE SET seq = excluded.seq WHERE excluded.seq > live_marks.seq`
            )
            .bind(input.actionId),
          database
            .prepare(`${selectMark} WHERE action_id = ?`)
            .bind(input.actionId),
        ]),
    });

    const mark = yield* Schema.decodeUnknownEffect(ItemMarkSchema)(
      results[2]?.results[0]
    ).pipe(Effect.mapError(storageError));

    return { changed: (results[0]?.meta.changes ?? 0) > 0, mark };
  });

export const readMarks = (database: D1Database) =>
  Effect.tryPromise({
    catch: storageError,
    try: () =>
      database
        .prepare(
          `${selectMark} WHERE seq IN (SELECT seq FROM live_marks) ORDER BY seq`
        )
        .all(),
  }).pipe(
    Effect.flatMap((result) =>
      Schema.decodeUnknownEffect(Schema.Array(ItemMarkSchema))(result.results)
    ),
    Effect.mapError(storageError)
  );
