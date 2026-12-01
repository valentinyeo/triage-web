# Deploy and live route

Every merge to `main` deploys the stack from GitHub Actions with Alchemy. The Worker keeps the fixed name `triage-web`, serves https://triage-web.yeoux.net behind the same Cloudflare Access application as the ranking page, and a deploy that starts from cold state adopts the existing Worker instead of uploading a second copy.

## Sub-features

- `deploy-workflow` runs `alchemy deploy --stage production` on every push to `main`.
- `deploy-state` carries `apps/infra/.alchemy/state` between runs through the Actions cache.
- `deploy-worker-name` keeps the Worker named `triage-web` so a cold deploy adopts it.
- `live-route` answers on `https://triage-web.yeoux.net`.
- `live-access` sends a session without Access credentials to the Cloudflare Access login.

## How to get to it (user POV)

- Merge a pull request into `main` and read the `Deploy` run on GitHub.
- Open https://triage-web.yeoux.net/ and pass the Cloudflare Access login.
- Run `pnpm infra:deploy` from a local clone when an operator deploys by hand.

## Driving it with gh

Preconditions:

- `gh` is authenticated for `valentinyeo/triage-web`.
- The commit under test is on `main`.
- `curl` is on `PATH`.
- `$ARTIFACTS` is set.

- **Find the run.** Run `gh run list --repo valentinyeo/triage-web --workflow deploy.yml --limit 5`. The newest run names the commit that was merged.
- **Read the conclusion.** Run `gh run view --repo valentinyeo/triage-web "$(gh run list --repo valentinyeo/triage-web --workflow deploy.yml --limit 1 --json databaseId --jq '.[0].databaseId')"`. It prints the run and its conclusion; success is the expected state after a merge.
- **Read the worker name.** Run `grep -n 'name: "triage-web"' apps/infra/alchemy.run.ts`. It prints the line inside the `Website.Foldkit` declaration.
- **Read the route.** Run `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://triage-web.yeoux.net/`. It prints `302` and a `cloudflareaccess.com` login URL when no session cookie is sent, which is the expected answer for an anonymous request.
- **Prove Access is the author of the answer.** Run `curl -sS -D - -o /dev/null https://triage-web.yeoux.net/ | grep -i '^location:'`. The header names `cloudflareaccess.com`.
- **Proof.** Run `gh run list --repo valentinyeo/triage-web --workflow deploy.yml --limit 1 --json databaseId,headSha,conclusion,url > "$ARTIFACTS/proof-deploy.json"` and `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://triage-web.yeoux.net/ >> "$ARTIFACTS/proof-deploy.json"`. Both survive cleanup.

## Gotchas

- The live URL answers `302` to Access before the Worker runs. Use it as proof that the route and the Access policy exist, never as proof that the page renders.
- Deploy needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` on the repository. A missing secret fails the run with an Alchemy auth error, not a build error.
- The cache key carries `${{ github.run_id }}` with a restore prefix, so the first run after a cache eviction starts cold. Adoption by name is what keeps that safe; a renamed Worker uploads a second one.
- Alchemy's own Cloudflare state store needs a Secrets Store permission the scoped deploy key does not have. A run that tries to bootstrap it is a configuration mistake, not a flake.
- Never dispatch or re-run a deploy to make a journey pass. Read the run the merge produced.
- A `workflow_dispatch` run deploys the branch it is started on. Do not use it to check a pull request.
