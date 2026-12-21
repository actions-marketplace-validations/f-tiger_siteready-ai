import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { UrlGuardError, WCAG_AUTOMATED_DISCLAIMER } from "@siteready/core-audit";
import {
  PR_STICKY_COMMENT_MARKER,
  buildSarifReport,
  runSiteReadyCliAudit,
  verifyDppBomCsv,
  verifyDppGs1,
  verifyLlmsTxtV21,
} from "../tools/ci-action/run-siteready-action.mjs";

const PUBLIC_DNS = async () => [{ address: "93.184.216.34", family: 4 }];
const TMP_DIRS: string[] = [];

afterEach(() => {
  while (TMP_DIRS.length > 0) {
    const dir = TMP_DIRS.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("SiteReady AI <2s GitHub Marketplace Action", () => {
  it("blocks localhost & private RFC1918 targets via SSRF url-guard", async () => {
    await expect(runSiteReadyCliAudit({ url: "http://localhost:3000" })).rejects.toThrow(
      UrlGuardError
    );
    await expect(
      runSiteReadyCliAudit({ url: "http://169.254.169.254/latest/meta-data/" })
    ).rejects.toThrow(UrlGuardError);
  });

  it("emits PR sticky marker, live README SVG badge, SARIF 2.1.0 report, and ~35% disclaimer", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sr-action-oss-"));
    TMP_DIRS.push(dir);
    const sarifFile = path.join(dir, "results.sarif");

    const res = await runSiteReadyCliAudit(
      {
        url: "https://voltbike.example",
        htmlFile: path.resolve("tools/ci-action/smoke-fixture.html"),
        dppGtin: "4006381333931",
        dppSerial: "BAT2027DE01",
        failOnWcagErrors: true,
        sarifFile,
      },
      { lookupFn: PUBLIC_DNS }
    );

    expect(res.passed).toBe(true);
    expect(res.outputs.dpp_digital_link).toBe("/01/04006381333931/21/BAT2027DE01");
    expect(res.outputs.badge_markdown).toContain("siteready.agiscorecard.com/api/badge");
    expect(res.summaryMarkdown).toContain(PR_STICKY_COMMENT_MARKER);
    expect(res.summaryMarkdown).toContain(WCAG_AUTOMATED_DISCLAIMER);
    expect(fs.existsSync(sarifFile)).toBe(true);

    const sarif = JSON.parse(fs.readFileSync(sarifFile, "utf8")) as { version: string; runs: unknown[] };
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs).toHaveLength(1);
    expect(buildSarifReport(res).version).toBe("2.1.0");
  });

  it("rejects deprecated ## Optional in /llms.txt and invalid GTIN check digits", () => {
    const invalid = verifyLlmsTxtV21(
      "# Example\n> Summary\nBase URL: https://example.com\n## Optional\n- [Privacy](/privacy)\n",
      "https://example.com"
    );
    expect(invalid.valid).toBe(false);
    expect(verifyDppGs1({ dppGtin: "4006381333932" })?.valid).toBe(false);
  });

  it("batch-validates multi-SKU BOM CSV files via dppCsv and flags bad Modulo-10 rows", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sr-dpp-csv-"));
    TMP_DIRS.push(dir);
    const okCsv = path.join(dir, "bom-ok.csv");
    fs.writeFileSync(
      okCsv,
      "sku,gtin,serial,batch\nEBIKE-PACK-01,4006381333931,BAT2027DE01,\nESS-5KWH-02,04260000000011,RV2027001,\n",
      "utf8"
    );
    const bomOk = verifyDppBomCsv(okCsv);
    expect(bomOk?.valid).toBe(true);
    expect(bomOk?.summaryRatio).toBe("2/2");

    const res = await runSiteReadyCliAudit(
      {
        url: "https://voltbike.example",
        htmlFile: path.resolve("tools/ci-action/smoke-fixture.html"),
        dppCsv: okCsv,
      },
      { lookupFn: PUBLIC_DNS }
    );
    expect(res.passed).toBe(true);
    expect(res.outputs.dpp_csv_summary).toBe("2/2");
    expect(res.summaryMarkdown).toContain("EU Battery DPP BOM CSV");

    const badCsv = path.join(dir, "bom-bad.csv");
    fs.writeFileSync(badCsv, "sku,gtin,serial\nBAD-SKU,4006381333932,BAT01\n", "utf8");
    const bomBad = verifyDppBomCsv(badCsv);
    expect(bomBad?.valid).toBe(false);
    expect(bomBad?.summaryRatio).toBe("0/1");
  });
});
