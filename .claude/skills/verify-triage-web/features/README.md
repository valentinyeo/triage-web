# triage-web verification map

This directory is the maintained source for verifying the user-facing behavior of triage-web. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch through `.claude/skills/verify-triage-web/SKILL.md` and export `RUN_ID`, `ARTIFACTS` and `CHECKOUT` from it.
- Drive a checkout the run created (`$CHECKOUT` from `origin/main` or the pull request head). Never drive the operator's checkout.
- Serve the web app on `http://127.0.0.1:5173` with a launcher that dies in cleanup.
- Put `sqlite3`, `curl`, `node` and `gh` on `PATH`; some journeys need no more than one of them.
- Run the doctor check and require the `Triage` title before trusting a page assertion.
- Never drive an instance another run started.

## Driving conventions

- Start every journey from the baseline state unless its preconditions say otherwise.
- Treat every command as literal. Keep quoted paths and flags unchanged.
- Assert on the rendered document and on command output, not on internal test helpers.
- `sqlite3` journeys use a database file inside `$ARTIFACTS` and remove nothing else.
- `gh` journeys read the run; they never re-run, cancel or dispatch a deploy.
- Restore any file a journey edits. Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- Page proof is the saved document plus the exact grep that matched.
- Command proof is the command, stdout, stderr and the exit code.
- Database proof is the migration order and the table list read back.
- Deployment proof is the workflow run conclusion plus the live status line.
- Record the feature ID and entry point used with every artifact.
- Report an unreachable journey with the attempted command and the unmet precondition.
- Never report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with <harness>` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Home page](./home-page.md) covers the only screen the app serves today, its title, heading and copy, and the hydration the client performs.
- [File stats on the command line](./cli-inspect-file.md) covers the `inspect-file` capability, its `stats` alias, and its failure on a missing path.
- [Inbox tables](./inbox-schema.md) covers the D1 tables and the legacy ranking tables the migrations create.
- [Deploy and live route](./deploy.md) covers the deploy workflow, the fixed Worker name, and what the public URL answers.

## Not in the map yet

- The inbox ingest endpoint and any HTTP API: `INGEST_TOKEN` is set on the repository, but no route, handler or contract for it exists on `main`.
- The inbox screen: the page serves a shell with the heading `Triage` and one line of copy. Journeys arrive with the first feature that adds controls.
- Sign-in and Cloudflare Access: covered only as the `deploy` journey's live status line, because driving the login needs the operator's credentials.
