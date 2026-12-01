# File stats on the command line

`triage-web inspect-file <path>` reports how many bytes, characters, words and lines a file holds. It is the first capability wired to the CLI, it also answers to `stats`, and it exits non-zero with a reason when the path cannot be read.

## Sub-features

- `stats-command` prints the path and four counts for a readable file.
- `stats-alias` answers to `stats` and `inspect-file` with the same output.
- `stats-version` prints the CLI version on `--version`.
- `stats-help` lists the commands on `--help`.
- `stats-missing-path` exits `1` and names the path it could not read.

## How to get to it (user POV)

- Run `triage-web inspect-file <path>` from the terminal.
- Run `triage-web stats <path>` from the terminal.
- Run `node apps/cli/dist/cli.js inspect-file <path>` from the repository, which is the same binary before it is linked.
- Run `pnpm cli <command>`, which builds the CLI and then runs it.

## Driving it with the CLI

Preconditions:

- `$CHECKOUT` is the worktree from the launch, on the branch under test.
- `pnpm turbo run build --filter=@triage-web/cli` has run in `$CHECKOUT` and `apps/cli/dist/cli.js` exists.
- `$ARTIFACTS` is set.
- The sample file holds `one two three\nfour five\n` and nothing else.

- **Build once.** Run `pnpm turbo run build --filter=@triage-web/cli`. It exits `0` and `apps/cli/dist/cli.js` is present.
- **Prepare the sample.** Run `printf 'one two three\nfour five\n' > "$ARTIFACTS/sample.txt"`. The file holds two lines.
- **Read the counts.** Run `node apps/cli/dist/cli.js inspect-file "$ARTIFACTS/sample.txt"`. It exits `0` and prints the path followed by `bytes:      24`, `characters: 24`, `words:      5` and `lines:      2`.
- **Read the alias.** Run `node apps/cli/dist/cli.js stats "$ARTIFACTS/sample.txt"`. The output is identical to the previous command.
- **Read the help.** Run `node apps/cli/dist/cli.js --help`. It exits `0` and lists `inspect-file`.
- **Read the version.** Run `node apps/cli/dist/cli.js --version`. It exits `0` and prints a version number.
- **Read a missing path.** Run `node apps/cli/dist/cli.js inspect-file "$ARTIFACTS/absent.txt"`. It exits `1` and stderr names `absent.txt`.
- **Proof.** Run `{ node apps/cli/dist/cli.js inspect-file "$ARTIFACTS/sample.txt"; echo "exit $?"; node apps/cli/dist/cli.js inspect-file "$ARTIFACTS/absent.txt"; echo "exit $?"; } > "$ARTIFACTS/proof-cli.txt" 2>&1`. The file holds both outputs and both exit codes and survives cleanup.

## Gotchas

- The CLI runs from `dist`. `pnpm cli` builds first, a bare `node apps/cli/dist/cli.js` runs whatever was built last.
- Trailing newlines change the line count. Write the sample with `printf`, not with an editor that adds one.
- The error path prints `Could not read <path>: <reason>` on stderr and nothing on stdout. Capture both streams.
- Word and character counts follow the shared stats summary, so a file with multi-byte characters reports more bytes than characters. Use ASCII samples unless the journey is about that difference.
- The `stats` alias exists for typing speed only. Both names must keep identical output.
