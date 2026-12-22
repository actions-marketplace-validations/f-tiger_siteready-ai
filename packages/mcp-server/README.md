# `@siteready/mcp-server`

100% stateless MIT **Model Context Protocol (MCP)** server (`io.github.f-tiger/siteready-ai@1.3.0`) powered by `@siteready/core-audit`.

## 1. Zero-Install Remote MCP (Official MCP Registry — Recommended)

```bash
claude mcp add --transport http siteready https://siteready.agiscorecard.com/api/mcp
```

```json
{
  "mcpServers": {
    "siteready": {
      "type": "http",
      "url": "https://siteready.agiscorecard.com/api/mcp"
    }
  }
}
```

## 2. One-Click Desktop Extension (`.mcpb`)

Download [`siteready-mcp-1.3.0.mcpb`](https://github.com/f-tiger/siteready-ai/releases/download/v1.3.0/siteready-mcp-1.3.0.mcpb) from [GitHub Releases](https://github.com/f-tiger/siteready-ai/releases/tag/v1.3.0) and double-click to install in Claude Desktop or compatible MCPB hosts.

## 3. Local Stdio from GitHub Source (Optional)

```bash
git clone --depth 1 https://github.com/f-tiger/siteready-ai.git
cd siteready-ai && pnpm install && pnpm build
node packages/mcp-server/dist/index.js
```

## Included Stateless Tools

- `audit_site_readiness` (alias `audit_site`) — SSRF-guarded WCAG 2.2 AA DOM checks (~35% automated coverage; not legal advice) + Nov 2026 `llms.txt` v2.1 audit
- `preview_llms_txt` (alias `generate_llms_txt`) — Injection-sanitized Nov 2026 `llms.txt` v2.1 generator
- `get_fix_pack_options` — One-time Fix-Pack tiers (`$9.90` / `$29` / `$99`) & `/pricing.md`
- `search_verified_eu_energy_skus` — Read-only search over published EU Battery DPP SKUs (`Regulation (EU) 2023/1542`)

<!-- mcp-name: io.github.f-tiger/siteready-ai -->
