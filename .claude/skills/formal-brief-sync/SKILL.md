---
name: formal-brief-sync
description: Model-check the brief archive mark, Undo, mailbox archive sync and new-ingest state machine with TLC. Use before changing brief mark writes, queued archive reads, sync result recording, or the brief publish path, and when asked whether a late sync or an ingest can resurrect an undone archive or land on a later archive attempt.
---

# Formal check: brief archive marks, Undo, archive sync

A test covers the orders someone thought to write. This model covers every order of user and worker steps inside its bounds. Run it before you change how a brief mark is written, how the queued archive list is read, how a sync result is recorded, or how a new brief is published.

## Covered code and the commit that matches

Confirmed against commit `b9041dd`, and rerun there: 4,648 distinct states, depth 13, `No error has been found.`

The archive mark, Undo, sync and ingest actions still match the code at that commit. The recency rule added to `hidesItem` and `bucketOf` is a pure timestamp comparison outside the model, and the four rules below pass unchanged after it. The summary and title mapping added to `packages/core/src/ranked/merge.ts` in `321b4f8` only builds display fields and leaves `bucketOf` alone. The project badge added in `b9041dd` is one more display field on each candidate and leaves `bucketOf` alone too.

| Model piece | Real code |
| --- | --- |
| `UserArchive` | `markBriefItem` in `packages/core/src/brief/capabilities.ts` with action archive, then `setMark` in `packages/database/src/brief-store.ts` |
| `UserUndo` and `UserUndoRefused` | `markBriefItem` with action undo, reading `clearableMark` and `clearMark` in `packages/database/src/brief-store.ts` |
| `QueuedMailArchive` and `WorkerReadQueued` | `queuedMailArchive` and `listQueuedArchives` in `packages/database/src/brief-store.ts`, served by `GET /api/brief/marks/queued` through `listQueuedArchives` in `packages/core/src/brief/capabilities.ts` |
| `attempt` and `inflight` | the `updatedAt` stamp every `BriefMark` carries, read back from the queued list and returned as `expectedUpdatedAt` |
| `CanApply` | the `syncableArchive` where clause in `packages/database/src/brief-store.ts`: item id, `kind = "archive"` and `syncState = "queued"`, which the model carries as the single queued mark value, plus `updatedAt = expectedUpdatedAt` when the caller sends that token |
| `WorkerSync` and `WorkerFail` | `recordArchiveSync` capability, then `syncableArchive` and `recordArchiveSync` in `packages/database/src/brief-store.ts`, served by `POST /api/brief/marks/sync` |
| `resultAttempt` | the `updatedAt` value a sync result writes onto the mark |
| `Ingest` | `publishRun` in `packages/database/src/brief-store.ts`, whose transaction writes only `BriefRuns` and `BriefItems` |
| Which marks hide an inbox item | `hidesItem` and `failedArchives` in `packages/core/src/brief/merge.ts` |

If a change touches one of those functions or the two HTTP paths, rerun the check. There is no brief-merge.ts under `packages/database/src`; the merge file is `packages/core/src/brief/merge.ts`.

## When a mark stops hiding an item

`hidesItem` in `packages/core/src/brief/merge.ts` no longer hides a `done` or `archive` mark forever. It calls `hasNewerActivity`, which compares `Date.parse(item.occurredAt)` with `Date.parse(mark.updatedAt)`, and returns false once the message is later than the mark, so the item comes back to the inbox. `bucketOf` in `packages/core/src/ranked/merge.ts` imports the same helper, so the brief view and the ranked view agree. An unparseable or empty timestamp never unarchives an item. A `noise` tier, a muted-sender rule, `upstreamArchived` and a failed mailbox archive still hide the item on newer activity, and a `defer` mark is unchanged.

This rule lives outside the model, which carries no timestamps and therefore says nothing about recency.

## The four rules, in plain words

1. `NoResurrectedArchiveAfterUndo`. If the user clicks Undo while a mailbox archive sync is in flight, the late sync result must never bring the item back as archived or synced. The user's Undo wins.
2. `QueuedImpliesArchivedMail`. Nothing in the queued sync list is anything but a mailbox item the user archived and that still waits to sync. An undone, done or defer mark never appears there.
3. `IngestPreservesActiveMark`. A new brief ingest never drops the user's archive mark or its pending sync status. The item stays archived and stays out of the inbox.
4. `SyncAppliesOnlyToMatchingAttempt`. Every archive a user starts gets a number, and a sync result only writes onto the attempt it was read for. Archive, worker reads the queued list, Undo, archive the same item again, then the first attempt's late reply arrives. It finds a newer attempt in place, so it writes nothing and returns `updated: false`. The fresh attempt stays queued until a worker reads it and replies for that attempt.

`TypeOK` in the model is only a type sanity check on the variables, not a product rule.

## Run it

Copy `brief_sync.tla` and `brief_sync.cfg` into a scratch folder outside the repo, then run, from that folder:

