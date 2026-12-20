#!/usr/bin/env node
import process from "node:process";
import { runSiteAudit } from "./index.js";

function printHelp() {
  console.log(`@siteready/core-audit — Stateless llms.txt v2.1, WCAG 2.2 AA DOM & AI Commerce CLI

Usage:
  siteready-audit check <https://example.com> [--json]
  siteready-audit <https://example.com> [--json]

Full IDE Fix-Packs & live compliance badges:
  https://siteready.agiscorecard.com/ai-agent-readiness-checker?utm_source=npm_cli&utm_medium=terminal
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    printHelp();
    return;
  }

  const asJson = args.includes("--json");
  const filtered = args.filter((a) => a !== "--json" && a !== "check");
  const targetUrl = filtered[0];
  if (!targetUrl) {
    console.error("Missing required public HTTP(S) URL.");
    process.exitCode = 1;
    return;
  }

  const report = await runSiteAudit(targetUrl);
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`SiteReady AI Core Audit — ${report.url}`);
  console.log(
    `WCAG 2.2 AA DOM : ${report.wcag.passedChecks}/${report.wcag.totalChecks} checks passed (${report.wcag.issueCounts.errors} errors, ${report.wcag.issueCounts.warnings} warnings)`
  );
  console.log(
    `llms.txt v2.1   : ${report.llmsTxt.linkCount} sanitized relative links across ${report.llmsTxt.sections.length} sections (zero ## Optional)`
  );
  if (report.aiCommerce) {
    console.log(
      `AI Commerce     : ${report.aiCommerce.platformLabel} (${report.aiCommerce.detectedPlatform}, ${report.aiCommerce.findings.length} finding(s))`
    );
  }
  for (const issue of report.wcag.issues.slice(0, 6)) {
    console.log(
      `  - [${issue.severity.toUpperCase()}] ${issue.ruleId} (${issue.wcagCriterion}): ${issue.message}`
    );
  }
  console.log(`\nDisclaimer: ${report.wcag.disclaimer}`);
  console.log(
    `Interactive scorecard & Fix-Packs: https://siteready.agiscorecard.com/ai-agent-readiness-checker?url=${encodeURIComponent(
      report.url
    )}&utm_source=npm_cli&utm_medium=terminal`
  );
}

main().catch((err) => {
  console.error(
    `[siteready-audit] ERROR: ${err instanceof Error ? err.message : String(err)}`
  );
  process.exitCode = 1;
});
