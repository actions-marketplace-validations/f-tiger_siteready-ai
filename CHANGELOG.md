# Changelog

All notable changes to `f-tiger/siteready-ai` are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.1] - 2026-12-28

Patch release aligning `v1.3.1` GitHub Marketplace metadata, `.mcpb` release assets, and agent skill guidance with `siteready-eu.com` canonicalization and supply-chain verification bridges (`5c301ad`, `cdb53cf`, `4a3588c`). **MCP tool count and tool schemas are unchanged** (`CASE-BOT-002`).

### Added
- **Shared-Subdomain (`.cloud.run`) Launch & Cold-Start Guidance (`5c301ad`)**: Expanded agent skill and README guidance for diagnosing shared PaaS subdomain indexing walls, cold-start crawler timeouts, and Nov 2026 `llms.txt` v2.1 compliance.
- **`SkillShield` `SKILL.md` & `.mcp.json` Supply-Chain Bridge (`4a3588c`)**: Added companion documentation linking multi-file `SKILL.md` / `.mcp.json` prompt-injection scanning and signed CycloneDX 1.6 OWASP AI-BOM export (`https://agiscorecard.com/skillshield?utm_source=siteready_ai&utm_medium=referral&utm_campaign=changelog_v131`) while keeping 100% of `@siteready/core-audit`, `@siteready/eu-battery-dpp`, and single-repo CI checks MIT-free.

### Changed
- **Canonical `siteready-eu.com` Endpoints (`cdb53cf`)**: Updated documentation, PR-comment deep links, and EU Battery DPP `2027-01-18` pre-CNY carton QR lock references to canonical `https://siteready-eu.com`.

## [1.3.0] - 2026-12-22

Release prep aligning `package.json`, `@siteready/eu-battery-dpp`, `@siteready/mcp-server`, `server.json`, `.mcpb` packaging, and GitHub Action SARIF metadata with changes merged since `v1.2.0` (`8bd60eb`, `55fd52c`, `8bf9b90`). **MCP tool count and tool schemas are unchanged** (`CASE-BOT-002`).

### Added
- **EU Battery DPP Agent Skill (`8bd60eb`)**: Added `skills/eu-battery-dpp-2027/SKILL.md` covering Regulation (EU) 2023/1542 Article 77 (`2027-02-18` deadline, `2027-01-18` pre-CNY carton print cutoff), zero 2 kWh exemption for `LMT_EBIKE`, pure-black CMYK K100 (`0 0 0 1 setcmykcolor`) QR requirements, TDDDG § 25 `/01/*` zero-cookie checks, honest `null` lab slots, and CLI/HTTP/MCP workflows.
- **Sticky PR-Comment Visual Compliance Badge (`8bd60eb`)**: Updated `tools/ci-action/run-siteready-action.mjs` (and rebuilt `dist/action/index.mjs`) to render the live SVG compliance badge visually above the Markdown summary table alongside the copyable README badge snippet.
- **Copy-Paste PR Gate Workflow (`8bd60eb`)**: Added `.github/workflows/example-pr-gate.yml` (`workflow_dispatch` with `tools/ci-action/smoke-fixture.html`, guarded SARIF 2.1.0 upload, sticky PR comment config, and Job Summary badge output).
- **Validated `n8n` Workflow Templates (`8bd60eb`)**: Added two importable templates with zero hardcoded secrets — `templates/n8n/competitor-llms-wcag-drift-monitor.json` (zero-auth `GET /api/public/audit-json` multi-domain monitor) and `templates/n8n/eu-battery-dpp-bom-validator.json` (CC-BY-4.0 Annex XIII matrix + `/api/public/verified-dpp-feed` validator).
- **OSS Regression Tests (`8bd60eb`, `55fd52c`, `8bf9b90`)**: Expanded `tests/ci-action-oss.test.ts` and `packages/core-audit/tests/url-guard.test.ts` covering `SKILL.md` frontmatter, `n8n` multi-item evaluation, RFC 4180 BOM CSV parsing, PR Markdown escaping, `action.yml` expression checks, and SSRF edge cases.

### Security
- **SSRF & Redirect Hardening (`55fd52c`)**: Hardened `packages/core-audit/src/url-guard.ts` to block SIIT IPv4-translated `::ffff:0:0:0/96` (RFC 2765), discard-only `100::/64` (RFC 6666), deprecated site-local `fec0::/10` (RFC 3879), and `*.localhost.localdomain`; safely catches malformed redirect `Location` headers in `guardedFetchHtml` and `guardedFetchOptionalResource`.
- **RFC 4180 BOM CSV Parser (`55fd52c`)**: Replaced naive comma splitting in `verifyDppBomCsv` (`tools/ci-action/run-siteready-action.mjs`) with `parseCsvRecords` supporting quoted commas, escaped double quotes, CRLF line endings, and unterminated-quote errors.
- **PR-Comment Markdown Escaping (`55fd52c`)**: Added `sanitizeMarkdownTableCell` and `sanitizeMarkdownCodeCell` in `tools/ci-action/run-siteready-action.mjs` to neutralize untrusted pipes, HTML tags, brackets, backticks, and control characters from `/llms.txt`, BOM CSV SKUs, and WCAG findings, plus parenthesis encoding in `buildDeepLinks`.

### Fixed
- **GitHub Marketplace `action.yml` Validation (`8bf9b90`)**: Removed disallowed `${{ secrets.GITHUB_TOKEN }}` expression text from `action.yml` metadata description and added a regression guard ensuring `action.yml` contains zero `${{ }}` expression tokens.

### Changed
- Aligned version metadata to `1.3.0` across `package.json`, `packages/eu-battery-dpp/package.json`, `packages/mcp-server/package.json`, `server.json`, `.github/workflows/release-assets.yml` (default tag `v1.1.4` -> `v1.3.0`), `scripts/build-mcpb.mjs` fallback version, `tools/ci-action/run-siteready-action.mjs` SARIF tool driver version (rebuilding `dist/action/index.mjs`), `packages/mcp-server/README.md`, and `README.md` (adding header links to `/vs/profound`, `/benchmarks`, and `f-tiger/siteready-ai`).

## [1.2.0] - 2026-12-21

- Published CC-BY-4.0 `2027-02-18` Annex XIII readiness CSV/JSON dataset (`24` gates) and multi-SKU batch BOM CSV validator (`dpp_csv`) in `674ed56`.
- Published anonymized CC-BY-4.0 `n=273` EU SMB & public OSS AI-readiness dataset mirror (`6f18d95`).
- Added live WooCommerce AI Shopping Rescue (`/woocommerce-ai-shopping-rescue`), Glama badge, and zero-npm Quick Start documentation (`8c90b7d`, `70753e8`, `224c3e6`).

## [1.1.4] - 2026-12-20

- Updated `action.yml` to satisfy GitHub Marketplace rules (`<125`-char description, blue branding) and added automated `.mcpb` release asset upload workflow (`88ea8fe`, `5f0c020`, `0bcb004`).

## [1.1.3] - 2026-12-20

- Initial MIT open-core monorepo launch: `@siteready/eu-battery-dpp`, `@siteready/core-audit`, `@siteready/mcp-server`, and pre-bundled `<2s` GitHub Action (`b3ea9fe`).
