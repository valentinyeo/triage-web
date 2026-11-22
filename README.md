# triage-web

The triage inbox web app, built on the Rat Stack: Effect, Foldkit and Alchemy. This repo is the trimmed template. The old ranking page keeps working while this app is built.

## Where things are

- `apps/web`: the Foldkit UI and its server-rendered entry.
- `apps/cli`: the command-line surface for the same capabilities.
- `apps/infra`: the Alchemy stack that deploys the web app.
- `packages/capability`: contracts, `implement`, and the projections that turn a capability into a command or a protocol.
- `packages/core`: the app's capability contracts and handlers.
- `packages/database`: the database cartridge.
- `packages/motion`: easing, tweens and springs for Foldkit apps.

## Commands

- `pnpm install`: install with pnpm 11.3.0.
- `pnpm dev`: run the web app locally.
- `pnpm check`: the local fence, typecheck, lint and format.
- `pnpm turbo run check test build`: the same work CI runs on a pull request.
- `pnpm fix`: format and apply lint fixes.

## Checks

Checks run on GitHub, never on the server. A commit runs nothing. The `CI` workflow runs `pnpm turbo run check test build` on every pull request and on `main`. A red run blocks the merge.

The fence is the type-aware lint, the Effect language-service diagnostics and the CI run. Do not silence a diagnostic to get green. Fix the cause, or record a real boundary with a reasoned directive.

The `Verifier` workflow judges every pull request with an independent model through Token Ladder `ladder-call`, drove against the map in `.claude/skills/verify-triage-web/`, and comments its answer on the pull request. It needs one Token Ladder lane key as a repository secret (`DEEPSEEK_API_KEY`, `OPENCODE_API_KEY`, `AI_GATEWAY_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY` or `CURSOR_API_KEY`); until one is set the run records a skip instead of calling a model.

## Deploy

Deploys run on GitHub, never on the server. The `Deploy` workflow runs `alchemy deploy` on every merge to `main`, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. The app serves at https://triage-web.yeoux.net, behind the same Cloudflare Access application as https://triage.yeoux.net.

The Worker keeps the fixed name `triage-web`, so a deploy that starts from cold state reads that Worker back and adopts it instead of uploading a second one. The stack keeps its state beside the stack (`apps/infra/.alchemy/state`) and the workflow carries that directory between runs in the Actions cache. Alchemy's own Cloudflare state store puts an auth token in a Cloudflare Secrets Store, and the scoped deploy key has no Secrets Store permission, so that store cannot be bootstrapped from CI. Every resource is still read back and adopted by name, so a lost cache re-attaches the existing Worker instead of replacing it.
