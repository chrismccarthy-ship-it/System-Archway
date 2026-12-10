import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Archway ships as self-contained HTML files that open from a double-click.
// The console follows the same rule: everything is inlined into dist/index.html,
// which postbuild copies to ../agent-ops.html next to archway.html.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: "./",
  build: {
    target: "es2020",
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    reportCompressedSize: false,
  },
});
