#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  WCAG_AUTOMATED_DISCLAIMER,
  runSiteAudit,
  validateOutboundUrl,
} from "@siteready/core-audit";

const DEFAULT_TIMEOUT_MS = 6_000;
const MAX_LLMS_TXT_BYTES = 524_288; // 512 KiB
const SITEREADY_ORIGIN = "https://siteready.agiscorecard.com";
const GS1_AI_SET_82_RE = /^[!"%&'()*+,\-./0-9:;<=>?_A-Za-z]{1,20}$/;
export const PR_STICKY_COMMENT_MARKER = "<!-- siteready-ai-audit-comment -->";

function parseBoolFlag(value, defaultValue = false) {
  if (value === undefined || value === null || value === "") {
    return defaultValue;
  }
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "n", "off"].includes(normalized)) return false;
  return defaultValue;
}

function parseOptionalInt(value) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const n = Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`Expected non-negative integer, received "${value}".`);
  }
  return n;
}

export function parseCliArgs(argv = process.argv.slice(2), env = process.env) {
  const opts = {
    url: env.INPUT_URL ?? "",
    htmlFile: env.INPUT_HTML_FILE ?? "",
    dppGtin: env.INPUT_DPP_GTIN ?? "",
    dppSerial: env.INPUT_DPP_SERIAL ?? "",
    dppBatch: env.INPUT_DPP_BATCH ?? "",
    dppCsv: env.INPUT_DPP_CSV ?? "",
    requireLlmsTxt: parseBoolFlag(env.INPUT_REQUIRE_LLMS_TXT, false),
    failOnWcagErrors: parseBoolFlag(env.INPUT_FAIL_ON_WCAG_ERRORS, false),
    maxWcagErrors: parseOptionalInt(env.INPUT_MAX_WCAG_ERRORS),
    postPrComment: parseBoolFlag(env.INPUT_POST_PR_COMMENT, false),
    sarifFile: env.INPUT_SARIF_FILE ?? "",
    githubToken: env.INPUT_GITHUB_TOKEN ?? env.GITHUB_TOKEN ?? "",
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case "--url":
        opts.url = next ?? "";
        i += 1;
        break;
      case "--html-file":
        opts.htmlFile = next ?? "";
        i += 1;
        break;
      case "--dpp-gtin":
        opts.dppGtin = next ?? "";
        i += 1;
        break;
      case "--dpp-serial":
        opts.dppSerial = next ?? "";
        i += 1;
        break;
      case "--dpp-batch":
        opts.dppBatch = next ?? "";
        i += 1;
        break;
      case "--dpp-csv":
        opts.dppCsv = next ?? "";
        i += 1;
        break;
      case "--require-llms-txt":
        opts.requireLlmsTxt =
          next && !next.startsWith("--") ? parseBoolFlag(next, true) : true;
        if (next && !next.startsWith("--")) i += 1;
        break;
      case "--fail-on-wcag-errors":
        opts.failOnWcagErrors =
          next && !next.startsWith("--") ? parseBoolFlag(next, true) : true;
        if (next && !next.startsWith("--")) i += 1;
        break;
      case "--max-wcag-errors":
        opts.maxWcagErrors = parseOptionalInt(next);
        i += 1;
        break;
      case "--post-pr-comment":
        opts.postPrComment =
          next && !next.startsWith("--") ? parseBoolFlag(next, true) : true;
        if (next && !next.startsWith("--")) i += 1;
        break;
      case "--sarif-file":
        opts.sarifFile = next ?? "";
        i += 1;
        break;
      case "--json":
        opts.json = true;
        break;
      default:
        if (!arg.startsWith("-") && !opts.url) {
          opts.url = arg;
        }
        break;
    }
  }

  return opts;
}

