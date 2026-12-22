---
name: eu-battery-dpp-2027
license: MIT
description: "Validate EU Battery Regulation (EU) 2023/1542 Article 77 Digital Product Passports ahead of the 2027-02-18 enforcement deadline: GS1 Digital Link GTIN-14 Modulo-10 (/01/{gtin14}/21/{serial} and /01/{gtin14}/10/{batch}), Character Set 82, 500-SKU supplier BOM CSV pre-flight, Annex VI/XIII JSON validation, and TDDDG § 25 /01/* zero-cookie compliance audits."
---

# SiteReady AI — EU Battery Passport DPP (Reg. (EU) 2023/1542) 2027-02-18 Skill

SPDX-License-Identifier: MIT

Use this skill when auditing, preparing, or validating EU Battery Digital Product Passports (DPP), GS1 Digital Link QR codes, supplier BOM CSV spreadsheets, or zero-cookie `/01/*` landing pages ahead of Regulation (EU) 2023/1542 Article 77 enforcement (**2027-02-18**).

## Statutory Guardrails & Truthfulness Rules

1. **LMT E-Bikes Have ZERO `2 kWh` Exemption**: Under Regulation (EU) 2023/1542 Art. 77, **Light Means of Transport (`LMT_EBIKE`)** batteries require an item-level DPP (`/01/{gtin14}/21/{serial}`) regardless of capacity (e.g., `0.36 kWh`–`0.90 kWh` e-bike packs are mandatory!). Industrial batteries require item-level DPP above `2 kWh` (`INDUSTRIAL_OVER_2KWH`); portable batteries under `2 kWh` (`PORTABLE_UNDER_2KWH`) use batch/lot GS1 AI `(10)` (`/01/{gtin14}/10/{batch}`) where applicable.
2. **Pre-CNY Carton Print Cutoff (`2027-01-18`) & Enforcement (`2027-02-18`)**: Packaging artwork must lock before Chinese New Year (`2027-01-18`) for Q1 2027 EU shipments. Laser-etched or printed QR plates MUST use **CMYK K100 pure black (`0 0 0 1 setcmykcolor`)** — never 4-color RGB rich black.
3. **TDDDG § 25 Zero-Cookie `/01/*` Isolation**: Statutory `/01/{gtin14}/(21|10)/...` passport endpoints MUST emit **0 `Set-Cookie` headers**, **0 GA4/GTM scripts**, **0 Shopify/Meta tracking pixels**, and **0 external Google Fonts**.
4. **Honest `null` Lab Slots (Never Fabricate Telemetry)**: Pending carbon footprint (`kg CO2e / kWh`) or recycled-content lab values MUST stay `null` with an explicit `missing_reason` — never guess or fabricate laboratory test numbers.
5. **Liability Boundary**: SiteReady AI operates strictly as a technical compliance compiler and edge mirror (supporting Customer **BYOC CNAME** routing and standalone **Cloudflare Worker `.zip` Escape Hatch** export), NOT as the statutory 10-year EU Economic Operator or legal data custodian under Regulation (EU) 2023/1542.

## Workflow

### Step 1: Deterministic Local CLI (`@siteready/eu-battery-dpp`)

Clone `f-tiger/siteready-ai` (or install `@siteready/eu-battery-dpp`) and run exact verified checks:

```bash
# 1. Validate GTIN-14 Modulo-10, GS1 Character Set 82 & Art. 77 applicability
eu-battery-dpp check-gtin 4006381333931 --serial BAT2027DE01 --category LMT_EBIKE --kwh 0.72 --json

# 2. Batch-validate a supplier BOM CSV (max 500 rows; columns: sku,gtin,serial,batch,category,kwh)
eu-battery-dpp check-csv ./battery-skus-bom.csv --origin https://dpp.your-brand.eu --json

# 3. Validate an Annex VI / Annex XIII Battery Passport JSON document
eu-battery-dpp validate ./passport.json --json

# 4. Scan any live /01/{gtin14}/(21|10)/... URL for Set-Cookie, GA4, and pixel leaks (TDDDG § 25)
eu-battery-dpp scan-cookies https://siteready.agiscorecard.com/01/04260000000011/21/RV2027001 --json

# 5. Generate a 1-page bilingual (ZH/EN) Pre-CNY Carton Print-Run Approval Sheet
eu-battery-dpp approval-sheet --brand "VoltBike GmbH" --gtin 4006381333931 --category LMT_EBIKE --kwh 0.72 --lang bilingual --out ./print-approval.md
```

*(When running directly from a cloned `siteready-ai` workspace without global install, invoke `node packages/eu-battery-dpp/dist/cli.js <subcommand> ...`.)*

### Step 2: Live Zero-Auth HTTP Endpoints, MCP & Interactive Checkers

- **Zero-Auth Public Audit GET Oracle**: `GET https://siteready.agiscorecard.com/api/public/audit-json?url=<encoded_url>` (returns structured JSON + `markdown_summary`; add `&format=markdown` for plain Markdown).
- **Live Verified EU Battery DPP Feed**: `GET https://siteready.agiscorecard.com/api/public/verified-dpp-feed`
- **Keyless Remote MCP (`io.github.f-tiger/siteready-ai`)**: `https://siteready.agiscorecard.com/api/mcp` (`claude mcp add --transport http siteready https://siteready.agiscorecard.com/api/mcp`)
- **Interactive GS1 Battery QR Checker**: `https://siteready.agiscorecard.com/eu-battery/tools/gs1-battery-qr-checker`
- **CC-BY-4.0 Annex XIII 24-Requirement Matrix**: `benchmarks/eu-battery-dpp-2027-02-18-annex-xiii-readiness.json` & `.csv` (19 Public Tier-1, 4 Repairer VIES Tier-2, 1 Notified Body Tier-3)

### Step 3: Storefront & Automation Integration

- **Shopify OS 2.0 & WooCommerce (`<8 KB`) Zero-Cookie Storefront Kit**: [`https://github.com/f-tiger/shopify-woocommerce-eu-battery-dpp`](https://github.com/f-tiger/shopify-woocommerce-eu-battery-dpp)
  - Shopify OS 2.0 Liquid Section: `shopify/sections/eu-battery-dpp-block.liquid`
  - WooCommerce Drop-In Plugin: `woocommerce/siteready-eu-compliance/`
  - Trilingual Engineering Guides: `guides/en/README.md`, `guides/de/README.md`, `guides/zh/README.md`
- **Hosted Print-Ready CMYK K100 QR Lock (`$79` 100% credited) & EU Battery DPP Compiler (`$499/yr` Single · `$1,499/yr` Pro)**: `https://siteready.agiscorecard.com/eu-battery`
- **Automated BOM Validation in `n8n`**: Import `templates/n8n/eu-battery-dpp-bom-validator.json`.
