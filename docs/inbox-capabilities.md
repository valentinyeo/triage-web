# Inbox ingest and reads

SOFT-1952: Triage Web: send in inbox data and read it back.

The API Worker runs at `https://triage-web-api.yeoux.net`. The Foldkit page remains at `https://triage-web.yeoux.net`.

All API and RPC requests require `Authorization: Bearer <INGEST_TOKEN>`. Reads need the same secret because inbox content is private. Missing configuration fails closed. The token never enters a capability payload or response. The CLI refuses redirects carrying credentials.

## Contracts

- `ingest` receives a complete run: `items` with embedded `judgement`, `topics`, `todos`, `run`, `sources` and `actions`. It returns `{ itemCount, seq }`.
- `snapshot` receives `{}` and returns `{ data, seq }`. Before the first ingest it returns `{ data: null, seq: 0 }`.
- `sync` receives `{ since }`, a nonnegative integer. It returns `{ changes, hasMore, seq }`. Each change is `{ data, seq }`. Apply each as a complete replacement, including empty lists. Continue from the returned `seq` while `hasMore` is true. At most 100 runs return per call. A future cursor returns `invalid_cursor`.

The contract-derived HTTP routes are `POST /api/ingest`, `POST /api/snapshot` and `POST /api/sync`. The same implementations are projected as Effect HTTP RPC at `/rpc` with JSON serialization.

## Live sync

SOFT-1954 adds one named Durable Object room, `inbox`, deployed by Alchemy with SQLite-backed object storage. Every API request enters that room. `GET /live` upgrades to a hibernatable WebSocket only with the same `Authorization: Bearer <INGEST_TOKEN>` header. Missing configuration fails closed. Tokens are never accepted in URLs. Browser callers need a trusted authenticated relay because the browser WebSocket constructor cannot set this header.

- `action` accepts `{ actionId, itemId, kind }`, with nonempty client-generated `actionId`, stable `itemId`, and `kind` of `archive` or `defer`. A defer is an indefinite item mark, not a scheduled wake-up. The caller owns the stable item identifier; this does not execute a source-system archive.
- `POST /api/action` returns `{ actionId, itemId, kind, seq }`. The same action ID always returns its original result, even if retried with different input or after later actions. Replays do not change current marks or broadcast again.
- `POST /api/liveState` accepts `{}` and returns `{ marks, lastIngestAt, stale }`. Marks overlay inbox items by `itemId`; the complete-run ingest journal remains unchanged. The live contracts also project to Effect HTTP RPC at `/live-rpc`.
- A socket first receives `{ type: "state", marks, lastIngestAt, stale }`. Reconnect to reload all current marks. Subsequent messages are `{ type: "action", mark }`, `{ type: "ingest", seq }`, and `{ type: "freshness", lastIngestAt, stale }`. On an ingest event, read `snapshot` or `sync` to reload the run. Use each mark's `seq` to ignore older events.

`live_actions` has a unique action ID. A D1 transactional batch inserts the action, updates `live_marks` only for a newer action sequence, and reads the original action result. Broadcast happens only after that batch commits. A failed state update rolls back the action record too. Reconnecting recovers committed state if a socket disconnects before receiving an event; delivery is not a durable message queue.

Before the first successful ingest, data is stale. A stored run with `run.state` of `ok` clears stale and records server receipt time. Failed runs do not refresh it. A Durable Object alarm marks stale at 45 minutes without success during 08:00–20:00 Europe/Berlin, Monday–Friday, or 90 minutes outside those hours. The alarm rechecks hour boundaries so a change in work hours applies immediately, including daylight-saving time. Once stale, it stays stale until the next good ingest. There is no cron, polling loop, or socket keep-alive timer.

CI uses synthetic inbox fixtures and real local workerd/D1 on GitHub runners. It connects two clients, hibernates their room, archives an item, checks both deliveries, replays an older action, checks rollback, rejects unauthenticated upgrades, fires a stale alarm, and clears it with ingest. Effect's test clock covers both thresholds and time-zone boundaries.

## Persistence

`packages/database` owns the `InboxStore` D1 adapter. `inbox_batches` stores an immutable, schema-encoded run per ingest. SQLite assigns the monotonic sequence in the same atomic INSERT as the payload. Readers never see a partial run. No read-modify-write sequence counter exists. Repeated ingestion produces a new sequence. Snapshot reads the latest committed run.

The earlier normalized tables remain unchanged for later record-level queries. This capability reads complete runs from the journal so it can preserve optional fields, nested messages and explicit nulls without a second reconstruction format. No private data goes in migrations.

## CLI

The CLI projects the same contracts through `toCommand`. It calls the deployed HTTP API, so no local database or Cloudflare credentials are needed. Set `INGEST_TOKEN` in the environment. `TRIAGE_WEB_URL` optionally selects another HTTPS API host.

```sh
triage-web snapshot
triage-web sync --since 0
triage-web ingest --items '[...]' --topics '[...]' --todos '[...]' --run '{...}' --sources '[...]' --actions '[...]'
triage-web ingest-run ~/.local/state/inbox-rank/<YYYY-MM-DD-HHMM>
```

`ingest-run` reads one finished ranking run folder, maps it to the same payload, sends it, and prints `items=<n> seq=<n>`. It prints counts only, never inbox text. A missing or malformed folder exits non-zero with a message naming the folder or the file.

## Release

`.github/workflows/release-cli.yml` bundles the CLI into one file with plain `node` as its only runtime and publishes it on the `cli-latest` GitHub release as `triage-web.mjs`, with a sha256 checksum beside it. The release is replaced on every push to `main` that touches `apps/cli`, `packages/core` or `packages/capability`. Download it with `gh release download cli-latest -R valentinyeo/triage-web` and run `node triage-web.mjs <command>`.

Use redacted fixtures only. CI tests cover the complete nested payload, replacement with empty lists, pagination, invalid cursors, HTTP validation, RPC dispatch, and missing or incorrect bearer credentials. Deployment runs on GitHub Actions with the scoped Cloudflare key and the repository `INGEST_TOKEN` secret.