export function validateGtin14Mod10(rawInput) {
  const digits = String(rawInput ?? "").trim();
  if (!digits) {
    return { valid: false, gtin14: "", error: "GTIN is required." };
  }
  if (!/^\d+$/.test(digits)) {
    return { valid: false, gtin14: "", error: "GTIN must contain ASCII digits only (0-9)." };
  }
  if (![8, 12, 13, 14].includes(digits.length)) {
    return {
      valid: false,
      gtin14: "",
      error: `GTIN length must be 8, 12, 13, or 14 digits (got ${digits.length}).`,
    };
  }
  const payload = digits.slice(0, -1);
  const actualCheckDigit = Number.parseInt(digits.slice(-1), 10);
  let weightedSum = 0;
  for (let i = 0; i < payload.length; i += 1) {
    const posFromRight = payload.length - 1 - i;
    const digit = Number.parseInt(payload[i], 10);
    weightedSum += digit * (posFromRight % 2 === 0 ? 3 : 1);
  }
  const expectedCheckDigit = (10 - (weightedSum % 10)) % 10;
  if (actualCheckDigit !== expectedCheckDigit) {
    return {
      valid: false,
      gtin14: "",
      error: `GTIN Modulo-10 check digit mismatch: expected ${expectedCheckDigit}, got ${actualCheckDigit}.`,
    };
  }
  return { valid: true, gtin14: digits.padStart(14, "0") };
}

export function verifyDppGs1({ dppGtin, dppSerial, dppBatch }) {
  const gtinRaw = String(dppGtin ?? "").trim();
  if (!gtinRaw) return null;

  const gtinCheck = validateGtin14Mod10(gtinRaw);
  if (!gtinCheck.valid) {
    return {
      valid: false,
      gtin14: "",
      digitalLinkPath: "",
      digitalLinkUrl: "",
      issues: [gtinCheck.error],
    };
  }

  const issues = [];
  const serial = String(dppSerial ?? "").trim();
  const batch = String(dppBatch ?? "").trim();
  if (serial && !GS1_AI_SET_82_RE.test(serial)) {
    issues.push("dpp_serial violates GS1 AI (21) Character Set 82 or 20-char length cap.");
  }
  if (batch && !GS1_AI_SET_82_RE.test(batch)) {
    issues.push("dpp_batch violates GS1 AI (10) Character Set 82 or 20-char length cap.");
  }

  let digitalLinkPath = `/01/${gtinCheck.gtin14}`;
  if (serial && issues.length === 0) {
    digitalLinkPath += `/21/${encodeURIComponent(serial)}`;
  } else if (batch && issues.length === 0) {
    digitalLinkPath += `/10/${encodeURIComponent(batch)}`;
  }

  return {
    valid: issues.length === 0,
    gtin14: gtinCheck.gtin14,
    digitalLinkPath: issues.length === 0 ? digitalLinkPath : "",
    digitalLinkUrl: issues.length === 0 ? `${SITEREADY_ORIGIN}${digitalLinkPath}` : "",
    issues,
  };
}

export function parseCsvRecords(rawText) {
  const text = String(rawText ?? "").replace(/^\uFEFF/, "");
  const records = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && !fieldStarted && field.trim().length === 0) {
      inQuotes = true;
      fieldStarted = true;
      field = "";
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
      fieldStarted = false;
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        records.push(row);
      }
      row = [];
      field = "";
      fieldStarted = false;
    } else {
      if (ch !== " " && ch !== "\t") {
        fieldStarted = true;
      }
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error("dpp_csv contains an unterminated quoted field.");
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    records.push(row);
  }
  return records;
}

