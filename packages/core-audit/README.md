# `@siteready/core-audit`

100% stateless, MIT-licensed TypeScript library and CLI for:
- **Nov 2026 `llmstxt.org` v2.1 generation** (`# Title`, `> Summary`, `Base URL:`, relative links, zero `## Optional`, Markdown/prompt injection escaping)
- **6 deterministic WCAG 2.2 AA HTML DOM checks** (~35% machine-testable rule coverage; not legal advice)
- **AI Commerce / JSON-LD readiness diagnostics**
- **German § 14 BFSG / English accessibility statement generator**
- **Hardened SSRF outbound URL guard** (`localhost`, RFC1918, link-local/metadata IP blocking, 6s timeout, 1.5 MiB cap)

## Usage (Zero npm Required)

### In CI/CD (GitHub Marketplace Action, `<2s`)

```yaml
- uses: f-tiger/siteready-ai@v1
  with:
    url: https://your-site.example
    require_llms_txt: "true"
    fail_on_wcag_errors: "true"
```

### Local CLI from GitHub Source

```bash
git clone --depth 1 https://github.com/f-tiger/siteready-ai.git
cd siteready-ai && pnpm install && pnpm build
node packages/core-audit/dist/cli.js check https://your-site.example
```

Full interactive Fix-Packs & live README compliance badges: [https://siteready.agiscorecard.com/ai-agent-readiness-checker](https://siteready.agiscorecard.com/ai-agent-readiness-checker?utm_source=github_oss&utm_medium=oss&utm_campaign=core_audit_readme)
