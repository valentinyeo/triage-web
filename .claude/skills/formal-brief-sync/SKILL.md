---
name: formal-brief-sync
description: Model-check the brief archive mark, Undo, mailbox archive sync and new-ingest state machine with TLC. Use before changing brief mark writes, queued archive reads, sync result recording, or the brief publish path, and when asked whether a late sync or an ingest can resurrect an undone archive.
---

# Formal check: brief archive marks, Undo, archive sync

A test covers the orders someone thought to write. This model covers every order of user and worker steps inside its bounds. Run it before you change how a brief mark is written, how the queued archive list is read, how a sync result is recorded, or how a new brief is published.

## Covered code and the commit that matches

Confirmed against commit `61cbbba` of `origin/main`, and rerun there: 688 distinct states, depth 8, `No error has been found.`

The archive mark, Undo, sync and ingest actions still match the code at that commit. The recency rule added to `hidesItem` and `bucketOf` is a pure timestamp comparison outside the model, and the three rules below pass unchanged after it. The same run still fails `NoResurrectedArchiveAfterUndo` after the first mutation listed under Prove the check can still fail.

| Model piece | Real code |
| --- | --- |
| `UserArchive` | `markBriefItem` in `packages/core/src/brief/capabilities.ts` with action archive, then `setMark` in `packages/database/src/brief-store.ts` |
| `UserUndo` and `UserUndoRefused` | `markBriefItem` with action undo, reading `clearableMark` and `clearMark` in `packages/database/src/brief-store.ts` |
| `QueuedMailArchive` and `WorkerReadQueued` | `queuedMailArchive` and `listQueuedArchives` in `packages/database/src/brief-store.ts`, served by `GET /api/brief/marks/queued` through `listQueuedArchives` in `packages/core/src/brief/capabilities.ts` |
| `WorkerSync` and `WorkerFail` | `recordArchiveSync` capability, then `syncableArchive` and `recordArchiveSync` in `packages/database/src/brief-store.ts`, served by `POST /api/brief/marks/sync` |
| `Ingest` | `publishRun` in `packages/database/src/brief-store.ts`, whose transaction writes only `BriefRuns` and `BriefItems` |
| Which marks hide an inbox item | `hidesItem` and `failedArchives` in `packages/core/src/brief/merge.ts` |

If a change touches one of those functions or the two HTTP paths, rerun the check. There is no brief-merge.ts under `packages/database/src`; the merge file is `packages/core/src/brief/merge.ts`.

## When a mark stops hiding an item

`hidesItem` in `packages/core/src/brief/merge.ts` no longer hides a `done` or `archive` mark forever. It calls `hasNewerActivity`, which compares `Date.parse(item.occurredAt)` with `Date.parse(mark.updatedAt)`, and returns false once the message is later than the mark, so the item comes back to the inbox. `bucketOf` in `packages/core/src/ranked/merge.ts` imports the same helper, so the brief view and the ranked view agree. An unparseable or empty timestamp never unarchives an item. A `noise` tier, a muted-sender rule, `upstreamArchived` and a failed mailbox archive still hide the item on newer activity, and a `defer` mark is unchanged.

This rule lives outside the model, which carries no timestamps and therefore says nothing about recency.

## The three rules, in plain words

1. `NoResurrectedArchiveAfterUndo`. If the user clicks Undo while a mailbox archive sync is in flight, the late sync result must never bring the item back as archived or synced. The user's Undo wins.
2. `QueuedImpliesArchivedMail`. Nothing in the queued sync list is anything but a mailbox item the user archived and that still waits to sync. An undone, done or defer mark never appears there.
3. `IngestPreservesActiveMark`. A new brief ingest never drops the user's archive mark or its pending sync status. The item stays archived and stays out of the inbox.

`TypeOK` in the model is only a type sanity check on the variables, not a product rule.

## Run it

