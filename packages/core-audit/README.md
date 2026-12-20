# `@siteready/core-audit`

100% stateless, MIT-licensed TypeScript library and CLI for:
- **Nov 2026 `llmstxt.org` v2.1 generation** (`# Title`, `> Summary`, `Base URL:`, relative links, zero `## Optional`, Markdown/prompt injection escaping)
- **6 deterministic WCAG 2.2 AA HTML DOM checks** (~35% machine-testable rule coverage; not legal advice)
- **AI Commerce / JSON-LD readiness diagnostics**
- **German § 14 BFSG / English accessibility statement generator**
- **Hardened SSRF outbound URL guard** (`localhost`, RFC1918, link-local/metadata IP blocking, 6s timeout, 1.5 MiB cap)

## Usage

```bash
npx @siteready/core-audit check https://your-site.example
```

```ts
import { runSiteAudit } from "@siteready/core-audit";

const report = await runSiteAudit("https://your-site.example");
console.log(report.wcag.passedChecks, report.llmsTxt.content);
```

Full interactive Fix-Packs & live README compliance badges: [https://siteready.agiscorecard.com/ai-agent-readiness-checker](https://siteready.agiscorecard.com/ai-agent-readiness-checker?utm_source=npm_readme&utm_medium=oss)
