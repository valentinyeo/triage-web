# Project context

Pi appends this file to its system prompt for sessions in this repo. This repo is `triage-web`, the triage inbox app built on the Rat Stack.

- **Checks run on GitHub, never on the server.** A commit runs nothing locally. The gate is the `CI` workflow (`.github/workflows/ci.yml`) on the pull request: `pnpm turbo run check test build`. Push, then read the run.
- `typecheck` and `check` run `@yielded/effect-tsrs` `0.2.3` with `--strict --type-check`, so TypeScript errors and Effect errors and warnings fail.
- Agent edit loop: `pnpm typecheck:fast` has no Effect diagnostics. Use `pnpm typecheck` or `pnpm check` for those.
- Domain terms: a **capability** is one named, schema-typed behavior; a **projection** turns capabilities into a CLI command, an HTTP API, an MCP toolkit, or code mode; the **fence** is the type-aware lint, the Effect language-service diagnostics, and the CI run that makes a bypass fail loudly.
- Current focus: the triage inbox. `AGENTS.md` owns the contract.
