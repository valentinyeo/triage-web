---
name: verify-triage-web
description: Drive triage-web the way a user does, capture proof, and judge whether a change works. Use before claiming any triage-web change works, and when reading the Verifier workflow on a pull request.
---

# Verify triage-web

triage-web is the triage inbox app on the Rat Stack: a Foldkit page served by a Cloudflare Worker at https://triage-web.yeoux.net, a command-line surface in `apps/cli`, and the D1 tables in `packages/database`. Read `features/README.md` before driving anything.

Start from a clone of `valentinyeo/triage-web`. Set `VERIFY_REF` to the pull request head (for example `origin/pull/12/head` after fetching it) to check a change; it defaults to `origin/main`. everything below runs from a throwaway worktree so the checkout you were given is never modified. Read commands as literal. Keep quoted values and flags unchanged.

## Launch

No shared instance. Both instances this skill starts belong to the run and die in cleanup.

```sh
export RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
export ARTIFACTS="${TMPDIR:-/tmp}/triage-web-verify-$RUN_ID"
export CHECKOUT="${TMPDIR:-/tmp}/triage-web-checkout-$RUN_ID"
mkdir -p "$ARTIFACTS"
git worktree add --detach "$CHECKOUT" "${VERIFY_REF:-origin/main}"
cd "$CHECKOUT"
corepack enable && corepack prepare pnpm@11.3.0 --activate
pnpm install --frozen-lockfile
( cd apps/web && exec ./node_modules/.bin/vite dev --port 5173 --strictPort ) > "$ARTIFACTS/vite.log" 2>&1 &
echo $! > "$ARTIFACTS/vite.pid"
```

Ready means the server serves the rendered page, not that a port answers:

```sh
for attempt in $(seq 1 60); do
  curl -fsS http://127.0.0.1:5173/ -o "$ARTIFACTS/home.html" 2>/dev/null && break
  sleep 1
done
grep -q '<h1' "$ARTIFACTS/home.html" && echo READY
```

`pnpm dev` is the documented human path. It wraps vite in `portless`, which trusts a local certificate authority on first run, binds 443 and serves `https://triage-web.localhost`. That needs sudo and a browser trust store, so this skill calls vite directly on port 5173 instead.

Nothing else needs launching. The CLI needs a build, which each CLI journey builds once into its own worktree. The database journeys run the migration files into a temporary SQLite file.

## Doctor

Read-only. Run it before driving, and again whenever a page or command surprises you.

```sh
node --version
ss -ltn | grep -q ':5173 ' && echo PORT_5173_UP
grep -o '<title>[^<]*</title>' "$ARTIFACTS/home.html"
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://triage-web.yeoux.net/
```

A version below `24.18.0` fails the install, a missing `PORT_5173_UP` means another process owns the port or the launch died (read `$ARTIFACTS/vite.log`), a title other than `Triage Brief` means the wrong checkout is running, and a production status other than `302` to `cloudflareaccess.com` means the Worker or its Access policy is not in place.

## Drive

Pick one feature file from `features/` and run its journey literally. A proof covers the entry points that file lists, not the convenient one.

- Web and route behavior: `curl` against `http://127.0.0.1:5173`, then grep the served document.
- Command-line behavior: build once with `pnpm turbo run build --filter=@triage-web/cli`, then `node apps/cli/dist/cli.js <command>`.
- Database behavior: run every `packages/database/migrations/d1/*/migration.sql` in folder order into `sqlite3` and read the schema back.
- Deployment behavior: read the GitHub Actions run, then the live route.

There is no browser harness in this repo and no interactive control in the page yet. When the first interactive feature lands, add a browser driver to this section rather than asserting on markup alone.

## Evidence

Write every artifact under `$ARTIFACTS`, never inside the repository, and leave it there after cleanup.

A proof states the command, its exit code, and the observable result. For web evidence save the document body and the exact grep that matched. For CLI evidence save stdout, stderr and the exit code. For database evidence save the migration order and the table list. For deployment evidence save the run URL, the conclusion and the live status line.

Land the proof on the real path: the rendered page, the built binary, the real migration files, the deployed Worker. Do not read internal state from a test helper, and do not treat a green unit test as a proof of user behavior. The page has no controls yet, so a page proof is a document assertion plus the same document after client hydration; when controls arrive, capture the action and the resulting state.

Report an unreachable journey with the command that failed and the unmet precondition instead of a weaker assertion. A skipped entry point is reported as skipped, never as verified through another path.

## Cleanup

```sh
kill "$(cat "$ARTIFACTS/vite.pid")"
git worktree remove --force "$CHECKOUT"
```

Kill only the process this run started, by the pid it recorded. Never kill by process name, because the operator may be running `pnpm dev` at the same time. Cleanup removes the worktree and the process, never `$ARTIFACTS`.

## Helpers

None. Every step is a command in this file so the reader has nothing to reverse-engineer.

## Status of this skill

Written from the repository on 2026-11-22 and proven where the house rules of the ticketing session allowed: the database journey ran against a temporary SQLite file and returned the 15 tables, and the production route answered `302` to Cloudflare Access. The launch, doctor and page journeys were not executed on that machine because it forbids running package scripts, builds and tests; the render assertion they cover runs as `apps/web/test/home.test.ts` inside the `CI` workflow. Prove the launch and doctor commands on a machine allowed to run them, then drop this section.
