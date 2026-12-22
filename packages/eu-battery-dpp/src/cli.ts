#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { buildPreCnyPrintApprovalSheet } from "./approval-sheet.js";
import { scanBatteryPassportCookieLeaks } from "./cookie-leak-scanner.js";
import {
  buildGs1DigitalLinkPath,
  buildGs1DigitalLinkUrl,
  validateAndNormalizeGtin,
  validateGs1Identifier,
} from "./gs1.js";
import {
  EU_BATTERY_ART77_ENFORCEMENT_DATE,
  PRE_CNY_PRINT_LOCK_DEADLINE,
  TECHNICAL_COMPILER_DISCLAIMER,
  classifyBatteryRegulationMode,
} from "./regulation.js";
import {
  type BatteryCategory,
  BatteryCategorySchema,
  BatteryPassportSchema,
  listBlockingFieldsForPublish,
} from "./schema.js";

const UPGRADE_URL =
  "https://siteready.agiscorecard.com/eu-battery?utm_source=npm_cli&utm_medium=terminal";

function parseFlags(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function printHelp() {
  console.log(`@siteready/eu-battery-dpp — EU Battery Passport (Regulation (EU) 2023/1542) CLI

Usage:
  eu-battery-dpp check-gtin <gtin> [--serial <sn> | --batch <lot>] [--category LMT_EBIKE|INDUSTRIAL_OVER_2KWH|PORTABLE_UNDER_2KWH|SLI] [--kwh <number>] [--origin https://...] [--brand <name>] [--print-approval-sheet] [--json]
  eu-battery-dpp check-csv <bom.csv> [--origin https://...] [--json]
  eu-battery-dpp validate <passport.json> [--json]
  eu-battery-dpp scan-cookies <https://example.com/01/...> [--json]
  eu-battery-dpp approval-sheet --brand <name> --gtin <gtin> [--model <name>] [--category LMT_EBIKE] [--kwh <n>] [--units <n>] [--lang bilingual|zh|en] [--out <file.md>]

Need print-ready CMYK K100 (0 0 0 1 setcmykcolor) EPS/PDF QR vectors, EU (weur) VIES RBAC hosting, or standalone Cloudflare Worker .zip Escape Hatch export?
  -> ${UPGRADE_URL}

Disclaimer: ${TECHNICAL_COMPILER_DISCLAIMER}
`);
}

function parseCategory(raw: string | boolean | undefined): BatteryCategory {
  if (typeof raw !== "string" || !raw.trim()) return "LMT_EBIKE";
  const upper = raw.trim().toUpperCase();
  const parsed = BatteryCategorySchema.safeParse(upper);
  if (!parsed.success) {
    throw new Error(
      `Invalid --category "${raw}". Expected LMT_EBIKE, INDUSTRIAL_OVER_2KWH, PORTABLE_UNDER_2KWH, or SLI.`
    );
  }
  return parsed.data;
}

async function runCli(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "-h" || command === "--help" || command === "help") {
    printHelp();
    return 0;
  }

  const { positional, flags } = parseFlags(rest);
  const asJson = Boolean(flags.json);

  if (command === "check-gtin") {
    const rawGtin = positional[0] ?? (typeof flags.gtin === "string" ? flags.gtin : "");
    if (!rawGtin) {
      console.error("Missing required <gtin> argument.");
      return 1;
    }

    const gtinCheck = validateAndNormalizeGtin(rawGtin);
    const category = parseCategory(flags.category);
    const kwh =
      typeof flags.kwh === "string" && flags.kwh.trim()
        ? Number.parseFloat(flags.kwh)
        : null;
    const regulation = classifyBatteryRegulationMode({
      category,
      energyCapacityKwh: Number.isFinite(kwh ?? Number.NaN) ? kwh : null,
    });

    const serial = typeof flags.serial === "string" ? flags.serial.trim() : "";
    const batch = typeof flags.batch === "string" ? flags.batch.trim() : "";
    const identifierType = serial
      ? "SERIAL"
      : batch
        ? "BATCH"
        : regulation.requiredGs1Ai === "21"
          ? "SERIAL"
          : "BATCH";
    const identifierValue =
      serial || batch || (identifierType === "SERIAL" ? "SN20270001" : "LOT2027Q1");
    const idCheck = validateGs1Identifier(identifierValue, { alreadyDecoded: true });
    const origin =
      typeof flags.origin === "string" && flags.origin.trim()
        ? flags.origin.trim()
        : "https://siteready.agiscorecard.com";

    const valid = gtinCheck.valid && idCheck.valid;
    const digitalLinkPath =
      valid && gtinCheck.gtin14
        ? buildGs1DigitalLinkPath({
            gtin: gtinCheck.gtin14,
            identifierType,
            identifierValue,
          })
        : null;
    const digitalLinkUrl =
      valid && gtinCheck.gtin14
        ? buildGs1DigitalLinkUrl({
            origin,
            gtin: gtinCheck.gtin14,
            identifierType,
            identifierValue,
          })
        : null;

    const approvalSheet =
      Boolean(flags["print-approval-sheet"]) && valid && gtinCheck.gtin14
        ? buildPreCnyPrintApprovalSheet({
            brandName: typeof flags.brand === "string" ? flags.brand : "Your Brand",
            modelName: typeof flags.model === "string" ? flags.model : undefined,
            gtin: gtinCheck.gtin14,
            category: regulation.category,
            energyCapacityKwh: kwh,
            serialOrBatch: identifierValue,
          })
        : null;

    if (asJson) {
      console.log(
        JSON.stringify(
          {
            valid,
            gtin: gtinCheck,
            identifier: idCheck,
            regulation,
            digitalLinkPath,
            digitalLinkUrl,
            approvalSheet,
            upgradeUrl: UPGRADE_URL,
            disclaimer: TECHNICAL_COMPILER_DISCLAIMER,
          },
          null,
          2
        )
      );
      return valid ? 0 : 1;
    }

    console.log(
      valid
        ? `PASS — GS1 GTIN-14 ${gtinCheck.gtin14} (${regulation.category} -> ${regulation.regulatoryMode})`
        : `FAIL — ${gtinCheck.error ?? idCheck.error ?? "Invalid GS1 parameters"}`
    );
    if (digitalLinkUrl) {
      console.log(`Canonical GS1 Digital Link : ${digitalLinkUrl}`);
    }
    console.log(`Regulation (EU) 2023/1542  : ${regulation.rationale}`);
    console.log(
      `Key Deadlines              : Pre-CNY print cutoff ${PRE_CNY_PRINT_LOCK_DEADLINE} | Art. 77 enforcement ${EU_BATTERY_ART77_ENFORCEMENT_DATE}`
    );
    for (const w of regulation.warnings) {
      console.log(`Warning                    : ${w}`);
    }
    if (approvalSheet) {
      console.log("\n" + approvalSheet);
    }
    console.log(`\nNext step (CMYK K100 EPS/PDF + EU weur /01/* + Worker .zip): ${UPGRADE_URL}`);
    return valid ? 0 : 1;
  }

  if (command === "validate") {
    const filePath = positional[0];
    if (!filePath) {
      console.error("Missing required <passport.json> path.");
      return 1;
    }
    const rawJson = JSON.parse(fs.readFileSync(path.resolve(filePath), "utf8")) as unknown;
    const parsed = BatteryPassportSchema.safeParse(rawJson);
    const blockingFields = listBlockingFieldsForPublish(rawJson);
    const output = {
      schemaValid: parsed.success,
      readyToPublish: blockingFields.length === 0,
      blockingFields,
      schemaIssues: parsed.success ? [] : parsed.error.issues,
      upgradeUrl: UPGRADE_URL,
      disclaimer: TECHNICAL_COMPILER_DISCLAIMER,
    };

    if (asJson) {
      console.log(JSON.stringify(output, null, 2));
    } else {
      console.log(`Schema valid     : ${output.schemaValid ? "YES" : "NO"}`);
      console.log(`Ready to publish : ${output.readyToPublish ? "YES" : "NO"}`);
      if (blockingFields.length > 0) {
        console.log("Blocking fields  :");
        for (const field of blockingFields) {
          console.log(`  - ${field}`);
        }
      }
      console.log(`\nPre-lock GTIN-14 with honest null lab slots -> ${UPGRADE_URL}`);
    }
    return output.readyToPublish ? 0 : 1;
  }

  if (command === "scan-cookies") {
    const targetUrl = positional[0];
    if (!targetUrl) {
      console.error("Missing required <url> argument (e.g. https://example.com/01/...).");
      return 1;
    }
    const result = await scanBatteryPassportCookieLeaks(targetUrl);
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.verdict}] ${result.finalUrl} (HTTP ${result.statusCode})`);
      console.log(result.summary);
      if (result.setCookieNames.length > 0) {
        console.log(`Set-Cookie headers : ${result.setCookieNames.join(", ")}`);
      }
      for (const t of result.detectedTrackers) {
        console.log(`  - [${t.severity.toUpperCase()}] ${t.label} (${t.evidence})`);
      }
      console.log(`\nZero-cookie EU (weur) /01/* hosting & Worker .zip -> ${result.remediationUrl}`);
    }
    return result.ok ? 0 : 1;
  }

  if (command === "approval-sheet") {
    const gtin =
      (typeof flags.gtin === "string" ? flags.gtin : positional[0]) ?? "";
    if (!gtin) {
      console.error("Missing required --gtin <gtin> flag.");
      return 1;
    }
    const brandName =
      typeof flags.brand === "string" && flags.brand.trim()
        ? flags.brand.trim()
        : "Your Brand";
    const category = parseCategory(flags.category);
    const kwh =
      typeof flags.kwh === "string" && flags.kwh.trim()
        ? Number.parseFloat(flags.kwh)
        : null;
    const units =
      typeof flags.units === "string" && flags.units.trim()
        ? Number.parseInt(flags.units, 10)
        : undefined;
    const rawLang = typeof flags.lang === "string" ? flags.lang.trim().toLowerCase() : "bilingual";
    const language =
      rawLang === "zh" || rawLang === "en" || rawLang === "bilingual"
        ? rawLang
        : "bilingual";

    const sheet = buildPreCnyPrintApprovalSheet({
      brandName,
      modelName: typeof flags.model === "string" ? flags.model : undefined,
      gtin,
      category,
      energyCapacityKwh: Number.isFinite(kwh ?? Number.NaN) ? kwh : null,
      serialOrBatch:
        typeof flags.serial === "string"
          ? flags.serial
          : typeof flags.batch === "string"
            ? flags.batch
            : undefined,
      estimatedUnits: units,
      language,
    });

    if (typeof flags.out === "string" && flags.out.trim()) {
      const outPath = path.resolve(flags.out.trim());
      fs.writeFileSync(outPath, sheet, "utf8");
      console.log(`Wrote 1-page pre-CNY approval sheet to ${outPath}`);
    } else {
      console.log(sheet);
    }
    return 0;
  }

  if (command === "check-csv") {
    const csvPath = positional[0] ?? (typeof flags.csv === "string" ? flags.csv : "");
    if (!csvPath) {
      console.error("Missing required <bom.csv> argument (columns: sku,gtin,serial,batch,category,kwh).");
      return 1;
    }
    const rawCsv = fs.readFileSync(path.resolve(csvPath), "utf8").replace(/\r\n/g, "\n").trim();
    const lines = rawCsv.split("\n").filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      console.error("CSV must contain a header row and at least 1 SKU row (max 500 rows).");
      return 1;
    }
    if (lines.length > 501) {
      console.error(`CSV exceeds 500-row CLI batch cap (${lines.length - 1} rows).`);
      return 1;
    }
    const headers = lines[0]!.split(",").map((h) => h.trim().toLowerCase());
    const idxOf = (names: string[]) => headers.findIndex((h) => names.includes(h));
    const gtinIdx = idxOf(["gtin", "gtin14", "ean", "upc"]);
    if (gtinIdx < 0) {
      console.error("CSV header must include a `gtin` (or `ean`/`gtin14`) column.");
      return 1;
    }
    const skuIdx = idxOf(["sku", "model", "id"]);
    const serialIdx = idxOf(["serial", "sn", "dpp_serial"]);
    const batchIdx = idxOf(["batch", "lot", "dpp_batch"]);
    const catIdx = idxOf(["category", "battery_category"]);
    const kwhIdx = idxOf(["kwh", "capacity_kwh", "energy_kwh"]);
    const origin =
      typeof flags.origin === "string" && flags.origin.trim()
        ? flags.origin.trim()
        : "https://siteready.agiscorecard.com";

    const rows = lines.slice(1).map((line, rowIdx) => {
      const cols = line.split(",").map((c) => c.trim());
      const sku = (skuIdx >= 0 ? cols[skuIdx] : "") || `ROW-${rowIdx + 1}`;
      const rawGtin = cols[gtinIdx] ?? "";
      const rawCat = catIdx >= 0 ? cols[catIdx] : "LMT_EBIKE";
      const category = parseCategory(rawCat || "LMT_EBIKE");
      const rawKwh = kwhIdx >= 0 && cols[kwhIdx] ? Number.parseFloat(cols[kwhIdx]!) : null;
      const kwh = Number.isFinite(rawKwh ?? Number.NaN) ? rawKwh : null;
      const regulation = classifyBatteryRegulationMode({ category, energyCapacityKwh: kwh });
      const gtinCheck = validateAndNormalizeGtin(rawGtin);
      const serial = serialIdx >= 0 ? cols[serialIdx] ?? "" : "";
      const batch = batchIdx >= 0 ? cols[batchIdx] ?? "" : "";
      const identifierType = serial
        ? "SERIAL"
        : batch
          ? "BATCH"
          : regulation.requiredGs1Ai === "21"
            ? "SERIAL"
            : "BATCH";
      const identifierValue =
        serial || batch || (identifierType === "SERIAL" ? "SN20270001" : "LOT2027Q1");
      const idCheck = validateGs1Identifier(identifierValue, { alreadyDecoded: true });
      const valid = gtinCheck.valid && idCheck.valid;
      const digitalLinkUrl =
        valid && gtinCheck.gtin14
          ? buildGs1DigitalLinkUrl({
              origin,
              gtin: gtinCheck.gtin14,
              identifierType,
              identifierValue,
            })
          : null;
      return {
        sku,
        valid,
        gtin14: gtinCheck.gtin14 ?? "",
        regulatoryMode: regulation.regulatoryMode,
        article77Mandatory: regulation.article77Mandatory,
        digitalLinkUrl,
        error: valid ? null : gtinCheck.error ?? idCheck.error ?? "Invalid GS1 row",
      };
    });

    const passedCount = rows.filter((r) => r.valid).length;
    const failedCount = rows.length - passedCount;
    const allValid = failedCount === 0;
    const qrCheckerUrl =
      "https://siteready.agiscorecard.com/eu-battery/tools/gs1-battery-qr-checker?utm_source=github_cli&utm_medium=dr96_action";

    if (asJson) {
      console.log(
        JSON.stringify(
          {
            valid: allValid,
            totalSkus: rows.length,
            passedCount,
            failedCount,
            enforcementDate: EU_BATTERY_ART77_ENFORCEMENT_DATE,
            rows,
            qrCheckerUrl,
            upgradeUrl: UPGRADE_URL,
            disclaimer: TECHNICAL_COMPILER_DISCLAIMER,
          },
          null,
          2
        )
      );
      return allValid ? 0 : 1;
    }

    console.log(
      `EU Battery DPP BOM Pre-Flight (${EU_BATTERY_ART77_ENFORCEMENT_DATE}): ${passedCount}/${rows.length} SKUs passed`
    );
    for (const r of rows) {
      console.log(
        `  [${r.valid ? "PASS" : "FAIL"}] ${r.sku} -> ${
          r.valid ? `${r.gtin14} (${r.regulatoryMode}) ${r.digitalLinkUrl}` : r.error
        }`
      );
    }
    console.log(`\nFree GS1 QR & CMYK K100 Pre-Check : ${qrCheckerUrl}`);
    console.log(`Full EU Battery DPP Compiler      : ${UPGRADE_URL}`);
    return allValid ? 0 : 1;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  return 1;
}

runCli(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(
      `[eu-battery-dpp] ERROR: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exitCode = 1;
  });
