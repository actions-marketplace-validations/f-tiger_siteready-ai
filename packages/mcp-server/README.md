# `@siteready/mcp-server`

100% stateless MIT **Model Context Protocol (MCP)** stdio server (`io.github.f-tiger/siteready-ai`) powered by `@siteready/core-audit`.

## Zero-Install Remote MCP (Recommended)

```bash
claude mcp add --transport http siteready https://siteready.agiscorecard.com/api/mcp
```

## Local Stdio MCP (`npx`)

```json
{
  "mcpServers": {
    "siteready": {
      "command": "npx",
      "args": ["-y", "@siteready/mcp-server"]
    }
  }
}
```

## Desktop Extension (`.mcpb`)

Download `siteready-mcp-1.1.3.mcpb` from [GitHub Releases](https://github.com/f-tiger/siteready-ai/releases) and double-click to install in Claude Desktop or compatible MCPB hosts.

## Included Stateless Tools

- `audit_site_readiness` (alias `audit_site`) — SSRF-guarded WCAG 2.2 AA DOM checks (~35% automated coverage; not legal advice) + Nov 2026 `llms.txt` v2.1 audit
- `preview_llms_txt` (alias `generate_llms_txt`) — Injection-sanitized Nov 2026 `llms.txt` v2.1 generator
- `get_fix_pack_options` — One-time Fix-Pack tiers (`$9.90` / `$29` / `$99`) & `/pricing.md`
- `search_verified_eu_energy_skus` — Read-only search over published EU Battery DPP SKUs (`Regulation (EU) 2023/1542`)

<!-- mcp-name: io.github.f-tiger/siteready-ai -->
