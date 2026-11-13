// @effect-diagnostics nodeBuiltinImport:off -- These tests run the real oxlint binary against a temporary fixture.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const oxlint = path.join(repoRoot, "node_modules/.bin/oxlint");

const plugin = path.join(repoRoot, "scripts/oxlint-plugin-no-comments.ts");

const lint = (source: string) => {
  const directory = mkdtempSync(path.join(tmpdir(), "no-comments-fails-"));
  const file = path.join(directory, "one-comment.ts");
  const config = path.join(directory, ".oxlintrc.json");

  try {
    writeFileSync(
      config,
      JSON.stringify({
        jsPlugins: [plugin],
        rules: { "no-comments/no-comments": "error" },
      })
    );
    writeFileSync(file, source);

    const run = spawnSync(oxlint, ["-c", config, file], { encoding: "utf-8" });

    return { output: `${run.stdout}${run.stderr}`, status: run.status ?? -1 };
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
};

describe("the comment gate", () => {
  it("fails a file that carries one comment", () => {
    const oneComment = [
      "export const answer = 42;",
      "// this file explains itself with a comment",
      "",
    ].join("\n");

    const result = lint(oneComment);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("Comments are banned");
  });

  it("passes the same file once the comment is gone", () => {
    const result = lint(["export const answer = 42;", ""].join("\n"));

    expect(result.status).toBe(0);
  });
});
