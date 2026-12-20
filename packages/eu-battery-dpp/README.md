# `@siteready/eu-battery-dpp`

MIT-licensed, 100% stateless TypeScript/Zod SDK and CLI for **Regulation (EU) 2023/1542** (EU Battery Digital Product Passport, mandatory **2027-02-18** for all LMT E-bike batteries and >2 kWh industrial storage).

## Quick Start (Zero npm Required)

### Option A: GitHub Marketplace Action (CI/CD, `<2s`)

```yaml
- uses: f-tiger/siteready-ai@v1
  with:
    url: https://your-store.example
    dpp_gtin: "4006381333931"
    dpp_serial: "BAT2027DE01"
```

### Option B: Run CLI Directly from GitHub Source

```bash
git clone --depth 1 https://github.com/f-tiger/siteready-ai.git
cd siteready-ai && pnpm install && pnpm build

# 1. Validate GTIN-14 Modulo-10, GS1 Character Set 82 serial/batch & EU 2023/1542 mode
node packages/eu-battery-dpp/dist/cli.js check-gtin 4006381333931 --serial BAT2027DE01 --category LMT_EBIKE

# 2. Scan a live /01/<gtin14>/21/<serial> Battery Passport URL for illegal cookies / GA4 / Shopify pixels (TDDDG § 25)
node packages/eu-battery-dpp/dist/cli.js scan-cookies https://siteready.agiscorecard.com/01/04260000000011/21/RV2027001

# 3. Validate an Annex VI / Annex XIII Battery Passport JSON file against strict Zod schema
node packages/eu-battery-dpp/dist/cli.js validate ./passport.json

# 4. Print a 1-page bilingual (ZH/EN) Pre-CNY carton QR risk & $79 lock approval sheet
node packages/eu-battery-dpp/dist/cli.js approval-sheet --brand "VoltBike GmbH" --gtin 4006381333931 --category LMT_EBIKE --kwh 0.72
```

## Key Features

- **GS1 Digital Link & Modulo-10 Validator (`gs1.ts`)**: Validates GTIN-8/12/13/14 check digits, normalizes to canonical GTIN-14, enforces GS1 Character Set 82 (1–20 chars, zero path traversal), and builds RFC 3986-safe `/01/{gtin14}/21/{serial}` or `/01/{gtin14}/10/{batch}` URLs.
- **Annex VI & Annex XIII Zod Schema (`schema.ts`)**: Enforces 3-Tier visibility redaction (`PUBLIC`, `LEGITIMATE_INTEREST`, `AUTHORITY`) and honest `null` + `missing_reason` slots for pending lab carbon footprint or recycled content shares.
- **LMT Zero-2kWh-Exemption Classifier (`regulation.ts`)**: Flags that **every LMT / E-bike battery** requires an Article 77 Digital Battery Passport by `2027-02-18` regardless of kWh rating.
- **SSRF-Guarded `/01/*` Cookie & Tracker Leak Scanner (`cookie-leak-scanner.ts`)**: Uses `@siteready/core-audit`'s `validateOutboundUrl` on every redirect hop (`redirect: "manual"`, 6s timeout, 1.5 MiB body cap) to catch `Set-Cookie`, GA4, Meta/TikTok pixels, Shopify Trekkie/Web Pixels, `youtube.com/embed` iframes, and external Google Fonts CDN calls on statutory passport routes.

## Need Print-Ready CMYK K100 EPS/PDF & EU Hosting?

This open-source package checks and validates your data locally. When you are ready to lock packaging artwork before printing or launch EU-resident hosting:
- Pure-black **CMYK K100 (`0 0 0 1 setcmykcolor`) PostScript EPS + PDF** print vectors (`>=12mm`, 4-module quiet zone)
- Isolated **Western Europe (`weur`)** zero-cookie `/01/*` hosting + **EU VIES VAT** repairer RBAC gate
- Customer **BYOC CNAME** routing + standalone **Cloudflare Worker `.zip` Escape Hatch** export

-> [https://siteready.agiscorecard.com/eu-battery](https://siteready.agiscorecard.com/eu-battery?utm_source=github_oss&utm_medium=oss&utm_campaign=eu_battery_dpp_readme)

> **Disclaimer**: SiteReady AI operates strictly as a technical compliance compiler and edge mirror, NOT as the statutory 10-year EU Economic Operator or legal custodian under Regulation (EU) 2023/1542. This package does not constitute legal advice.
