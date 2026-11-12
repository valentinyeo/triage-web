# Project context

Pi appends this file to its system prompt for sessions in this repo. This repo is `triage-web`, the triage inbox app built on the Rat Stack.

- **Checks run on GitHub, never on the server.** A commit runs nothing locally: there are no git hooks, no hook installer, and no agent guard. The gate is the `CI` workflow (`.github/workflows/ci.yml`) on the pull request: `pnpm turbo run check test build`. Push, then read the run.
- `typecheck` and `check` run `@yielded/effect-tsrs` `0.2.3` with `--strict --type-check`, so TypeScript errors and Effect errors and warnings fail. Without `--type-check`, this version checks only Effect diagnostics. It bundles tsrs `8f135f106a63`, contained in plain tsrs `0.20.0`. Patched TypeScript `7.0.2` / `@effect/tsgo` `0.67.5` runs through `typecheck:tsc` and `typecheck:parity` at the switch and on checker bumps, not on every CI run. Report any checker disagreement.
- Agent edit loop: `pnpm typecheck:fast` keeps plain tsrs `0.20.1-ts7.1.0-beta`, targeting TypeScript `7.1.0-beta`. It still has no Effect diagnostics; use `typecheck` or `check` for those.
- Validation gate: `pnpm turbo run check test build`, run by CI on the pull request. A red run blocks the merge; fixing it is your work.
- Domain terms: a **capability** (`defineCapability` in `packages/core`) is one named, schema-typed behavior; a **projection** (`packages/capability`) turns capabilities into a CLI command, an HTTP API, an MCP toolkit, or code mode; the **fence** is the type-aware lint, the Effect language-service diagnostics, and the CI run that makes a bypass fail loudly.
- Active constraint: XState `6.0.0-alpha.71` and `@xstate/effect` `1.0.0-alpha.10` move together. Invoked Effect errors carry `EffectFailure<E>`; preserve `event.error.cause` and lift it with `Effect.failCause`. Use the compiled `@xstate/effect/oxlint` rule at error severity. `AGENTS.md` owns the Stack contract.
- Current focus: the triage inbox. `AGENTS.md` owns the contract, `docs/` in the triage repo owns the plan.

## Brain procedures

`.brain/` is the agent-connected project brain (PARA: projects, areas, resources, archives).

- Organize by usefulness — ask: where will this be useful next?
- Keep notes atomic, linked, source-grounded, authored as `.svx`.
- Capture only durable decisions, terms, tradeoffs, gotchas, sources, questions, and review feedback.
- Refine captures into graph edges, backlinks, summaries, and canonical concepts.
- Express knowledge as code, docs, decisions, UI, issues, or plans. Storage is not the goal; output is.
- No PKM ceremony, no append-only logs as truth, no generic static-site sludge.
