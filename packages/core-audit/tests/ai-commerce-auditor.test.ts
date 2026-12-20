import { describe, expect, it } from "vitest";
import {
  auditAiCommerceVisibility,
  detectStorefrontPlatform,
  guardedFetchOptionalResource,
  parseRobotsTxtAiAccess,
  runSiteAudit,
} from "../src/index.js";

const publicDnsLookup = async () => [{ address: "93.184.216.34", family: 4 }];

describe("ai-commerce-auditor (Human vs AI Crawler Split-View & Non-Shopify Parity)", () => {
  it("detects WooCommerce, Shopify, Shopware, Magento, PrestaShop, and WordPress fingerprints", () => {
    expect(
      detectStorefrontPlatform(
        '<html><head><link href="/wp-content/plugins/woocommerce/assets/css/woocommerce.css" /></head></html>'
      )
    ).toBe("woocommerce");
    expect(
      detectStorefrontPlatform('<html><head><script src="https://cdn.shopify.com/s/files/1/app.js"></script></head></html>')
    ).toBe("shopify");
    expect(
      detectStorefrontPlatform('<html><head><link href="/bundles/storefront/assets/css/all.css" /></head></html>')
    ).toBe("shopware");
    expect(
      detectStorefrontPlatform('<html><head><meta name="generator" content="WordPress 6.7" /></head></html>')
    ).toBe("wordpress");
    expect(detectStorefrontPlatform("<html><body><h1>Plain App</h1></body></html>")).toBe("custom_web");
  });

  it("catches RFC 9309 robots.txt named-group override traps and blocked AI search bots", () => {
    const trapRobots = [
      "User-agent: *",
      "Allow: /",
      "",
      "User-agent: OAI-SearchBot",
      "Allow: /blog/",
      "Disallow: /",
      "",
      "User-agent: PerplexityBot",
      "Disallow: /pricing",
    ].join("\n");

    const res = parseRobotsTxtAiAccess(trapRobots);
    expect(res.namedGroupOverrideTrap).toBe(true);
    expect(res.blockedSearchBots).toContain("OAI-SearchBot");
    expect(res.blockedSearchBots).toContain("PerplexityBot");
    expect(res.allowedSearchBots).toContain("Claude-SearchBot");
    expect(res.allowedSearchBots).toContain("Googlebot");
  });

  it("flags WooCommerce WAF block, missing SSR Offer schema, and Non-Shopify UCP/ACP parity gap", async () => {
    const wooHtml = `<!doctype html>
      <html lang="en">
        <head>
          <title>Alpine Espresso Store</title>
          <link rel="stylesheet" href="/wp-content/plugins/woocommerce/assets/css/woocommerce-layout.css" />
        </head>
        <body class="woocommerce-page">
          <main>
            <h1>Alpine Pro Espresso Machine</h1>
            <p>Precision dual-boiler espresso machine built in Milan with rotary pump and PID control.</p>
          </main>
        </body>
      </html>`;

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/robots.txt")) {
        return new Response("<html><title>Attention Required! | Cloudflare</title></html>", {
          status: 403,
          headers: {
            "content-type": "text/html",
            "cf-mitigated": "challenge",
          },
        });
      }
      if (url.endsWith("/.well-known/ucp") || url.endsWith("/llms.txt") || url.endsWith("/pricing.md")) {
        return new Response("Not Found", { status: 404, headers: { "content-type": "text/plain" } });
      }
      return new Response(wooHtml, { status: 200, headers: { "content-type": "text/html" } });
    };

    const report = await runSiteAudit("https://alpine-coffee.example", undefined, {
      fetchFn: mockFetch,
      lookupFn: publicDnsLookup,
    });

    expect(report.aiCommerce).toBeDefined();
    expect(report.aiCommerce?.detectedPlatform).toBe("woocommerce");
    expect(report.aiCommerce?.crawlerAccess.wafChallengeDetected).toBe(true);
    expect(report.aiCommerce?.agenticCommerceParity.hasShopifyParityGap).toBe(true);
    expect(report.aiCommerce?.splitViewVerdict).toBe("blocked_or_blind");
    const codes = report.aiCommerce?.findings.map((f) => f.code) ?? [];
    expect(codes).toContain("WAF_OR_ROBOTS_BLOCKS_AI_SEARCH");
    expect(codes).toContain("MISSING_SSR_PRICE_OR_PRODUCT_SCHEMA");
    expect(codes).toContain("NON_SHOPIFY_UCP_ACP_PARITY_GAP");
  });

  it("detects CSR empty JS shells and recognizes fully compliant AI-ready storefronts", async () => {
    const spaShell = `<!doctype html><html lang="en"><body><div id="root"></div><script type="module" src="/main.js"></script></body></html>`;
    const spaRes = await auditAiCommerceVisibility(
      "https://spa.example",
      spaShell,
      undefined,
      {
        fetchFn: async () => new Response("Not found", { status: 404 }),
        lookupFn: publicDnsLookup,
      }
    );
    expect(spaRes.ssrReadability.isCsrEmptyShell).toBe(true);
    expect(spaRes.findings.some((f) => f.code === "CSR_EMPTY_SHELL_HIDES_CONTENT")).toBe(true);

    const readyHtml = `<!doctype html>
      <html lang="en">
        <head>
          <title>Ready Store</title>
          <link rel="alternate" type="application/json" href="/.well-known/ucp" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Touring Gravel Bike",
              "gtin14": "04006381333931",
              "offers": {
                "@type": "Offer",
                "price": "1299.00",
                "priceCurrency": "EUR",
                "availability": "https://schema.org/InStock"
              }
            }
          </script>
        </head>
        <body>
          <main>
            <h1>Touring Gravel Bike</h1>
            <p>In stock now for €1299.00 with 2-year EU warranty and carbon fork.</p>
          </main>
        </body>
      </html>`;

    const readyRes = await auditAiCommerceVisibility(
      "https://ready.example",
      readyHtml,
      undefined,
      {
        fetchFn: async (input) => {
          const url = String(input);
          if (url.endsWith("/robots.txt")) {
            return new Response("User-agent: *\nAllow: /\n", {
              status: 200,
              headers: { "content-type": "text/plain" },
            });
          }
          if (url.endsWith("/.well-known/ucp")) {
            return new Response('{"version":"2026-08-25","endpoints":{"catalog":"/ucp/catalog.json"}}', {
              status: 200,
              headers: { "content-type": "application/json" },
            });
          }
          if (url.endsWith("/llms.txt")) {
            return new Response("# Ready Store\n\n> Summary\n\nBase URL: https://ready.example\n", {
              status: 200,
              headers: { "content-type": "text/markdown" },
            });
          }
          if (url.endsWith("/pricing.md")) {
            return new Response("# Ready Store Pricing\n\n- Touring Gravel Bike: EUR 1299.00 InStock\n", {
              status: 200,
              headers: { "content-type": "text/markdown" },
            });
          }
          return new Response("", { status: 404 });
        },
        lookupFn: publicDnsLookup,
      }
    );

    expect(readyRes.splitViewVerdict).toBe("ai_ready");
    expect(readyRes.findings).toEqual([]);
  });

  it("enforces SSRF protection on guardedFetchOptionalResource including redirect hops", async () => {
    await expect(
      guardedFetchOptionalResource("http://127.0.0.1/robots.txt", undefined, {
        lookupFn: publicDnsLookup,
      })
    ).rejects.toMatchObject({ code: "BLOCKED_HOST" });

    await expect(
      guardedFetchOptionalResource("https://example.com/robots.txt", undefined, {
        fetchFn: async () =>
          new Response(null, {
            status: 302,
            headers: { location: "http://169.254.169.254/latest/meta-data/" },
          }),
        lookupFn: publicDnsLookup,
      })
    ).rejects.toMatchObject({ code: "BLOCKED_HOST" });
  });
});
