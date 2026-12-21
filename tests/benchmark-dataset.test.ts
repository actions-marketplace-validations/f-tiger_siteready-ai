import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const BENCHMARKS_DIR = path.resolve("benchmarks");
const CSV_PATH = path.join(BENCHMARKS_DIR, "eu-smb-ai-readiness-2026-12.csv");
const JSON_PATH = path.join(BENCHMARKS_DIR, "eu-smb-ai-readiness-2026-12.json");
const README_PATH = path.join(BENCHMARKS_DIR, "README.md");

const NEGATIVE_ICP_TOKENS = [
  "ecoflow",
  "anker",
  "ankersolix",
  "sigenergy",
  "思格",
  "jackery",
  "bluetti",
  "bluettipower",
  "zendure",
  "byd",
  "huawei",
  "sungrow",
  "sungrowpower",
  "sunsharetek",
  "growatt",
  "goodwe",
  "deye",
  "deyeinverter",
  "catl",
  "sonnen",
  "sonnenbatterie",
  "senec",
  "tesla",
  "bosch-ebike",
  "shimano",
  "giant-bicycles",
  "specialized",
];

describe("CC-BY-4.0 273-site EU SMB & OSS benchmark dataset mirror", () => {
  it("preserves exact CSV/JSON parity, cohort sums, anonymization, and disclaimers", () => {
    const csvLines = fs.readFileSync(CSV_PATH, "utf8").trim().split(/\r?\n/);
    const jsonText = fs.readFileSync(JSON_PATH, "utf8");
    const readmeText = fs.readFileSync(README_PATH, "utf8");
    const dataset = JSON.parse(jsonText) as {
      licenseName: string;
      disclaimer: string;
      totals: { auditedReachable: number; uniqueDomainsAudited: number; uniqueOssDomains: number };
      cohorts: {
        all: {
          totalAudited: number;
          nativeLlmsTxtCount: number;
          shopifyUcpBoilerplateCount: number;
          missingLlmsTxtCount: number;
          validLlmsV21Count: number;
          liveGs1DppLinkCount: number;
          bfsgStatementLinkCount: number;
          overlayWidgetCount: number;
          overlayFailedWcagCount: number;
          totalErrors: number;
        };
        eu_smb_storefront: {
          totalAudited: number;
          totalErrors: number;
          byPlatform: Record<string, { totalAudited: number; nativeLlmsTxtCount: number }>;
        };
        oss_docs: { totalAudited: number; totalErrors: number; deprecatedOptionalCount: number };
      };
      records: Array<{
        record_id: string;
        cohort: string;
        site_ref: string;
        platform: string;
      }>;
    };

    expect(dataset.licenseName).toBe("CC-BY-4.0");
    expect(dataset.disclaimer).toContain("35%");
    expect(dataset.disclaimer).toContain("NOT as the statutory 10-year EU Economic Operator");
    expect(csvLines).toHaveLength(274); // header + 273 rows
    expect(dataset.records).toHaveLength(273);
    expect(dataset.totals.auditedReachable).toBe(273);
    expect(dataset.totals.uniqueDomainsAudited).toBe(272);
    expect(dataset.totals.uniqueOssDomains).toBe(70);

    const smb = dataset.records.filter((r) => r.cohort === "eu_smb_storefront");
    const oss = dataset.records.filter((r) => r.cohort === "oss_docs");
    expect(smb).toHaveLength(202);
    expect(oss).toHaveLength(71);
    expect(smb.every((r) => r.site_ref === "anonymized_eu_smb")).toBe(true);
    expect(oss.every((r) => r.platform === "oss_docs")).toBe(true);

    expect(dataset.cohorts.all.nativeLlmsTxtCount + dataset.cohorts.all.missingLlmsTxtCount).toBe(273);
    expect(dataset.cohorts.all.shopifyUcpBoilerplateCount).toBe(115);
    expect(dataset.cohorts.all.validLlmsV21Count).toBe(0);
    expect(dataset.cohorts.all.liveGs1DppLinkCount).toBe(0);
    expect(dataset.cohorts.all.bfsgStatementLinkCount).toBe(22);
    expect(dataset.cohorts.all.overlayWidgetCount).toBe(3);
    expect(dataset.cohorts.all.overlayFailedWcagCount).toBe(3);
    expect(
      dataset.cohorts.eu_smb_storefront.totalErrors + dataset.cohorts.oss_docs.totalErrors
    ).toBe(dataset.cohorts.all.totalErrors);
    expect(dataset.cohorts.eu_smb_storefront.byPlatform.shopify.totalAudited).toBe(124);
    expect(dataset.cohorts.eu_smb_storefront.byPlatform.woocommerce.totalAudited).toBe(22);
    expect(dataset.cohorts.eu_smb_storefront.byPlatform["custom-smb"].totalAudited).toBe(56);
    expect(dataset.cohorts.oss_docs.deprecatedOptionalCount).toBe(8);

    const csvText = csvLines.join("\n");
    expect(csvText).not.toMatch(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    expect(csvText).not.toMatch(/\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/);
    expect(csvText).not.toMatch(/\b(?:NYSE|NASDAQ|HKEX|SSE|SZSE):/i);

    for (const token of NEGATIVE_ICP_TOKENS) {
      if (token.length >= 6 || /[^\x00-\x7f]/.test(token)) {
        expect(csvText.toLowerCase()).not.toContain(token);
      } else {
        const re = new RegExp(`(?:^|[^a-z0-9])${token}(?:$|[^a-z0-9])`, "i");
        expect(re.test(csvText)).toBe(false);
      }
    }

    expect(readmeText).toContain("https://siteready.agiscorecard.com/benchmarks");
    expect(readmeText).toContain("https://siteready.agiscorecard.com/eu-battery");
    expect(readmeText).toContain("https://siteready.agiscorecard.com/woocommerce-ai-shopping-rescue");
    expect(readmeText).toContain("https://siteready.agiscorecard.com/check/<domain>");
    expect(readmeText).toContain("35%");
    expect(readmeText).toContain("pydantic.dev");
  });

  it("verifies 2027-02-18 Annex XIII readiness CSV/JSON parity, tier counts, and zero Negative-ICP hits", () => {
    const annexCsvPath = path.join(BENCHMARKS_DIR, "eu-battery-dpp-2027-02-18-annex-xiii-readiness.csv");
    const annexJsonPath = path.join(BENCHMARKS_DIR, "eu-battery-dpp-2027-02-18-annex-xiii-readiness.json");
    const csvLines = fs.readFileSync(annexCsvPath, "utf8").trim().split(/\r?\n/);
    const jsonRaw = fs.readFileSync(annexJsonPath, "utf8");
    const annex = JSON.parse(jsonRaw) as {
      licenseName: string;
      statutoryEnforcementDate: string;
      disclaimer: string;
      tierSummary: {
        totalRequirements: number;
        publicTier1Count: number;
        repairerViesTier2Count: number;
        notifiedBodyTier3Count: number;
      };
      requirements: Array<{ requirement_id: string; visibility_tier: string; live_tool_url: string }>;
    };

    expect(annex.licenseName).toBe("CC-BY-4.0");
    expect(annex.statutoryEnforcementDate).toBe("2027-02-18");
    expect(annex.disclaimer).toContain("NOT as the statutory 10-year EU Economic Operator");
    expect(csvLines).toHaveLength(25); // header + 24 requirements
    expect(annex.requirements).toHaveLength(24);
    expect(annex.tierSummary.totalRequirements).toBe(24);
    expect(
      annex.tierSummary.publicTier1Count +
        annex.tierSummary.repairerViesTier2Count +
        annex.tierSummary.notifiedBodyTier3Count
    ).toBe(24);
    expect(
      annex.requirements.every((r) => r.live_tool_url.startsWith("https://siteready.agiscorecard.com/"))
    ).toBe(true);

    const combined = `${csvLines.join("\n")}\n${jsonRaw}`;
    expect(combined).not.toMatch(/\b(?:NYSE|NASDAQ|HKEX|SSE|SZSE):/i);
    for (const token of NEGATIVE_ICP_TOKENS) {
      if (token.length >= 6 || /[^\x00-\x7f]/.test(token)) {
        expect(combined.toLowerCase()).not.toContain(token);
      } else {
        const re = new RegExp(`(?:^|[^a-z0-9])${token}(?:$|[^a-z0-9])`, "i");
        expect(re.test(combined)).toBe(false);
      }
    }
  });
});
