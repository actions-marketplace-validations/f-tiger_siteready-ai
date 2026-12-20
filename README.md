# SiteReady AI — Open-Core EU Battery Passport (2023/1542), `llms.txt` v2.1, WCAG 2.2 AA & MCP Toolkit

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![CI](https://github.com/f-tiger/siteready-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/f-tiger/siteready-ai/actions/workflows/ci.yml)
[![SiteReady AI Live Audit](https://siteready.agiscorecard.com/api/badge?url=https%3A%2F%2Fsiteready.agiscorecard.com)](https://siteready.agiscorecard.com/check/siteready.agiscorecard.com)

**Live Platform:** [siteready.agiscorecard.com](https://siteready.agiscorecard.com) · **EU Battery Passport DPP (2027-02-18):** [/eu-battery](https://siteready.agiscorecard.com/eu-battery) · **AI-Agent Readiness Checker:** [/ai-agent-readiness-checker](https://siteready.agiscorecard.com/ai-agent-readiness-checker) · **Shopify & WooCommerce Storefront Kit:** [f-tiger/shopify-woocommerce-eu-battery-dpp](https://github.com/f-tiger/shopify-woocommerce-eu-battery-dpp) · **Remote MCP:** [/mcp](https://siteready.agiscorecard.com/mcp)

100% stateless, **MIT-licensed** TypeScript packages, CLI tools, Model Context Protocol (MCP) server, and `<2s` GitHub Action for European compliance engineering and AI-search readiness.

---

## 1. EU Battery Passport CLI & Zod SDK (`@siteready/eu-battery-dpp`)

Ahead of **Regulation (EU) 2023/1542 Article 77** (**2027-02-18** mandatory for all LMT E-bike batteries — **zero 2 kWh exemption** — and >2 kWh industrial storage):

```bash
# Validate GTIN-14 Modulo-10, GS1 Character Set 82 & Art. 77 applicability
npx @siteready/eu-battery-dpp check-gtin 4006381333931 --serial BAT2027DE01 --category LMT_EBIKE

# Scan any live /01/{gtin14}/21/{serial} passport URL for Set-Cookie / GA4 / Shopify pixels (TDDDG § 25)
npx @siteready/eu-battery-dpp scan-cookies https://siteready.agiscorecard.com/01/04260000000011/21/RV2027001

# Validate an Annex VI / Annex XIII Battery Passport JSON payload
npx @siteready/eu-battery-dpp validate ./passport.json

# Generate a 1-page bilingual (ZH/EN) Pre-CNY Carton Print-Run Approval Sheet
npx @siteready/eu-battery-dpp approval-sheet --brand "VoltBike GmbH" --gtin 4006381333931 --category LMT_EBIKE --kwh 0.72
```

- **Shopify OS 2.0 & WooCommerce (`<8 KB`) Zero-Cookie Storefront Kit + ZH/DE/EN Engineering Guide**: [github.com/f-tiger/shopify-woocommerce-eu-battery-dpp](https://github.com/f-tiger/shopify-woocommerce-eu-battery-dpp)

---

## 2. Fast (`<2s`) GitHub Action with PR Sticky Comments & SARIF 2.1.0

Pre-bundled single-file Node 20 runtime (`dist/action/index.mjs`) — zero `pnpm install` on your runner:

```yaml
- name: SiteReady AI Readiness & EU Compliance Gate
  uses: f-tiger/siteready-ai@v1
  with:
    url: https://your-store.example
    require_llms_txt: "true"
    fail_on_wcag_errors: "true"
    post_pr_comment: "true"
    sarif_file: "siteready-results.sarif"
    github_token: ${{ secrets.GITHUB_TOKEN }}
    # Optional EU Battery DPP GS1 Digital Link check:
    # dpp_gtin: "4006381333931"
    # dpp_serial: "BAT2027DE01"
```

---

## 3. Stateless Core Auditor (`@siteready/core-audit`), MCP Server & Agent Skill

- **CLI / Library**:
  ```bash
  npx @siteready/core-audit check https://your-site.example
  ```
- **Agent Skill** (Claude Code / Cursor / Codex):
  ```bash
  npx skills add f-tiger/siteready-ai --skill siteready-audit
  ```
- **Zero-Install Remote MCP** (`io.github.f-tiger/siteready-ai` in the Official MCP Registry):
  ```bash
  claude mcp add --transport http siteready https://siteready.agiscorecard.com/api/mcp
  ```
- **Local Stdio MCP (`npx` or `.mcpb` Desktop Extension)**:
  ```json
  { "mcpServers": { "siteready": { "command": "npx", "args": ["-y", "@siteready/mcp-server"] } } }
  ```

---

## Open-Core Architecture Boundary

| Layer | License | What It Includes |
| --- | :---: | --- |
| **Open-Source Packages (this repo)** | **MIT** | `@siteready/eu-battery-dpp` (GS1 Mod-10, Annex VI/XIII Zod, `/01/*` cookie-leak scanner, bilingual approval sheet), `@siteready/core-audit` (SSRF `url-guard`, Nov 2026 `llms.txt` v2.1 without `## Optional`, 6 deterministic WCAG 2.2 AA DOM checks, § 14 BFSG draft), stateless `@siteready/mcp-server` & `.mcpb`, `<2s` GitHub Action (`PR` comment + SARIF) |
| **Hosted Compliance Compiler ([siteready.agiscorecard.com](https://siteready.agiscorecard.com/eu-battery))** | Commercial | Print-ready **CMYK K100 (`0 0 0 1 setcmykcolor`)** PostScript EPS/PDF QR vectors (`$79` lock), Western Europe (`weur`) zero-cookie `/01/*` hosting + **EU VIES VAT** repairer RBAC gate, **BYOC CNAME** routing + standalone **Cloudflare Worker `.zip` Escape Hatch** export (`$420`/`$1,420`), and one-time IDE Fix-Packs (`$9.90` / `$29` / `$99`) |

## Disclaimers

> - **WCAG Automated Coverage**: Automated DOM checks cover approximately 35% of machine-testable WCAG 2.2 AA rules and do not constitute legal advice or a complete accessibility conformance audit. Manual testing with assistive technologies is required for full compliance.
> - **EU Battery Regulation Liability Boundary**: SiteReady AI operates strictly as a technical compliance compiler and edge mirror (supporting Customer BYOC CNAME routing and standalone Cloudflare Worker `.zip` Escape Hatch self-custody export), NOT as the statutory 10-year EU Economic Operator or legal data custodian under Regulation (EU) 2023/1542.

<!-- mcp-name: io.github.f-tiger/siteready-ai -->
