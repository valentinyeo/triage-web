import { defineConfig } from "vite";

export default defineConfig({
  build: {
    emptyOutDir: true,
    lib: {
      entry: "src/cli.ts",
      fileName: () => "triage-web.mjs",
      formats: ["es"],
    },
    minify: false,
    outDir: "bundle",
    rolldownOptions: {
      output: {
        entryFileNames: "triage-web.mjs",
        inlineDynamicImports: true,
      },
    },
    ssr: true,
    target: "node24",
  },
  ssr: { noExternal: true },
});