export function verifyDppBomCsv(csvFilePath) {
  const cleanPath = String(csvFilePath ?? "").trim();
  if (!cleanPath) return null;
  const resolved = path.resolve(cleanPath);
  const raw = fs.readFileSync(resolved, "utf8");
  const records = parseCsvRecords(raw);
  if (records.length < 2) {
    throw new Error("dpp_csv must include a header row and at least 1 SKU row.");
  }
  if (records.length > 501) {
    throw new Error(`dpp_csv exceeds 500-row batch limit (${records.length - 1} rows).`);
  }
  const headers = records[0].map((h) => h.trim().toLowerCase());
  const idxOf = (names) => headers.findIndex((h) => names.includes(h));
  const gtinIdx = idxOf(["gtin", "gtin14", "ean", "upc"]);
  if (gtinIdx < 0) {
    throw new Error("dpp_csv header must contain a `gtin` (or `ean`/`gtin14`) column.");
  }
  const skuIdx = idxOf(["sku", "model", "id"]);
  const serialIdx = idxOf(["serial", "sn", "dpp_serial"]);
  const batchIdx = idxOf(["batch", "lot", "dpp_batch"]);

  const rows = records.slice(1).map((cols, i) => {
    const sku = (skuIdx >= 0 ? cols[skuIdx] : "") || `ROW-${i + 1}`;
    const check = verifyDppGs1({
      dppGtin: cols[gtinIdx] ?? "",
      dppSerial: serialIdx >= 0 ? cols[serialIdx] ?? "" : "",
      dppBatch: batchIdx >= 0 ? cols[batchIdx] ?? "" : "",
    }) || {
      valid: false,
      gtin14: "",
      digitalLinkPath: "",
      digitalLinkUrl: "",
      issues: ["GTIN is required."],
    };
    return { sku, ...check };
  });

  const passedCount = rows.filter((r) => r.valid).length;
  const failedRows = rows.filter((r) => !r.valid);
  return {
    valid: failedRows.length === 0,
    totalCount: rows.length,
    passedCount,
    failedCount: failedRows.length,
    summaryRatio: `${passedCount}/${rows.length}`,
    rows,
    issues: failedRows.map((r) => `${r.sku}: ${r.issues.join("; ")}`),
  };
}

