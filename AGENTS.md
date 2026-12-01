# Agent instructions

This file is repo law for agents and contributors. Read it before substantial work. `VISION.md` describes intent and does not override this file.

## Stack contract

- pnpm workspaces and Turborepo over `apps/*` and `packages/*`.
- Node `>=24.18.0` and pnpm `11.3.0`. Do not replace pnpm with npm or Bun for installs.
- Effect `4.1.2`, Foldkit `0.170.0`, XState `6.0.0-beta.1` with `@xstate/effect` `1.0.0-beta.0`, Alchemy `2.0.0-beta.85`, TypeScript `7.0.2`, Oxlint `1.92.0` and Oxfmt `0.77.0`. Keep dependencies exact.
- `@yielded/effect-tsrs` `0.2.3` runs `typecheck` and `check` with `--strict --type-check`, so Effect warnings and TypeScript errors fail.
- `@effect/vitest` `4.1.2` for every Effect test. `Effect.run*` in test files is a lint error.
- Alchemy declares every cloud resource in `apps/infra/alchemy.run.ts`.

## Packages

- `@triage-web/capability` (`packages/capability`): `defineContract`, `implement`, and the command, HTTP, toolkit, RPC and code-mode projections.
- `@triage-web/core` (`packages/core`): the app's contracts and handlers.
- `@triage-web/database` (`packages/database`): the D1 database cartridge and the `RunLog` service.
- `@triage-web/motion` (`packages/motion`): motion primitives and the Foldkit adapter.
- `@triage-web/web` (`apps/web`): Foldkit UI, server-rendered through the Vite plugin.
- `@triage-web/cli` (`apps/cli`): the command-line composition.
- `@triage-web/infra` (`apps/infra`): the Alchemy stack.

## Build and test

Checks run on GitHub, never on the server. A commit runs nothing.

- `pnpm turbo run check test build` is the gate. CI runs it on every pull request and on `main`.
- `pnpm turbo run typecheck` checks Effect and TypeScript diagnostics.
- `pnpm test` runs every package's tests.
- `pnpm fix` formats and applies lint fixes.

## Rules

- Fix a diagnostic. Do not silence it. A real boundary gets a reasoned directive.
- No code comments. `no-comments/no-comments` fails the lint with no bypass: a prose note and a `SAFETY:` note fail like any other comment, and only a tool directive that carries its reason after `--` stays.
- No type assertions. `anti-slop/no-type-assertion` fails the lint. The one seam is `packages/capability/src/casts.ts`, where each boundary claim is a named function with a reason.
- Errors carry codes, never message text, addresses or raw output.
- A change to what a user can do updates the matching file under `.claude/skills/verify-triage-web/features/` in the same pull request.
- Do not add a paid service or a paid call without Valentin's yes.
- One pull request per ticket. Merge with a merge commit, not a squash.
