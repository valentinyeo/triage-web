# Inbox tables

The database cartridge carries the inbox records as D1 tables. The migrations preserve the inbox records, run log and legacy ranking tables, add four brief tables, and add three inbox feedback tables. A change to the schema either adds a migration that still lands on an empty database or it does not.

## Sub-features

- `schema-inbox` creates the inbox records: `inbox_items`, `messages`, `topics`, `topic_members`, `topic_summaries`, `topic_summary_people`, `topic_summary_sources`, `todos`, `actions`.
- `schema-runs` creates the run tables: `runs`, `source_health`, `run_logs`.
- `schema-legacy` keeps the ranking tables with their original columns: `rank_archive`, `rank_label`, `rank_defer`.
- `schema-checks` keeps the band, category, turn, state and outcome constraints in the migration.
- `schema-brief` adds `brief_runs`, `brief_items`, `brief_marks` and `brief_clients` without removing existing inbox data.
- `schema-feedback` adds `inbox_tier_overrides`, `inbox_rules` (unique `match_key`) and `inbox_corrections`, with tier checks on `now`, `soon`, `fyi` and `noise`.
- `schema-order` applies from an empty database in folder order.

## How to get to it (user POV)

- A deployed Worker reads the tables through its D1 binding.
- An operator runs the migrations in `packages/database/migrations/d1/` in folder order against a D1 database.
- A contributor reads the generated schema in `packages/database/src/schema/d1.ts`.

## Driving it with sqlite3

Preconditions:

- `$CHECKOUT` is the worktree from the launch.
- `sqlite3` is on `PATH`.
- `$ARTIFACTS` is set and holds no database file from an earlier attempt.

- **Apply every migration.** Run `for migration in $(ls "$CHECKOUT"/packages/database/migrations/d1/*/migration.sql | sort); do sqlite3 "$ARTIFACTS/inbox.db" < "$migration" || echo "FAILED $migration"; done`. No `FAILED` line appears, and the loop prints nothing else.
- **Read the table list.** Run `sqlite3 "$ARTIFACTS/inbox.db" '.tables'`. It includes the four brief tables, the three feedback tables and all existing tables.
- **Count them.** Run `sqlite3 "$ARTIFACTS/inbox.db" "select count(*) from sqlite_master where type='table';"`. It prints `24`, including SQLite’s sequence table.
- **Read one constraint.** Run `sqlite3 "$ARTIFACTS/inbox.db" "select sql from sqlite_master where name='rank_label';"`. The output holds `CHECK("label" IN ('now', 'soon', 'fyi', 'noise'))`.
- **Prove the check bites.** Run `sqlite3 "$ARTIFACTS/inbox.db" "insert into rank_label (account, at, label, thread_id) values ('a', 'now', 'later', 't');"`. It exits non-zero with a constraint error and the row count stays `0`.
- **Read the indexes.** Run `sqlite3 "$ARTIFACTS/inbox.db" "select name from sqlite_master where type='index' and name like '%_thread_idx' order by name;"`. It prints `inbox_items_thread_idx`, `todos_thread_idx` and `topics_thread_idx`.
- **Proof.** Run `{ sqlite3 "$ARTIFACTS/inbox.db" '.tables'; sqlite3 "$ARTIFACTS/inbox.db" "select count(*) from sqlite_master where type='table';"; } > "$ARTIFACTS/proof-schema.txt"`. The file holds the table list and the count and survives cleanup.

## Gotchas

- Folder names are timestamps. Sort them; a shell glob usually sorts already, but do not rely on it after a rebase.
- Statements are separated by `--> statement-breakpoint`, which `sqlite3` treats as a comment. Feeding the file directly is correct; splitting on semicolons is not.
- A migration applied to a database that already holds the tables fails. Use a file inside `$ARTIFACTS` and delete it only by starting a new run.
- The unit test in `packages/database/test/inbox-schema.test.ts` asserts the same table list. A green test is not the proof; the migration files landing on an empty database is.
- `rank_archive`, `rank_defer` and `rank_label` keep the old pipeline's columns on purpose. Treat a rename there as breaking.