export function verifyLlmsTxtV21(content, expectedOrigin) {
  const text = String(content ?? "").replace(/\r\n/g, "\n").trim();
  const issues = [];
  if (!text) {
    return { valid: false, status: "invalid_v2_1", issues: ["Empty /llms.txt body."], linkCount: 0 };
  }
  const lines = text.split("\n").map((l) => l.trimEnd());
  if (!lines.some((line) => /^#\s+\S+/.test(line))) {
    issues.push("Missing H1 title line (`# Title`).");
  }
  if (!lines.some((line) => /^>\s+\S+/.test(line))) {
    issues.push("Missing summary blockquote (`> Summary`).");
  }
  const baseLine = lines.find((line) => /^Base URL:\s*\S+/i.test(line));
  if (!baseLine) {
    issues.push("Missing `Base URL:` directive required by Nov 2026 llmstxt.org v2.1.");
  } else if (expectedOrigin) {
    const declared = baseLine.replace(/^Base URL:\s*/i, "").trim().replace(/\/+$/, "");
    if (declared !== expectedOrigin.replace(/\/+$/, "")) {
      issues.push(
        `Declared Base URL (${declared}) differs from audited origin (${expectedOrigin}).`
      );
    }
  }
  if (lines.some((line) => /^##\s+Optional\b/i.test(line))) {
    issues.push("Contains deprecated `## Optional` heading disallowed by Nov 2026 v2.1.");
  }
  const linkMatches = [...text.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)];
  for (const m of linkMatches) {
    const target = m[1] ?? "";
    if (/^https?:\/\//i.test(target) && expectedOrigin) {
      try {
        const u = new URL(target);
        if (u.origin !== expectedOrigin) {
          issues.push(`Link targets off-origin URL instead of relative path: ${target}`);
          break;
        }
      } catch {
        // ignore
      }
    }
  }
  return {
    valid: issues.length === 0,
    status: issues.length === 0 ? "valid_v2_1" : "invalid_v2_1",
    issues,
    linkCount: linkMatches.length,
  };
}

async function fetchLiveLlmsTxt(origin, { fetchFn = globalThis.fetch, lookupFn }) {
  const llmsUrl = `${origin.replace(/\/+$/, "")}/llms.txt`;
  try {
    await validateOutboundUrl(llmsUrl, lookupFn ? { lookupFn } : {});
    const res = await fetchFn(llmsUrl, {
      method: "GET",
      redirect: "manual",
      headers: {
        Accept: "text/plain,text/markdown;q=0.9,*/*;q=0.1",
        "User-Agent": "SiteReadyAI-GitHubAction/1.2 (+https://github.com/f-tiger/siteready-ai)",
      },
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => undefined);
      return {
        status: "missing",
        httpStatus: res.status,
        valid: false,
        issues: [`GET /llms.txt returned HTTP ${res.status}.`],
        linkCount: 0,
      };
    }
    const raw = await res.text();
    const byteLen = Buffer.byteLength(raw, "utf8");
    if (byteLen > MAX_LLMS_TXT_BYTES) {
      return {
        status: "invalid_v2_1",
        httpStatus: res.status,
        valid: false,
        issues: [`/llms.txt exceeds ${MAX_LLMS_TXT_BYTES} bytes (${byteLen}).`],
        linkCount: 0,
      };
    }
    return { ...verifyLlmsTxtV21(raw, origin), httpStatus: res.status };
  } catch (err) {
    return {
      status: "missing",
      httpStatus: 0,
      valid: false,
      issues: [err instanceof Error ? err.message : "Failed to fetch /llms.txt"],
      linkCount: 0,
    };
  }
}

export function buildDeepLinks(auditedUrl, dppResult) {
  const encodedUrl = encodeURIComponent(auditedUrl).replace(/\(/g, "%28").replace(/\)/g, "%29");
  const utm = "utm_source=github_action&utm_medium=ci_summary";
  let hostSlug = "your-domain.example";
  try {
    hostSlug = new URL(auditedUrl).hostname.replace(/^www\./, "");
  } catch {
    // keep fallback
  }
  const badgeImageUrl = `${SITEREADY_ORIGIN}/api/badge?url=${encodedUrl}`;
  const scorecardUrl = `${SITEREADY_ORIGIN}/check/${encodeURIComponent(hostSlug).replace(/\(/g, "%28").replace(/\)/g, "%29")}?${utm}`;
  return {
    readinessUrl: `${SITEREADY_ORIGIN}/ai-agent-readiness-checker?url=${encodedUrl}&${utm}`,
    bfsgUrl: `${SITEREADY_ORIGIN}/bfsg-accessibility-checker?url=${encodedUrl}&${utm}`,
    euBatteryUrl: `${SITEREADY_ORIGIN}/eu-battery?${utm}`,
    gs1Url:
      dppResult && dppResult.gtin14
        ? `${SITEREADY_ORIGIN}/eu-battery/tools/gs1-battery-qr-checker?gtin=${encodeURIComponent(
            dppResult.gtin14
          )}&${utm}`
        : `${SITEREADY_ORIGIN}/eu-battery/tools/gs1-battery-qr-checker?${utm}`,
    pricingUrl: `${SITEREADY_ORIGIN}/pricing?${utm}`,
    mcpUrl: `${SITEREADY_ORIGIN}/mcp?${utm}`,
    scorecardUrl,
    badgeImageUrl,
    badgeMarkdown: `[![SiteReady AI Audit](${badgeImageUrl})](${scorecardUrl})`,
  };
}

export function buildSarifReport(result) {
  const { report, llmsLive, dpp, dppBom } = result;
  const rules = new Map();
  const sarifResults = [];

  for (const issue of report.wcag.issues) {
    const ruleId = `siteready/wcag-${issue.ruleId}`;
    if (!rules.has(ruleId)) {
      rules.set(ruleId, {
        id: ruleId,
        name: `WCAG ${issue.wcagCriterion} (${issue.ruleId})`,
        shortDescription: { text: `Deterministic WCAG 2.2 AA DOM check: ${issue.ruleId}` },
        helpUri: `${SITEREADY_ORIGIN}/wcag-checker`,
      });
    }
    sarifResults.push({
      ruleId,
      level: issue.severity === "error" ? "error" : "warning",
      message: { text: `${issue.message} (${issue.wcagCriterion})` },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: report.url },
          },
        },
      ],
    });
  }

  if (llmsLive.status !== "valid_v2_1" && llmsLive.status !== "skipped_fixture") {
    const ruleId = "siteready/llms-txt-v2-1";
    rules.set(ruleId, {
      id: ruleId,
      name: "Nov 2026 llmstxt.org v2.1 compliance",
      shortDescription: { text: "Live /llms.txt missing or non-compliant with Nov 2026 v2.1" },
      helpUri: `${SITEREADY_ORIGIN}/llms-txt-generator`,
    });
    sarifResults.push({
      ruleId,
      level: "warning",
      message: { text: llmsLive.issues.join("; ") || "Missing /llms.txt" },
      locations: [{ physicalLocation: { artifactLocation: { uri: `${report.origin}/llms.txt` } } }],
    });
  }

  if (dpp && !dpp.valid) {
    const ruleId = "siteready/eu-battery-dpp-gs1";
    rules.set(ruleId, {
      id: ruleId,
      name: "EU Battery Regulation (EU) 2023/1542 GS1 Digital Link",
      shortDescription: { text: "Invalid GTIN Modulo-10 check digit or GS1 Set-82 identifier" },
      helpUri: `${SITEREADY_ORIGIN}/eu-battery`,
    });
    sarifResults.push({
      ruleId,
      level: "error",
      message: { text: dpp.issues.join("; ") },
      locations: [{ physicalLocation: { artifactLocation: { uri: report.url } } }],
    });
  }

  if (dppBom && !dppBom.valid) {
    const ruleId = "siteready/eu-battery-dpp-bom-csv";
    rules.set(ruleId, {
      id: ruleId,
      name: "EU Battery Regulation (EU) 2023/1542 Batch BOM CSV Check",
      shortDescription: { text: "One or more battery SKUs failed GTIN-14 Modulo-10 or GS1 Set-82 validation" },
      helpUri: `${SITEREADY_ORIGIN}/eu-battery`,
    });
    sarifResults.push({
      ruleId,
      level: "error",
      message: { text: dppBom.issues.slice(0, 10).join("; ") },
      locations: [{ physicalLocation: { artifactLocation: { uri: report.url } } }],
    });
  }

  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "SiteReady AI",
            informationUri: "https://github.com/f-tiger/siteready-ai",
            version: "1.3.0",
            rules: [...rules.values()],
          },
        },
        results: sarifResults,
      },
    ],
  };
}

