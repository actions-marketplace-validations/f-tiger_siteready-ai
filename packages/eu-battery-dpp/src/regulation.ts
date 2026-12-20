import type { BatteryCategory, RegulatoryMode, VisibilityTier } from "./schema.js";

/**
 * Deterministic Regulation (EU) 2023/1542 Applicability & Honest Missing-Metric Helpers
 *
 * Key statutory dates & thresholds:
 * - 2027-02-18: Article 77 Digital Battery Passport mandatory for:
 *   - ALL LMT (Light Means of Transport / E-bike / E-scooter) batteries — ZERO 2 kWh exemption!
 *   - Industrial batteries with energy capacity > 2 kWh (balcony/home ESS, commercial BESS)
 *   - EV batteries
 * - Portable batteries <= 2 kWh & SLI batteries: Article 13(6) QR label / batch route (`BATCH_QR`).
 *
 * Truthfulness guardrail:
 * - Never fabricate carbon footprint or recycled cobalt/lithium/nickel/lead percentages.
 * - Unverified lab metrics MUST remain `null` with an explicit `missing_reason`.
 */

export const EU_BATTERY_ART77_ENFORCEMENT_DATE = "2027-02-18" as const;
export const PRE_CNY_PRINT_LOCK_DEADLINE = "2027-01-18" as const;

export const TECHNICAL_COMPILER_DISCLAIMER =
  "SiteReady AI operates strictly as a technical compliance compiler and edge mirror (supporting Customer BYOC CNAME routing and standalone Cloudflare Worker .zip Self-Custody Escape Hatch export), NOT as the statutory 10-year EU Economic Operator or legal data custodian under Regulation (EU) 2023/1542. This CLI does not constitute legal advice." as const;

export interface BatteryRegulationClassification {
  category: BatteryCategory;
  regulatoryMode: RegulatoryMode;
  article77Mandatory: boolean;
  enforcementDate: string;
  requiredGs1Ai: "21" | "10";
  canonicalPathTemplate: "/01/{gtin14}/21/{serial}" | "/01/{gtin14}/10/{batch}";
  rationale: string;
  warnings: string[];
}

export function classifyBatteryRegulationMode(input: {
  category: BatteryCategory;
  energyCapacityKwh?: number | null;
}): BatteryRegulationClassification {
  const kwh =
    typeof input.energyCapacityKwh === "number" &&
    Number.isFinite(input.energyCapacityKwh) &&
    input.energyCapacityKwh > 0
      ? input.energyCapacityKwh
      : null;

  if (input.category === "LMT_EBIKE") {
    const warnings: string[] = [
      "LMT / E-bike batteries have ZERO 2 kWh exemption under Article 77 of Regulation (EU) 2023/1542 — even a 0.36–0.72 kWh pack requires an item-level Battery Passport (/01/{gtin14}/21/{serial}) by 2027-02-18.",
    ];
    return {
      category: "LMT_EBIKE",
      regulatoryMode: "ITEM_DPP",
      article77Mandatory: true,
      enforcementDate: EU_BATTERY_ART77_ENFORCEMENT_DATE,
      requiredGs1Ai: "21",
      canonicalPathTemplate: "/01/{gtin14}/21/{serial}",
      rationale:
        "Article 77(1): Every Light Means of Transport (LMT) battery placed on the EU market from 2027-02-18 requires an electronic Digital Battery Passport regardless of kWh capacity.",
      warnings,
    };
  }

  if (input.category === "INDUSTRIAL_OVER_2KWH" || (kwh !== null && kwh > 2)) {
    const warnings: string[] = [];
    if (input.category !== "INDUSTRIAL_OVER_2KWH" && kwh !== null && kwh > 2) {
      warnings.push(
        `Capacity ${kwh} kWh exceeds the 2 kWh threshold — upgraded automatically to Article 77 ITEM_DPP (/01/{gtin14}/21/{serial}).`
      );
    }
    return {
      category: "INDUSTRIAL_OVER_2KWH",
      regulatoryMode: "ITEM_DPP",
      article77Mandatory: true,
      enforcementDate: EU_BATTERY_ART77_ENFORCEMENT_DATE,
      requiredGs1Ai: "21",
      canonicalPathTemplate: "/01/{gtin14}/21/{serial}",
      rationale:
        "Article 77(1): Industrial batteries with capacity > 2 kWh (including balcony solar and home energy storage systems) require an item-level Digital Battery Passport by 2027-02-18.",
      warnings,
    };
  }

  if (input.category === "PORTABLE_UNDER_2KWH") {
    const warnings: string[] = [];
    if (kwh === null) {
      warnings.push(
        "Confirm rated energy capacity is <= 2 kWh; packs > 2 kWh or powering LMT E-bikes fall under Article 77 ITEM_DPP."
      );
    }
    return {
      category: "PORTABLE_UNDER_2KWH",
      regulatoryMode: "BATCH_QR",
      article77Mandatory: false,
      enforcementDate: EU_BATTERY_ART77_ENFORCEMENT_DATE,
      requiredGs1Ai: "10",
      canonicalPathTemplate: "/01/{gtin14}/10/{batch}",
      rationale:
        "Article 13(6) & Annex VI: Portable batteries <= 2 kWh require a permanent QR code linking to statutory Annex VI information using batch/lot granularity (/01/{gtin14}/10/{batch}).",
      warnings,
    };
  }

  return {
    category: "SLI",
    regulatoryMode: "BATCH_QR",
    article77Mandatory: false,
    enforcementDate: EU_BATTERY_ART77_ENFORCEMENT_DATE,
    requiredGs1Ai: "10",
    canonicalPathTemplate: "/01/{gtin14}/10/{batch}",
    rationale:
      "Article 13(6) & Annex VI: SLI batteries require permanent QR code general information access (Annex VI) without an Article 77 item-level passport unless repurposed > 2 kWh.",
    warnings: [],
  };
}

/**
 * Builds an honest null metric slot compliant with Nov 2026 EU v4 Tier-1 rules:
 * never fabricates lab carbon footprint or recycled cobalt/lithium/nickel shares.
 */
export function buildHonestNullMetricSlot<T extends VisibilityTier>(
  visibilityTier: T,
  missingReason: string
) {
  const cleanReason =
    missingReason.trim() ||
    "Pending accredited lab test report (intentionally left null; never fabricated).";
  return {
    value: null,
    visibility_tier: visibilityTier,
    confidence_score: null,
    missing_reason: cleanReason,
    operator_confirmed: false,
  };
}

export function computeDaysUntilDeadline(
  targetIsoDate: string,
  nowDate: Date = new Date()
): number {
  const targetMs = Date.parse(`${targetIsoDate}T00:00:00Z`);
  if (!Number.isFinite(targetMs)) return 0;
  const nowUtcMidnight = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate()
  );
  return Math.ceil((targetMs - nowUtcMidnight) / 86_400_000);
}
