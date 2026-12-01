# Sending a saved run from the command line

`triage-web ingest-run <folder>` reads one finished ranking run folder and sends it to the API through the same `ingest` contract the HTTP routes use. It prints `items=<n> seq=<n>` and never prints inbox text, names, addresses or numbers. The CLI also ships as one file on the `cli-latest` GitHub release, so a timer can run it with plain `node`.

## Sub-features

- `ingest-run-counts` prints `items=<n> seq=<n>` after a send.
- `ingest-run-missing-folder` exits `1` and says `no such folder`, printing no data.
- `ingest-run-broken-folder` exits `1` and names the file it could not read, printing no data.
- `ingest-run-contract` sends the same payload shape as `triage-web ingest`.
- `cli-release-asset` publishes `triage-web.mjs` and its checksum on the `cli-latest` release after a push to `main`.
- `cli-bundle-run` runs the release file with plain `node` and no install step.

## How to get to it (user POV)

- Run `node apps/cli/dist/cli.js ingest-run <folder>` from a checkout.
- Run `node triage-web.mjs ingest-run <folder>` on the downloaded release file.
- Watch the `release-cli.yml` workflow run after a push to `main`.
- Read the release at `https://github.com/valentinyeo/triage-web/releases/tag/cli-latest`.

## Driving it with the CLI

Preconditions:

- `$CHECKOUT` is the worktree from the launch.
- `pnpm turbo run build --filter=@triage-web/cli` has run in `$CHECKOUT`.
- `$ARTIFACTS` is set and holds an empty folder and a copy of the safe fixtures with one file replaced.
- Never point a run at a real saved run folder. Use a redacted copy only.

- **Read the commands.** Run `node apps/cli/dist/cli.js --help`. It exits `0` and lists `ingest-run`.
- **Read a missing folder.** Run `node apps/cli/dist/cli.js ingest-run "$ARTIFACTS/absent"; echo "exit $?"`. It prints `Could not read saved run ...: no such folder` on stderr and `exit 1`, and stdout stays empty.
- **Read a broken folder.** Copy a safe fixture folder into `$ARTIFACTS/run`, write `{"items": "not a list"}` to `$ARTIFACTS/run/priorities.json`, then run `node apps/cli/dist/cli.js ingest-run "$ARTIFACTS/run"; echo "exit $?"`. It prints `priorities.json` on stderr and `exit 1`.
- **Read the counts.** With `INGEST_TOKEN` set and the API reachable, run `node apps/cli/dist/cli.js ingest-run "$ARTIFACTS/run"`. It prints one line, `items=<n> seq=<n>`, and nothing else.
- **Read the release.** Run `gh release view cli-latest --repo valentinyeo/triage-web --json assets`. The list holds `triage-web.mjs` and `triage-web.mjs.sha256`.
- **Read the downloaded file.** Run `node "$ARTIFACTS/triage-web.mjs" --help`. It exits `0` and lists the same commands.
- **Proof.** Run `{ node apps/cli/dist/cli.js ingest-run "$ARTIFACTS/absent"; echo "exit $?"; gh release view cli-latest --repo valentinyeo/triage-web --json assets; } > "$ARTIFACTS/proof-cli-ingest-run.txt" 2>&1`. The file holds the refusal, its exit code and the asset list, and survives cleanup.

## Gotchas

- The command sends real data to the live API. Only the owner points it at a real saved run folder.
- Output holds counts only. A run that prints a subject, a name or an address has leaked private inbox data.
- `--help` is the only journey that needs no token.
- The release tag is `cli-latest` and it is replaced on every qualifying push, so the asset URL stays stable and its contents move.
- The bundle is built on the GitHub runner. Building it on the server is not part of this journey.
