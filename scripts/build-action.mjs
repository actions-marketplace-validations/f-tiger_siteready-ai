#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const outDir = path.join(repoRoot, "dist/action");
const outFile = path.join(outDir, "index.mjs");

fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(repoRoot, "tools/ci-action/run-siteready-action.mjs")],
  outfile: outFile,
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  minify: true,
  banner: {
    js: 'import { createRequire as __srCreateRequire } from "node:module"; const require = __srCreateRequire(import.meta.url);',
  },
  logLevel: "info",
});

const stat = fs.statSync(outFile);
console.log(
  `[build-action] Bundled ${path.relative(repoRoot, outFile)} (${(stat.size / 1024).toFixed(1)} KiB)`
);
