# Saved inbox fixtures

The new inbox app reads the ranking pipeline's saved run folders. Those files are the private inbox. None of them may enter the repo as they are.

## The typed model

`packages/core/src/inbox/model.ts` holds one Effect Schema per saved record:

- `RankedRowSchema`: one ranked inbox item, flat as `ranked.json` writes it.
- `InboxItemSchema`: the app model, a row plus its `JudgementSchema`.
- `MessageSchema`: one message inside a topic member or to-do.
- `JudgementSchema`: band, category, confidence, reply and noise scores, score and why.
- `TopicSchema` with `TopicMemberSchema` and `TopicSummarySchema`: a priorities topic.
- `TodoSchema`: one to-do.
- `LabelsFileSchema`, `RankedFileSchema`, `PrioritiesFileSchema`, `TodosFileSchema`: the files as saved.
- `ActionSchema`: one label or archive action built from `labels.json`.
- `RunSchema` and `SourceHealthSchema`: the run and one row per source.

`toInboxItems` and `toActions` build the app model from the saved files. Nothing else may parse the raw JSON.

## Redaction

`redactSavedRun` in `packages/core/src/inbox/redact.ts` swaps every private value:

- people, including the sender and the summary authors, become `Person N`; Valentin becomes `Owner`.
- email addresses become `personN@example.invalid` or `accountN@example.invalid`.
- phone numbers become `+1555000NNNN`.
- subjects, message text, summaries and error text become `<kind> N (redacted)`.
- URLs become `https://example.invalid/N`; thread ids and tags become `thread-N` and `group-N`.
- scores, timestamps, categories, bands and counts stay real.

`findLeaks` takes every private value from the saved run and refuses the write if any of them survived. The fixture test also checks that the committed files hold no real email or phone number.

## Fixtures

`packages/core/test/fixtures/inbox` holds the safe copies of the three latest saved ranking files, `ranked.json`, `priorities.json` and `todos.json`, plus `labels.json` and `run.json` from the same saved run. `packages/core/test/fixtures/inbox-broken` holds one deliberately broken copy for the failure test.

To rebuild them from a saved run:

```
pnpm --filter @triage-web/core build
node packages/core/scripts/redact-inbox.ts ~/.local/state/inbox-rank/<date-HHMM> packages/core/test/fixtures/inbox
pnpm fix
```

The raw run folder stays where it is. Only the redacted copies are written and committed.

## Tests

`packages/core/test/inbox-fixtures.test.ts` reads every file in the fixture folder, checks that each one was consumed, and asserts that items, messages, judgements, topics, to-dos, actions, the run and source health all decoded. It also reads `fixtures/inbox-broken/ranked.json` and expects a `FixtureReadError` that names the file and the broken field.

`packages/core/test/inbox-redact.test.ts` proves the redaction on its own: names, text, emails and phones are swapped, one person keeps one alias across files, and no private value survives.
