import { describe, expect, it } from "vitest";
import { UrlGuardError } from "@siteready/core-audit";
import {
  BatteryPassportSchema,
  buildGs1DigitalLinkPath,
  buildHonestNullMetricSlot,
  buildPreCnyPrintApprovalSheet,
  classifyBatteryRegulationMode,
  listBlockingFieldsForPublish,
  scanBatteryPassportCookieLeaks,
  validateAndNormalizeGtin,
} from "../src/index.js";

const PUBLIC_DNS = async () => [{ address: "93.184.216.34", family: 4 }];

describe("@siteready/eu-battery-dpp", () => {
  it("validates GTIN-14 Modulo-10 and builds canonical GS1 Digital Link paths", () => {
    const ok = validateAndNormalizeGtin("4006381333931");
    expect(ok.valid).toBe(true);
    expect(ok.gtin14).toBe("04006381333931");

    const bad = validateAndNormalizeGtin("4006381333932");
    expect(bad.valid).toBe(false);

    expect(
      buildGs1DigitalLinkPath({
        gtin: "4006381333931",
        identifierType: "SERIAL",
        identifierValue: "BAT2027DE01",
      })
    ).toBe("/01/04006381333931/21/BAT2027DE01");
  });

  it("enforces LMT E-bike zero 2 kWh exemption and >2kWh industrial Art. 77 upgrade", () => {
    const lmt = classifyBatteryRegulationMode({
      category: "LMT_EBIKE",
      energyCapacityKwh: 0.5,
    });
    expect(lmt.regulatoryMode).toBe("ITEM_DPP");
    expect(lmt.article77Mandatory).toBe(true);
    expect(lmt.requiredGs1Ai).toBe("21");
    expect(lmt.warnings[0]).toContain("ZERO 2 kWh exemption");

    const upgraded = classifyBatteryRegulationMode({
      category: "PORTABLE_UNDER_2KWH",
      energyCapacityKwh: 2.56,
    });
    expect(upgraded.category).toBe("INDUSTRIAL_OVER_2KWH");
    expect(upgraded.regulatoryMode).toBe("ITEM_DPP");

    const portable = classifyBatteryRegulationMode({
      category: "PORTABLE_UNDER_2KWH",
      energyCapacityKwh: 1.0,
    });
    expect(portable.regulatoryMode).toBe("BATCH_QR");
    expect(portable.requiredGs1Ai).toBe("10");
  });

  it("keeps pending lab metrics honestly null with missing_reason and flags blocking publish fields", () => {
    const nullSlot = buildHonestNullMetricSlot(
      "PUBLIC",
      "Pending ISO 14067 accredited lab report"
    );
    expect(nullSlot.value).toBeNull();
    expect(nullSlot.missing_reason).toContain("ISO 14067");
    expect(nullSlot.operator_confirmed).toBe(false);

    expect(BatteryPassportSchema.safeParse({}).success).toBe(false);
    expect(listBlockingFieldsForPublish({}).length).toBeGreaterThan(0);
  });

  it("scans /01/* routes for Set-Cookie, GA4, Shopify pixels, and blocks SSRF/redirect-to-private-IP", async () => {
    // 1. Clean zero-cookie statutory DPP route
    const cleanFetch: typeof fetch = async () =>
      new Response(
        `<!doctype html><html lang="en"><head><title>EU Battery Passport</title></head><body><h1>Battery Passport</h1></body></html>`,
        { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }
      );
    const clean = await scanBatteryPassportCookieLeaks(
      "https://dpp.example.eu/01/04006381333931/21/SN01",
      { fetchFn: cleanFetch, lookupFn: PUBLIC_DNS }
    );
    expect(clean.ok).toBe(true);
    expect(clean.verdict).toBe("COMPLIANT_ZERO_TRACKING");
    expect(clean.setCookieCount).toBe(0);
    expect(clean.detectedTrackers).toHaveLength(0);

    // 2. Leaky Shopify / GA4 page triggers LEAK_DETECTED
    const leakyFetch: typeof fetch = async () => {
      const headers = new Headers({
        "content-type": "text/html; charset=utf-8",
      });
      headers.append("set-cookie", "_shopify_s=abc123; Path=/");
      headers.append("set-cookie", "_ga=GA1.1.123.456; Path=/");
      return new Response(
        `<html><head><script src="https://www.googletagmanager.com/gtag/js?id=G-TEST1234"></script><link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet"></head><body><script>window.trekkie = {};</script></body></html>`,
        { status: 200, headers }
      );
    };
    const leaky = await scanBatteryPassportCookieLeaks(
      "https://shop.example.de/pages/battery-passport",
      { fetchFn: leakyFetch, lookupFn: PUBLIC_DNS }
    );
    expect(leaky.ok).toBe(false);
    expect(leaky.verdict).toBe("LEAK_DETECTED");
    expect(leaky.setCookieNames).toEqual(["_shopify_s", "_ga"]);
    expect(leaky.detectedTrackers.map((t) => t.id)).toContain("ga4-gtag");
    expect(leaky.detectedTrackers.map((t) => t.id)).toContain("shopify-storefront-tracking");
    expect(leaky.detectedTrackers.map((t) => t.id)).toContain("external-google-fonts");

    // 3. Direct SSRF and redirect-hop SSRF are both rejected via url-guard
    await expect(
      scanBatteryPassportCookieLeaks("http://169.254.169.254/latest/meta-data/")
    ).rejects.toThrow(UrlGuardError);

    const ssrfRedirectFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1:8787/internal" },
      });
    await expect(
      scanBatteryPassportCookieLeaks("https://public.example.eu/01/04006381333931/21/SN01", {
        fetchFn: ssrfRedirectFetch,
        lookupFn: PUBLIC_DNS,
      })
    ).rejects.toThrow(UrlGuardError);
  });

  it("generates a bilingual 1-page pre-CNY print approval sheet with honest disclaimers", () => {
    const sheet = buildPreCnyPrintApprovalSheet({
      brandName: "VoltBike GmbH",
      modelName: "VB-720 LMT",
      gtin: "4006381333931",
      category: "LMT_EBIKE",
      energyCapacityKwh: 0.72,
      nowDate: new Date("2026-12-20T00:00:00Z"),
    });
    expect(sheet).toContain("04006381333931");
    expect(sheet).toContain("0 0 0 1 setcmykcolor");
    expect(sheet).toContain("$79");
    expect(sheet).toContain("2027-01-18");
    expect(sheet).toContain("2027-02-18");
    expect(sheet).toContain("NOT as the statutory 10-year EU Economic Operator");
  });
});
