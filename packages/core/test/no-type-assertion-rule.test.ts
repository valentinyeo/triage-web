// @effect-diagnostics nodeBuiltinImport:off -- These tests run the real oxlint binary against temporary fixtures.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const oxlint = path.join(repoRoot, "node_modules/.bin/oxlint");

const plugin = path.join(repoRoot, "tools/oxlint/anti-slop/index.ts");

const lint = (source: string) => {
  const directory = mkdtempSync(path.join(tmpdir(), "no-type-assertion-"));
  const config = path.join(directory, "oxlint.json");
  const file = path.join(directory, "fixture.ts");

  try {
    writeFileSync(
      config,
      JSON.stringify({
        jsPlugins: [{ name: "anti-slop", specifier: plugin }],
        rules: { "anti-slop/no-type-assertion": "error" },
      })
    );
    writeFileSync(file, source);

    const result = spawnSync(oxlint, ["-c", config, "--no-ignore", file], {
      cwd: repoRoot,
      encoding: "utf-8",
    });

    return {
      output: `${result.stdout}${result.stderr}`,
      status: result.status ?? -1,
    };
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
};

describe("anti-slop/no-type-assertion", () => {
  it("reports an assertion that trusts a hand-written claim", () => {
    const result = lint(
      [
        "const wide: string | number = 1;",
        "export const narrow = wide as number;",
        "",
      ].join("\n")
    );

    expect(result.output).toContain("no-type-assertion");
    expect(result.status).not.toBe(0);
  });

  it("reports an angle-bracket assertion as well as a chained one", () => {
    const result = lint(
      [
        "const wide: string | number = 1;",
        "export const narrow = <number>wide as unknown as number;",
        "",
      ].join("\n")
    );

    expect(result.output).toContain("no-type-assertion");
    expect(result.status).not.toBe(0);
  });

  it("allows a const assertion", () => {
    const result = lint('export const pair = ["a", "b"] as const;\n');

    expect(result.status).toBe(0);
  });
});
