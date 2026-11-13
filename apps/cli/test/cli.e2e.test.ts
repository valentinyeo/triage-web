// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off newPromise:off globalTimers:off -- Black-box tests of the built binary: they spawn dist/cli.js as a child process and assert on stdout, stderr, and exit codes. Node built-ins and a Promise-based stdio conversation are the right tools at that boundary, so the Effect-native diagnostics are off here.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "@effect/vitest";

const cliDir = path.resolve(import.meta.dirname, "..");

const cliPath = path.join(cliDir, "dist", "cli.js");

const run = (...args: readonly string[]) =>
  spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf-8",
  });

describe("triage-web cli", () => {
  it("prints help", () => {
    const result = run("--help");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("triage-web");
  });

  it("reports file stats through the stats command", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "triage-web-cli-"));
    const file = path.join(directory, "note.txt");

    writeFileSync(file, "one two three\nfour five\n");

    try {
      const result = run("stats", file);

      expect(result.status).toBe(0);
      expect(result.stdout).toContain("words:");
      expect(result.stdout).toContain("words:      5");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});
