# Triage Brief API

The API Worker exposes the four Slice 1 Brief capabilities over HTTP and RPC. It stores runs, items, marks and clients in the existing `INBOX` D1 binding.

## Sub-features

- `brief-auth` requires `Authorization: Bearer <INGEST_TOKEN>` for every Brief endpoint and `/rpc`. Missing or incorrect credentials return `401` before input parsing.
- `brief-cache` returns `cache-control: no-store` for authenticated and rejected requests.
- `brief-clients` accepts `POST /api/brief/clients` with `{ "clients": [...] }` and upserts clients by slug.
- `brief-publish` accepts `POST /api/brief/publish` with `{ "run": {...}, "items": [...] }`. Publishing the same run replaces its items without removing existing marks.
- `brief-current` returns the merged current view from `GET /api/brief/current`, including configured client sections and active marks.
- `brief-mark` accepts `POST /api/brief/mark` with an `itemId` and `action` of `done`, `undo`, `defer` or `archive`. Deferral needs `deferUntil`; mail archive needs `account`.
- `brief-rpc` exposes `publishBrief`, `getCurrentBrief`, `markBriefItem` and `upsertBriefClients` alongside the existing inbox operations at `/rpc`.

## How to get to it

Use `https://triage-web-api.yeoux.net` with the deployment's ingest token. No browser UI change is included.

## Verification

On GitHub-hosted CI, `apps/api/test/brief.test.ts` checks rejected reads and publishes, authenticated client updates, publishing, current reads, all four mark actions, and mark preservation on repeat and subsequent runs. It uses an in-memory Brief port to test the HTTP boundary. Existing inbox HTTP and RPC tests remain in `apps/api/test/inbox.test.ts`.

For a live check with authorized credentials, publish a disposable run and read it through `/api/brief/current`. Mark one mail item done, undo it, defer it to a future timestamp, undo it, then archive it with its account. Read the current view after each action. Re-publish the run and verify that its active marks remain. These writes change the current live brief, so use only operator-approved fixture data.

## Gotchas

- `archive` queues an action; it does not itself archive mail upstream.
- An archive already synced upstream cannot be undone through this endpoint.
- Deferring hides an item only until the supplied timestamp.
- Full checks and deployment run only in the GitHub Actions `Deploy` workflow, never on the shared server.