export function sanitizeMarkdownTableCell(raw) {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/`/g, "\\`")
    .trim();
}

function sanitizeMarkdownCodeCell(raw) {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\|/g, "%7C")
    .replace(/`/g, "%60")
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E")
    .trim();
}

export function buildStepSummary(result) {
  const { report, llmsLive, dpp, dppBom, links, passed, failureReasons } = result;
  const statusEmoji = passed ? "PASS" : "FAIL";
  const llmsDetail = llmsLive.issues.length
    ? sanitizeMarkdownTableCell(llmsLive.issues[0])
    : `${llmsLive.linkCount} relative links verified`;
  const lines = [
    PR_STICKY_COMMENT_MARKER,
    `## SiteReady AI — AI-Agent Readiness, WCAG 2.2 AA & EU Compliance (${statusEmoji})`,
    "",
    links.badgeMarkdown,
    "",
    `| Signal | Result | Detail |`,
    `|---|---|---|`,
    `| Audited Target | \`${sanitizeMarkdownCodeCell(report.url)}\` | ${report.htmlByteLength.toLocaleString("en-US")} bytes fetched cleanly |`,
    `| Live \`/llms.txt\` (v2.1) | \`${sanitizeMarkdownCodeCell(llmsLive.status)}\` | ${llmsDetail} |`,
    `| Generated \`llms.txt\` Preview | ${report.llmsTxt.linkCount} links | Spec \`${sanitizeMarkdownCodeCell(report.llmsTxt.specVersion)}\` across ${report.llmsTxt.sections.length} sections |`,
    `| WCAG 2.2 AA DOM Rules | ${report.wcag.passedChecks}/${report.wcag.totalChecks} passed | ${report.wcag.issueCounts.errors} errors, ${report.wcag.issueCounts.warnings} warnings |`,
  ];

  if (dpp) {
    lines.push(
      `| EU Battery DPP GS1 (01) | ${dpp.valid ? "Valid" : "Invalid"} | ${
        dpp.valid
          ? `\`${sanitizeMarkdownCodeCell(dpp.digitalLinkPath)}\` (GTIN-14 \`${sanitizeMarkdownCodeCell(dpp.gtin14)}\`)`
          : sanitizeMarkdownTableCell(dpp.issues.join("; "))
      } |`
    );
  }

  if (dppBom) {
    lines.push(
      `| EU Battery DPP BOM CSV | ${dppBom.valid ? "Valid" : "Invalid"} (${sanitizeMarkdownTableCell(dppBom.summaryRatio)}) | ${
        dppBom.valid
          ? `${dppBom.passedCount} SKUs normalized to GTIN-14 ahead of 2027-02-18`
          : sanitizeMarkdownTableCell(dppBom.issues.slice(0, 3).join("; "))
      } |`
    );
  }

  if (failureReasons.length > 0) {
    lines.push(
      "",
      "### Blocking Gate Failures",
      ...failureReasons.map((r) => `- ${sanitizeMarkdownTableCell(r)}`)
    );
  }

  if (report.wcag.issues.length > 0) {
    lines.push("", "### Top Deterministic DOM Issues");
    for (const issue of report.wcag.issues.slice(0, 8)) {
      lines.push(
        `- **${sanitizeMarkdownTableCell(String(issue.severity).toUpperCase())}** \`${sanitizeMarkdownCodeCell(issue.ruleId)}\` (${sanitizeMarkdownTableCell(issue.wcagCriterion)}): ${sanitizeMarkdownTableCell(issue.message)}`
      );
    }
  }

  lines.push(
    "",
    "### Live Scorecard, Fix-Packs & README Badge",
    `- [Public Domain Scorecard](${links.scorecardUrl}) · [AI-Agent Readiness & \`llms.txt\` Fix-Pack](${links.readinessUrl})`,
    `- [German BFSG § 14 / WCAG 2.2 Fix-Pack](${links.bfsgUrl}) · [EU Battery DPP GS1 & CMYK K100 Print Lock](${links.gs1Url})`,
    `- [EU Battery Passport Compiler (2027-02-18)](${links.euBatteryUrl}) · [Zero-install Remote MCP](${links.mcpUrl}) · [One-Time Fix-Pack Plans ($9.90 / $29 / $99)](${links.pricingUrl})`,
    "",
    `README Badge: \`${links.badgeMarkdown}\``,
    "",
    `> ${report.wcag.disclaimer}`
  );

  return lines.join("\n") + "\n";
}

