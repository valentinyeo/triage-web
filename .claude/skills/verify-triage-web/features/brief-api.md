# Triage Brief API

The API Worker exposes the Brief capabilities over HTTP and RPC. It stores runs, items, marks and clients in the existing `INBOX` D1 binding.

## Sub-features

- `brief-auth` requires `Authorization: Bearer <INGEST_TOKEN>` for every Brief endpoint and `/rpc`. Missing or incorrect credentials return `401` before input parsing.
- `brief-cache` returns `cache-control: no-store` for authenticated and rejected requests.
- `brief-clients` accepts `POST /api/brief/clients` with `{ "clients": [...] }` and upserts clients by slug.
- `brief-publish` accepts `POST /api/brief/publish` with `{ "run": {...}, "items": [...] }`. Publishing the same run replaces its items without removing existing marks.
- `brief-current` returns the merged current view from `GET /api/brief/current`, including configured client sections and active marks.
- `brief-mark` accepts `POST /api/brief/mark` with an `itemId` and `action` of `done`, `undo`, `defer` or `archive`. Deferral needs `deferUntil`. Archive works for every source: a `mail:` item with an `account` is queued for the mailbox, every other item is archived locally as `synced`.
- `brief-queued` returns `GET /api/brief/marks/queued` as `{ "marks": [...] }`: every `archive` mark still `queued` whose `itemId` starts with `mail:` and whose `account` is not empty, oldest `updatedAt` first. The Superhuman sync worker reads this list.
- `brief-sync` accepts `POST /api/brief/marks/sync` with `itemId`, `syncState` (`synced` or `failed`), an optional `syncError` and an optional `expectedUpdatedAt`. It updates only an existing `archive` mark that is still `queued`, and only when `expectedUpdatedAt` is absent or equals the mark's current `updatedAt`. A caller sends the `updatedAt` it read from `GET /api/brief/marks/queued`, so a reply from an older archive attempt writes nothing. It returns `{ "itemId": ..., "updated": true|false }`. `synced` clears `syncError` and locks Undo. `failed` stores the trimmed error, lists the mark in `failedArchives` and puts the item back in the inbox.
- `inbox-feed` returns `GET /api/inbox/feed`: every incident split into `inbox` (ranked Now, Soon, FYI), `deferred` and `archived`, plus `sources`, `rules`, `recentCorrections`, `clearedCount`, `failedArchives` and `updatedAt`. It reads the latest `inbox_batches` run and falls back to the latest brief run when no batch exists.
- `inbox-tier` accepts `POST /api/inbox/tier` with `itemId`, `source`, `account`, `sender`, `headline`, `previousTier` and `tier` (`now`, `soon`, `fyi`, `noise` or `undo`). `ruleScope` `sender` or `channel` also saves a permanent rule. Every tier change appends a row to `inbox_corrections`.
- `inbox-rule-delete` accepts `POST /api/inbox/rule/delete` with `{ "ruleId": ... }`.
- `brief-rpc` exposes `publishBrief`, `getCurrentBrief`, `markBriefItem`, `upsertBriefClients`, `listQueuedArchives`, `recordArchiveSync`, `getRankedInbox`, `setIncidentTier` and `deleteInboxRule` alongside the existing inbox operations at `/rpc`.

## How to get to it

Use `https://triage-web-api.yeoux.net` with the deployment's ingest token. No browser UI change is included.

## Verification

On GitHub-hosted CI, `apps/api/test/brief.test.ts` checks rejected reads and publishes, authenticated client updates, publishing, current reads, all four mark actions, mark preservation on repeat and subsequent runs, the queued archive list, synced and failed sync results, a sync that arrives after Undo, and a sync whose attempt token matches, does not match, or is absent. It uses an in-memory Brief port to test the HTTP boundary. `apps/api/test/ranked.test.ts` reads the ranked feed, moves an incident to Noise with a sender rule, deletes the rule, undoes the tier and archives a Slack incident. Existing inbox HTTP and RPC tests remain in `apps/api/test/inbox.test.ts`.

For a non-destructive live check, verify `GET /api/brief/marks/queued` returns `200` with `cache-control: no-store` when sent the ingest bearer token and `401` with `cache-control: no-store` without it. For a full write check with authorized credentials, publish a disposable run and read it through `/api/brief/current`. Mark one mail item done, undo it, defer it to a future timestamp, undo it, then archive it with its account. Read the current view after each action. Re-publish the run and verify that its active marks remain. These writes change the current live brief, so use only operator-approved fixture data.

## Gotchas

- `archive` queues an action; it does not itself archive mail upstream.
- A mailbox archive already synced upstream cannot be undone through this endpoint. A local archive of any other source can.
- A sync result for a mark that Undo already cleared returns `updated: false` and never recreates the archive.
- A sync result for an older archive attempt of the same item returns `updated: false` when the caller sends `expectedUpdatedAt`, and the newer archive stays queued.
- Deferring hides an item only until the supplied timestamp.
- Full checks and deployment run only in the GitHub Actions `Deploy` workflow, never on the shared server.
