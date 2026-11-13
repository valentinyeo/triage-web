import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function projectExtension(pi: ExtensionAPI) {
  pi.registerCommand("project-status", {
    description: "Show this project's task commands and law files.",
    handler: async (_args, ctx) => {
      const lines = [
        "law: AGENTS.md (via CLAUDE.md @AGENTS.md) · intent: VISION.md",
        "check: CI on the pull request (pnpm turbo run check test build) · fix: pnpm fix",
        "fence: GitHub Actions only; nothing runs on commit",
      ];
      if (ctx.hasUI) {
        ctx.ui.notify(lines.join("\n"), "info");
      } else {
        console.log(lines.join("\n"));
      }
    },
  });
}