export async function upsertPrStickyComment(body, { token, env = process.env, fetchFn = globalThis.fetch }) {
  if (!token || !env.GITHUB_REPOSITORY || !env.GITHUB_EVENT_PATH) {
    return { posted: false, reason: "missing_pr_context_or_token" };
  }
  let prNumber = null;
  try {
    const evt = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    prNumber = evt?.pull_request?.number ?? evt?.issue?.number ?? null;
  } catch {
    return { posted: false, reason: "unreadable_event_payload" };
  }
  if (!prNumber) {
    return { posted: false, reason: "not_a_pull_request_event" };
  }

  const apiBase = (env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  const listUrl = `${apiBase}/repos/${env.GITHUB_REPOSITORY}/issues/${prNumber}/comments?per_page=50`;
  const listRes = await fetchFn(listUrl, { headers });
  let existingId = null;
  if (listRes.ok) {
    const comments = await listRes.json();
    if (Array.isArray(comments)) {
      const hit = comments.find(
        (c) => typeof c?.body === "string" && c.body.includes(PR_STICKY_COMMENT_MARKER)
      );
      if (hit?.id) existingId = hit.id;
    }
  }

  const targetUrl = existingId
    ? `${apiBase}/repos/${env.GITHUB_REPOSITORY}/issues/comments/${existingId}`
    : `${apiBase}/repos/${env.GITHUB_REPOSITORY}/issues/${prNumber}/comments`;
  const res = await fetchFn(targetUrl, {
    method: existingId ? "PATCH" : "POST",
    headers,
    body: JSON.stringify({ body }),
  });
  return { posted: res.ok, updated: Boolean(existingId), status: res.status };
}

export async function runSiteReadyCliAudit(rawOpts, deps = {}) {
  const opts = {
    url: "",
    htmlFile: "",
    dppGtin: "",
    dppSerial: "",
    dppBatch: "",
    dppCsv: "",
    requireLlmsTxt: false,
    failOnWcagErrors: false,
    maxWcagErrors: null,
    postPrComment: false,
    sarifFile: "",
    githubToken: "",
    ...rawOpts,
  };

  let report;
  let llmsLive;

  if (opts.htmlFile) {
    const resolvedFile = path.resolve(opts.htmlFile);
    const html = fs.readFileSync(resolvedFile, "utf8");
    const targetUrl = String(opts.url ?? "").trim();
    if (!targetUrl) {
      throw new Error("`url` (logical canonical origin URL) is required alongside `html_file`.");
    }
    const parsedTarget = new URL(targetUrl);
    if (parsedTarget.protocol !== "https:" && parsedTarget.protocol !== "http:") {
      throw new Error(`Invalid protocol for fixture base url: ${parsedTarget.protocol}`);
    }
    const fixtureFetch = async () =>
      new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    const publicDnsStub = async () => [{ address: "93.184.216.34", family: 4 }];
    report = await runSiteAudit(targetUrl, undefined, {
      fetchFn: deps.fetchFn ?? fixtureFetch,
      lookupFn: deps.lookupFn ?? publicDnsStub,
    });
    llmsLive = {
      status: "skipped_fixture",
      httpStatus: 0,
      valid: true,
      issues: ["Skipped live /llms.txt fetch in local HTML fixture mode."],
      linkCount: report.llmsTxt.linkCount,
    };
  } else {
    const targetUrl = String(opts.url ?? "").trim();
    if (!targetUrl) {
      throw new Error("Missing required input: pass `url` (or `html_file` + `url`).");
    }
    report = await runSiteAudit(targetUrl, undefined, {
      fetchFn: deps.fetchFn,
      lookupFn: deps.lookupFn,
    });
    llmsLive = await fetchLiveLlmsTxt(report.origin, {
      fetchFn: deps.fetchFn ?? globalThis.fetch,
      lookupFn: deps.lookupFn,
    });
  }

  if (!report.wcag.disclaimer) {
    report.wcag.disclaimer = WCAG_AUTOMATED_DISCLAIMER;
  }

  const dpp = verifyDppGs1({
    dppGtin: opts.dppGtin,
    dppSerial: opts.dppSerial,
    dppBatch: opts.dppBatch,
  });
  const dppBom = verifyDppBomCsv(opts.dppCsv);

  const failureReasons = [];
  if (opts.requireLlmsTxt && !llmsLive.valid) {
    failureReasons.push(
      `require_llms_txt=true failed (${llmsLive.status}): ${llmsLive.issues.join("; ")}`
    );
  }
  if (opts.failOnWcagErrors && report.wcag.issueCounts.errors > 0) {
    failureReasons.push(
      `fail_on_wcag_errors=true failed: ${report.wcag.issueCounts.errors} WCAG DOM errors detected.`
    );
  }
  if (opts.maxWcagErrors !== null && report.wcag.issueCounts.errors > opts.maxWcagErrors) {
    failureReasons.push(
      `max_wcag_errors=${opts.maxWcagErrors} exceeded (${report.wcag.issueCounts.errors} errors).`
    );
  }
  if (dpp && !dpp.valid) {
    failureReasons.push(`EU Battery DPP GS1 check failed: ${dpp.issues.join("; ")}`);
  }
  if (dppBom && !dppBom.valid) {
    failureReasons.push(
      `EU Battery DPP BOM CSV check failed (${dppBom.summaryRatio}): ${dppBom.issues.slice(0, 3).join("; ")}`
    );
  }

  const passed = failureReasons.length === 0;
  const firstCsvDpp = dpp ?? dppBom?.rows?.find((r) => r.valid) ?? null;
  const links = buildDeepLinks(report.url, firstCsvDpp);
  let sarifPath = "";

  const result = {
    passed,
    failureReasons,
    report,
    llmsLive,
    dpp,
    dppBom,
    links,
    sarif: null,
    outputs: {},
    summaryMarkdown: "",
  };

  result.sarif = buildSarifReport(result);
  if (opts.sarifFile && String(opts.sarifFile).trim()) {
    sarifPath = path.resolve(String(opts.sarifFile).trim());
    fs.mkdirSync(path.dirname(sarifPath), { recursive: true });
    fs.writeFileSync(sarifPath, JSON.stringify(result.sarif, null, 2) + "\n", "utf8");
  }

  result.outputs = {
    audited_url: report.url,
    wcag_passed_checks: String(report.wcag.passedChecks),
    wcag_total_checks: String(report.wcag.totalChecks),
    wcag_errors: String(report.wcag.issueCounts.errors),
    wcag_warnings: String(report.wcag.issueCounts.warnings),
    llms_txt_live_status: llmsLive.status,
    llms_txt_generated_links: String(report.llmsTxt.linkCount),
    dpp_digital_link: dpp?.digitalLinkPath ?? firstCsvDpp?.digitalLinkPath ?? "",
    dpp_csv_summary: dppBom?.summaryRatio ?? "",
    report_url: links.readinessUrl,
    bfsg_report_url: links.bfsgUrl,
    badge_markdown: links.badgeMarkdown,
    sarif_path: sarifPath,
    passed: passed ? "true" : "false",
  };
  result.summaryMarkdown = buildStepSummary(result);

  if (opts.postPrComment && opts.githubToken) {
    await upsertPrStickyComment(result.summaryMarkdown, {
      token: opts.githubToken,
      fetchFn: deps.fetchFn ?? globalThis.fetch,
    }).catch(() => undefined);
  }

  return result;
}

function writeGithubActionFiles(result, env = process.env) {
  if (env.GITHUB_OUTPUT) {
    const outputLines = Object.entries(result.outputs).map(([k, v]) => {
      const safe = String(v).replace(/[\r\n]/g, " ");
      return `${k}=${safe}`;
    });
    fs.appendFileSync(env.GITHUB_OUTPUT, `${outputLines.join("\n")}\n`, "utf8");
  }
  if (env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, result.summaryMarkdown, "utf8");
  }
}

async function main() {
  const opts = parseCliArgs();
  const result = await runSiteReadyCliAudit(opts);
  writeGithubActionFiles(result);
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          passed: result.passed,
          failureReasons: result.failureReasons,
          outputs: result.outputs,
          wcag: result.report.wcag,
          llmsLive: result.llmsLive,
          dpp: result.dpp,
          links: result.links,
        },
        null,
        2
      )
    );
  } else {
    console.log(result.summaryMarkdown);
  }
  if (!result.passed) {
    process.exitCode = 1;
  }
}

const isDirectExecution =
  !process.env.VITEST &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((err) => {
    console.error(`[siteready-audit] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