Copy `brief_sync.tla` and `brief_sync.cfg` into a scratch folder outside the repo, then run, from that folder:

```sh
java -cp /home/valentin/.local/share/tla/tla2tools.jar tlc2.TLC -workers 1 -config brief_sync.cfg brief_sync.tla
```

Copy them rather than running in place, because TLC writes a scratch output folder next to the spec. The whole run takes about 2 seconds and reports `No error has been found.` with 688 distinct states at the time of writing.

## Read a result

Read every result with `/statechart`. It turns an invariant violation into the shortest path in plain words, and it draws a chart of the states when the check passes. Do not restate its flags here; call it.

## Prove the check can still fail

A check you never saw fail proves nothing. Apply one of these edits to a scratch copy of `brief_sync.tla`, and confirm the named rule fails:

- In `WorkerSync`, replace `mark' = IF IsArchive(mark[i]) THEN [mark EXCEPT ![i] = "synced"] ELSE mark` with `mark' = [mark EXCEPT ![i] = "synced"]`. This is `recordArchiveSync` without its `syncableArchive` where clause, so a late sync overwrites an undone mark. `NoResurrectedArchiveAfterUndo` fails in 5 steps.
- In `QueuedMailArchive`, replace `mark[i] = "queued"` with `IsArchive(mark[i])`. This is `queuedMailArchive` without its `syncState = "queued"` term, so the list returns synced and failed archives. `QueuedImpliesArchivedMail` fails in 2 steps.
- In `Ingest`, add `mark' = [i \in Items |-> IF i \in present' THEN "none" ELSE mark[i]]` and drop `mark` from the `UNCHANGED` list. This is a publish that clears the marks of the items it re-lists. `IngestPreservesActiveMark` fails in 2 steps.

## Bounds

Three items: two mailbox items and one web item, so two attempts can be in flight at once and the mailbox filter is exercised. Marks, user commands, in-flight attempts and ingest membership are all finite. The model has 688 reachable states and depth 8, so it covers every interleaving inside those bounds, not unbounded numbers of items.

## Assumptions

- Every modeled mailbox item carries a non-empty account, so the account terms in `queuedMailArchive` collapse into `IsMail`. A mailbox item without an account is archived already synced by `checkedMark` and never queued; that path is not modeled.
- A web item archived by the user reaches syncState synced at once, and Undo on it is allowed, because `clearableMark` exempts it through the `notLike` term on the item id.
- A sync result is a late HTTP reply that the worker holds from the moment it read the list. The user can act at any point between the read and the reply.
- An ingest can re-list any subset of items and reuses item ids, and it never writes marks.

## Left out

Done and defer marks, deferral windows, mark ordering by `updatedAt`, the recency rule in `hidesItem` and `bucketOf`, the `updated: false` return value, auth on the handler, the ranked view, and everything in `apps/api/src/handler.ts` beyond how it exposes the two paths. The model also does not cover a stale reply that lands on a mark the user created again after Undo; see the next section.

## Known gap in the code

`recordArchiveSync` in `packages/database/src/brief-store.ts` finds its row by item id and `kind = "archive"` only. It carries no attempt token, so a reply from an older attempt can land on a newer row for the same item: archive, worker reads the queued list, Undo, archive the same item again, then the old reply writes synced onto the fresh queued mark. The new archive then shows as synced without a mailbox attempt of its own, `hidesItem` hides the item, and no queued row is left to retry. This needs an Undo and a re-archive inside one worker round trip. It is not one of the three rules above, because the user did archive the item again, so the model does not fail on it. Do not weaken a rule to hide it. If it is fixed by adding an attempt token to `syncableArchive` and the capability input, add a fourth invariant that a sync result applies only to the attempt it belongs to.

## When the code moves

The commit above is the last one at which the model was confirmed to describe the code. When the covered functions change, rerun the check, and move that commit forward only after you confirm each model action still matches the code it names. `/maintain-formal-verification-skill` does this pass.
