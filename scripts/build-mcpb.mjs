#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { strToU8, zipSync } from "fflate";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "packages/mcp-server/package.json"), "utf8")
);
const version = pkg.version || "1.1.3";
const outDir = path.join(repoRoot, "dist/mcpb");
const serverOutFile = path.join(outDir, "server.cjs");
const mcpbOutFile = path.join(outDir, `siteready-mcp-${version}.mcpb`);

fs.mkdirSync(outDir, { recursive: true });

// Bundle stdio MCP server into a self-contained single CJS file for Desktop Extensions (.mcpb)
await build({
  entryPoints: [path.join(repoRoot, "packages/mcp-server/src/index.ts")],
  outfile: serverOutFile,
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  minify: false,
  logLevel: "info",
});

const serverCode = fs.readFileSync(serverOutFile);
const licenseBytes = fs.readFileSync(path.join(repoRoot, "LICENSE"));

const manifest = {
  manifest_version: "0.3",
  name: "siteready-ai",
  display_name: "SiteReady AI — llms.txt v2.1, WCAG 2.2 AA & EU Battery DPP",
  version,
  description:
    "100% stateless MIT MCP server for Nov 2026 llms.txt v2.1 generation, SSRF-guarded WCAG 2.2 AA DOM checks (~35% automated coverage), and EU Battery DPP SKU discovery.",
  author: {
    name: "SiteReady AI (AGI Scorecard)",
    url: "https://siteready.agiscorecard.com",
  },
  repository: {
    type: "git",
    url: "https://github.com/f-tiger/siteready-ai",
  },
  homepage: "https://siteready.agiscorecard.com/mcp",
  license: "MIT",
  server: {
    type: "node",
    entry_point: "server/index.cjs",
    mcp_config: {
      command: "node",
      args: ["${__dirname}/server/index.cjs"],
    },
  },
  tools: [
    {
      name: "audit_site_readiness",
      description:
        "Run stateless WCAG 2.2 AA DOM checks (~35% automated coverage) and Nov 2026 llms.txt v2.1 audit on any public HTTP(S) URL.",
    },
    {
      name: "preview_llms_txt",
      description:
        "Generate an injection-sanitized Nov 2026 llmstxt.org v2.1 llms.txt document via SSRF-guarded fetch.",
    },
    {
      name: "get_fix_pack_options",
      description:
        "Return one-time Fix-Pack tiers ($9.90 / $29 / $99) and prefilled scorecard URL.",
    },
    {
      name: "search_verified_eu_energy_skus",
      description:
        "Search published EU Battery Digital Product Passport SKUs (Regulation (EU) 2023/1542).",
    },
  ],
};

const zipBytes = zipSync(
  {
    "manifest.json": [strToU8(JSON.stringify(manifest, null, 2)), { level: 9 }],
    "server/index.cjs": [serverCode, { level: 9 }],
    LICENSE: [licenseBytes, { level: 9 }],
  },
  { level: 9 }
);

fs.writeFileSync(mcpbOutFile, zipBytes);
fs.rmSync(serverOutFile, { force: true });

console.log(
  `[build-mcpb] Created ${path.relative(repoRoot, mcpbOutFile)} (${(
    zipBytes.byteLength / 1024
  ).toFixed(1)} KiB)`
);
