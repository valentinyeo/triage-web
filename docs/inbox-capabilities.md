# Inbox ingest and reads

SOFT-1952: Triage Web: send in inbox data and read it back.

The API Worker runs at `https://triage-web-api.yeoux.net`. The Foldkit page remains at `https://triage-web.yeoux.net`.

All API and RPC requests require `Authorization: Bearer <INGEST_TOKEN>`. Reads need the same secret because inbox content is private. Missing configuration fails closed. The token never enters a capability payload or response. The CLI refuses redirects carrying credentials.

## Contracts

- `ingest` receives a complete run: `items` with embedded `judgement`, `topics`, `todos`, `run`, `sources` and `actions`. It returns `{ itemCount, seq }`.
- `snapshot` receives `{}` and returns `{ data, seq }`. Before the first ingest it returns `{ data: null, seq: 0 }`.
- `sync` receives `{ since }`, a nonnegative integer. It returns `{ changes, hasMore, seq }`. Each change is `{ data, seq }`. Apply each as a complete replacement, including empty lists. Continue from the returned `seq` while `hasMore` is true. At most 100 runs return per call. A future cursor returns `invalid_cursor`.

The contract-derived HTTP routes are `POST /api/ingest`, `POST /api/snapshot` and `POST /api/sync`. The same implementations are projected as Effect HTTP RPC at `/rpc` with JSON serialization.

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