```sh
java -cp /home/valentin/.local/share/tla/tla2tools.jar tlc2.TLC -workers 1 -config brief_sync.cfg brief_sync.tla
```

Copy them rather than running in place, because TLC writes a scratch output folder next to the spec. The whole run takes about a second and reports `No error has been found.` with 4,648 distinct states at the time of writing.

## Read a result

Read every result with `/statechart`. It turns an invariant violation into the shortest path in plain words, and it draws a chart of the states when the check passes. Do not restate its flags here; call it.

## Prove the check can still fail

A check you never saw fail proves nothing. Apply one of these edits to a scratch copy of `brief_sync.tla`, and confirm the named rule fails:

- In `CanApply`, drop the queued term so it reads `CanApply(i) == inflight[i] = attempt[i]`. This is `syncableArchive` without `syncState = "queued"`, so a late reply overwrites an undone mark. `NoResurrectedArchiveAfterUndo` fails in 4 steps with `UserArchive`, `WorkerReadQueued`, `UserUndo`, `WorkerSync`.
- In `CanApply`, drop the attempt term so it reads `CanApply(i) == mark[i] = "queued"`. This is `syncableArchive` without `expectedUpdatedAt`, the bug this model was extended for. `SyncAppliesOnlyToMatchingAttempt` fails in 5 steps with `UserArchive`, `WorkerReadQueued`, `UserUndo`, `UserArchive`, `WorkerSync`.
- In `QueuedMailArchive`, replace `mark[i] = "queued"` with `IsArchive(mark[i])`. This is `queuedMailArchive` without its `syncState = "queued"` term, so the list returns synced and failed archives. `QueuedImpliesArchivedMail` fails in 4 steps with `UserArchive`, `WorkerReadQueued`, `WorkerSync`, `WorkerReadQueued`.
- In `Ingest`, add `mark' = [i \in Items |-> IF i \in present' THEN "none" ELSE mark[i]]` and drop `mark` from the `UNCHANGED` list. This is a publish that clears the marks of the items it re-lists. `IngestPreservesActiveMark` fails in 2 steps.

## Bounds

Three items: two mailbox items and one web item, so two attempts can be in flight at once and the mailbox filter is exercised. Only `mail:a` may be archived twice; every other item stops at one archive. That cap keeps the model under 5,000 states while still letting one item carry two attempts, which is the whole race in rule 4. Marks, user commands, in-flight attempts, attempt numbers and ingest membership are all finite. The model has 4,648 reachable states and depth 13, so it covers every interleaving inside those bounds, not unbounded numbers of items.

## Assumptions

- Every modeled mailbox item carries a non-empty account, so the account terms in `queuedMailArchive` collapse into `IsMail`. A mailbox item without an account is archived already synced by `checkedMark` and never queued; that path is not modeled.
- A web item archived by the user reaches syncState synced at once, and Undo on it is allowed, because `clearableMark` exempts it through the `notLike` term on the item id. Rule 4 is scoped to mailbox items for that reason.
- The model treats a queued mark as an archive. `checkedMark` also gives a defer mark the queued state, and `syncableArchive` excludes it through its `kind = "archive"` term, which the model carries inside the mark value itself.
- A sync result is a late HTTP reply that the worker holds from the moment it read the list. The user can act at any point between the read and the reply. The reply always lands, and it changes nothing when its attempt no longer matches.
- The attempt number is the mark's `updatedAt`. A re-archive writes a new `updatedAt`, so the token differs. Two archives of one item inside the same millisecond would share a token; the real clock is not modeled.
- An ingest can re-list any subset of items and reuses item ids, and it never writes marks.

## Left out

Done and defer marks, deferral windows, mark ordering by `updatedAt`, the recency rule in `hidesItem` and `bucketOf`, the `updated: false` return value, auth on the handler, the ranked view, and everything in `apps/api/src/handler.ts` beyond how it exposes the two paths. The model also says nothing about the caller that omits `expectedUpdatedAt`: that reply matches any queued attempt, which is the documented backward-compatible path and cannot be checked for staleness by design.

## How the attempt token closed the race

`recordArchiveSync` used to find its row by item id and `kind = "archive"` only, so a reply from an older attempt landed on a newer row for the same item. Archive, worker reads the queued list, Undo, archive the same item again, then the old reply wrote synced onto the fresh queued mark. The new archive showed as synced without a mailbox attempt of its own, `hidesItem` hid the item, and no queued row was left to retry.

`syncableArchive` now also requires `syncState = "queued"`, and requires `updatedAt = expectedUpdatedAt` whenever the caller sends the `expectedUpdatedAt` token that `GET /api/brief/marks/queued` already returns on every mark. The worker sends the token back, an old attempt writes nothing, and rule 4 is the invariant that holds it. The token is optional so a caller that does not send it keeps working, which is why the model still passes without it.

## When the code moves

The commit above is the last one at which the model was confirmed to describe the code. When the covered functions change, rerun the check, and move that commit forward only after you confirm each model action still matches the code it names. `/maintain-formal-verification-skill` does this pass.
