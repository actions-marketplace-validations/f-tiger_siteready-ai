import * as cheerio from "cheerio";
import type {
  AiCommerceAuditResult,
  AiCommerceFinding,
  AiSearchBotId,
  GuardedFetchOptions,
  OptionalResourceFetchResult,
  StorefrontPlatform,
} from "./types.js";
import { type DnsLookupFn, guardedFetchOptionalResource } from "./url-guard.js";

const AI_SEARCH_BOTS: readonly AiSearchBotId[] = [
  "OAI-SearchBot",
  "PerplexityBot",
  "Claude-SearchBot",
  "Googlebot",
] as const;

const PLATFORM_LABELS: Record<StorefrontPlatform, string> = {
  woocommerce: "WooCommerce (WordPress)",
  wordpress: "WordPress",
  shopify: "Shopify",
  shopware: "Shopware",
  magento: "Magento / Adobe Commerce",
  prestashop: "PrestaShop",
  custom_web: "Custom / Headless Web Storefront",
};

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

export function detectStorefrontPlatform(html: string): StorefrontPlatform {
  const lower = html.toLowerCase();
  if (
    lower.includes("/wp-content/plugins/woocommerce") ||
    lower.includes("woocommerce-layout") ||
    lower.includes("woocommerce-page") ||
    lower.includes("wc-block-") ||
    lower.includes('content="woocommerce')
  ) {
    return "woocommerce";
  }
  if (
    lower.includes("cdn.shopify.com") ||
    lower.includes("shopify.theme") ||
    lower.includes("shopify-digital-wallet") ||
    lower.includes("/api/ucp/mcp")
  ) {
    return "shopify";
  }
  if (lower.includes("shopware") || lower.includes("/bundles/storefront/")) {
    return "shopware";
  }
  if (
    lower.includes("mage.cookies") ||
    lower.includes("magento_") ||
    (lower.includes("requirejs/require") && lower.includes("mage/"))
  ) {
    return "magento";
  }
  if (lower.includes("prestashop") || lower.includes("/modules/ps_")) {
    return "prestashop";
  }
  if (
    lower.includes("/wp-content/") ||
    lower.includes("/wp-includes/") ||
    lower.includes('content="wordpress')
  ) {
    return "wordpress";
  }
  return "custom_web";
}

function matchesRobotsPattern(path: string, rawPattern: string): boolean {
  if (!rawPattern) return false;
  const endAnchored = rawPattern.endsWith("$");
  const clean = endAnchored ? rawPattern.slice(0, -1) : rawPattern;
  const escaped = clean
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const regex = new RegExp(`^${escaped}${endAnchored ? "$" : ""}`);
  return regex.test(path);
}

function evaluateGroupForPath(rules: RobotsRule[], targetPath: string): boolean {
  let bestLen = -1;
  let bestAllow = true;
  for (const rule of rules) {
    if (!rule.pattern) continue;
    if (matchesRobotsPattern(targetPath, rule.pattern)) {
      const len = rule.pattern.length;
      if (len > bestLen || (len === bestLen && rule.allow)) {
        bestLen = len;
        bestAllow = rule.allow;
      }
    }
  }
  return bestAllow;
}

export function parseRobotsTxtAiAccess(robotsBody: string): {
  blockedSearchBots: AiSearchBotId[];
  allowedSearchBots: AiSearchBotId[];
  namedGroupOverrideTrap: boolean;
} {
  const groups: RobotsGroup[] = [];
  let currentAgents: string[] = [];
  let currentRules: RobotsRule[] = [];
  let seenRuleInGroup = false;

  for (const rawLine of robotsBody.split(/\r?\n/)) {
    const cleanLine = rawLine.split("#")[0]?.trim() ?? "";
    if (!cleanLine) continue;
    const colonIdx = cleanLine.indexOf(":");
    if (colonIdx <= 0) continue;
    const directive = cleanLine.slice(0, colonIdx).trim().toLowerCase();
    const value = cleanLine.slice(colonIdx + 1).trim();

    if (directive === "user-agent") {
      if (seenRuleInGroup && currentAgents.length > 0) {
        groups.push({ agents: currentAgents, rules: currentRules });
        currentAgents = [];
        currentRules = [];
        seenRuleInGroup = false;
      }
      if (value) currentAgents.push(value.toLowerCase());
    } else if (directive === "allow" || directive === "disallow") {
      if (currentAgents.length === 0) continue;
      seenRuleInGroup = true;
      if (directive === "disallow" && value === "") {
        continue;
      }
      currentRules.push({ allow: directive === "allow", pattern: value });
    }
  }
  if (currentAgents.length > 0) {
    groups.push({ agents: currentAgents, rules: currentRules });
  }

  const wildcardRules: RobotsRule[] = [];
  for (const g of groups) {
    if (g.agents.includes("*")) {
      wildcardRules.push(...g.rules);
    }
  }
  const wildcardAllowsCatalog =
    evaluateGroupForPath(wildcardRules, "/") &&
    evaluateGroupForPath(wildcardRules, "/products") &&
    evaluateGroupForPath(wildcardRules, "/pricing");

  const blockedSearchBots: AiSearchBotId[] = [];
  const allowedSearchBots: AiSearchBotId[] = [];
  let namedGroupOverrideTrap = false;

  for (const bot of AI_SEARCH_BOTS) {
    const botLower = bot.toLowerCase();
    const specificRules: RobotsRule[] = [];
    let hasSpecificGroup = false;
    for (const g of groups) {
      if (g.agents.includes(botLower)) {
        hasSpecificGroup = true;
        specificRules.push(...g.rules);
      }
    }

    const effectiveRules = hasSpecificGroup ? specificRules : wildcardRules;
    const allowedRoot = evaluateGroupForPath(effectiveRules, "/");
    const allowedProducts = evaluateGroupForPath(effectiveRules, "/products");
    const allowedPricing = evaluateGroupForPath(effectiveRules, "/pricing");
    const isAllowed = allowedRoot && allowedProducts && allowedPricing;

    if (hasSpecificGroup && wildcardAllowsCatalog && !isAllowed) {
      namedGroupOverrideTrap = true;
    }

    if (isAllowed) {
      allowedSearchBots.push(bot);
    } else {
      blockedSearchBots.push(bot);
    }
  }

  // Also catch the inverse RFC 9309 trap: blocking `*` while only allowlisting 1-2 named bots
  if (!wildcardAllowsCatalog && allowedSearchBots.length > 0 && blockedSearchBots.length > 0) {
    namedGroupOverrideTrap = true;
  }

  return {
    blockedSearchBots,
    allowedSearchBots,
    namedGroupOverrideTrap,
  };
}

const VISIBLE_PRICE_RE =
  /(?:[$€£¥]\s?\d{1,6}(?:[.,]\d{2})?|\b\d{1,6}(?:[.,]\d{2})\s?(?:EUR|USD|GBP|CHF)\b|\b(?:EUR|USD|GBP|CHF)\s?\d{1,6}(?:[.,]\d{2})?\b)/;

function collectJsonLdNodes(parsed: unknown, acc: Record<string, unknown>[]): void {
  if (!parsed || typeof parsed !== "object") return;
  if (Array.isArray(parsed)) {
    for (const item of parsed) collectJsonLdNodes(item, acc);
    return;
  }
  const obj = parsed as Record<string, unknown>;
  acc.push(obj);
  if (Array.isArray(obj["@graph"])) {
    collectJsonLdNodes(obj["@graph"], acc);
  }
}

function normalizeSchemaTypes(rawType: unknown): string[] {
  if (typeof rawType === "string") return [rawType.replace(/^https?:\/\/schema\.org\//i, "")];
  if (Array.isArray(rawType)) {
    return rawType
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.replace(/^https?:\/\/schema\.org\//i, ""));
  }
  return [];
}

function hasValidOfferPriceAndAvailability(offers: unknown): boolean {
  if (!offers || typeof offers !== "object") return false;
  const list = Array.isArray(offers) ? offers : [offers];
  for (const rawOffer of list) {
    if (!rawOffer || typeof rawOffer !== "object") continue;
    const offer = rawOffer as Record<string, unknown>;
    const rawPrice = offer.price ?? offer.lowPrice;
    const hasPrice =
      (typeof rawPrice === "number" && Number.isFinite(rawPrice)) ||
      (typeof rawPrice === "string" && rawPrice.trim().length > 0);
    const hasAvailability =
      typeof offer.availability === "string" && offer.availability.trim().length > 0;
    if (hasPrice && hasAvailability) return true;
  }
  return false;
}

export function analyzeHtmlAiCommerceSignals(html: string): {
  detectedPlatform: StorefrontPlatform;
  ssrReadability: AiCommerceAuditResult["ssrReadability"];
  hasAgentCatalogLink: boolean;
} {
  const detectedPlatform = detectStorefrontPlatform(html);
  const $ = cheerio.load(html);

  const hasAgentCatalogLink =
    $('link[rel="ai-catalog"]').length > 0 ||
    $('link[rel="alternate"][type="application/json"]').length > 0 ||
    $('link[rel="alternate"][type="application/mcp-server-card+json"]').length > 0;

  const detectedSchemaTypes = new Set<string>();
  let hasProductOrOfferJsonLd = false;
  let hasJsonLdPriceAndAvailability = false;
  let hasGtinOrSkuIdentifier = false;

  $('script[type="application/ld+json"]').each((_idx, el) => {
    const raw = $(el).html()?.trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const nodes: Record<string, unknown>[] = [];
      collectJsonLdNodes(parsed, nodes);
      for (const node of nodes) {
        const types = normalizeSchemaTypes(node["@type"]);
        for (const t of types) detectedSchemaTypes.add(t);

        const isCommerceNode = types.some((t) =>
          ["Product", "SoftwareApplication", "WebApplication", "Offer", "AggregateOffer"].includes(t)
        );
        if (isCommerceNode) {
          hasProductOrOfferJsonLd = true;
        }
        if (
          types.includes("Offer") ||
          types.includes("AggregateOffer")
        ) {
          if (hasValidOfferPriceAndAvailability(node)) {
            hasJsonLdPriceAndAvailability = true;
          }
        }
        if (hasValidOfferPriceAndAvailability(node.offers)) {
          hasProductOrOfferJsonLd = true;
          hasJsonLdPriceAndAvailability = true;
        }
        for (const idKey of ["gtin", "gtin14", "gtin13", "gtin12", "gtin8", "sku", "mpn"]) {
          const val = node[idKey];
          if (typeof val === "string" && val.trim().length > 0) {
            hasGtinOrSkuIdentifier = true;
          }
        }
      }
    } catch {
      // Ignore invalid JSON-LD blocks
    }
  });

  const hasSpaMountMarker =
    $("#root, #app, #__next, [data-reactroot]").length > 0 ||
    $('script[type="module"]').length > 0;

  // Strip non-visible tags before counting initial SSR words
  const $clean = cheerio.load(html);
  $clean("script, style, noscript, svg, template").remove();
  const visibleBodyText = $clean("body").text().replace(/\s+/g, " ").trim();
  const words = visibleBodyText ? visibleBodyText.split(" ").filter(Boolean) : [];
  const ssrWordCount = words.length;
  const isCsrEmptyShell = ssrWordCount < 35 && hasSpaMountMarker;

  const priceMatch = visibleBodyText.match(VISIBLE_PRICE_RE);
  const itempropPrice = $('[itemprop="price"]').first().attr("content")?.trim() || null;
  const detectedVisiblePriceSample = priceMatch?.[0]?.trim() ?? itempropPrice;
  const hasVisiblePriceInSsr = Boolean(detectedVisiblePriceSample);

  return {
    detectedPlatform,
    hasAgentCatalogLink,
    ssrReadability: {
      ssrWordCount,
      isCsrEmptyShell,
      hasVisiblePriceInSsr,
      detectedVisiblePriceSample: detectedVisiblePriceSample ?? null,
      hasProductOrOfferJsonLd,
      hasJsonLdPriceAndAvailability,
      hasGtinOrSkuIdentifier,
      detectedSchemaTypes: Array.from(detectedSchemaTypes),
    },
  };
}

function isValidJsonPayload(probe: OptionalResourceFetchResult): boolean {
  if (!probe.ok || probe.isSoftHtmlFallback) return false;
  const trimmed = probe.body.trim();
  if (!trimmed.startsWith("{")) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

export async function auditAiCommerceVisibility(
  origin: string,
  html: string,
  options?: Partial<GuardedFetchOptions>,
  deps?: { fetchFn?: typeof fetch; lookupFn?: DnsLookupFn }
): Promise<AiCommerceAuditResult> {
  const htmlSignals = analyzeHtmlAiCommerceSignals(html);
  const probeTimeoutMs = Math.min(options?.timeoutMs ?? 2_500, 2_500);

  const [robotsProbe, ucpProbe, llmsProbe, pricingMdProbe] = await Promise.all([
    guardedFetchOptionalResource(`${origin}/robots.txt`, { timeoutMs: probeTimeoutMs }, deps),
    guardedFetchOptionalResource(
      `${origin}/.well-known/ucp`,
      { timeoutMs: probeTimeoutMs, accept: "application/json" },
      deps
    ),
    guardedFetchOptionalResource(`${origin}/llms.txt`, { timeoutMs: probeTimeoutMs }, deps),
    guardedFetchOptionalResource(`${origin}/pricing.md`, { timeoutMs: probeTimeoutMs }, deps),
  ]);

  const robotsTxtFound = robotsProbe.ok && !robotsProbe.isSoftHtmlFallback;
  const robotsAccess = robotsTxtFound
    ? parseRobotsTxtAiAccess(robotsProbe.body)
    : {
        blockedSearchBots: [] as AiSearchBotId[],
        allowedSearchBots: [...AI_SEARCH_BOTS],
        namedGroupOverrideTrap: false,
      };

  const wafChallengeDetected =
    robotsProbe.wafChallengeDetected ||
    ucpProbe.wafChallengeDetected ||
    llmsProbe.wafChallengeDetected ||
    robotsProbe.status === 403;

  const hasNativeUcpEndpoint =
    htmlSignals.detectedPlatform === "shopify" || isValidJsonPayload(ucpProbe);
  const hasNativeLlmsTxt =
    llmsProbe.ok && !llmsProbe.isSoftHtmlFallback && llmsProbe.body.trimStart().startsWith("#");
  const hasPricingMd =
    pricingMdProbe.ok && !pricingMdProbe.isSoftHtmlFallback && pricingMdProbe.body.trim().length > 20;

  const isNonShopifyStoreOrSite = htmlSignals.detectedPlatform !== "shopify";
  const hasShopifyParityGap =
    isNonShopifyStoreOrSite && !hasNativeUcpEndpoint && !htmlSignals.hasAgentCatalogLink;

  const findings: AiCommerceFinding[] = [];

  if (wafChallengeDetected || robotsAccess.blockedSearchBots.length > 0) {
    const blockedList =
      robotsAccess.blockedSearchBots.length > 0
        ? robotsAccess.blockedSearchBots.join(", ")
        : "AI discovery crawlers (HTTP 403 / WAF challenge)";
    findings.push({
      code: "WAF_OR_ROBOTS_BLOCKS_AI_SEARCH",
      severity: "critical",
      title: "Firewall or robots.txt blocks AI shopping & search crawlers",
      humanView: "Pages load normally in human Chrome/Safari browsers.",
      aiCrawlerView: wafChallengeDetected
        ? "Edge WAF / Bot Fight Mode returns HTTP 403 or a JS challenge — your store is invisible to ChatGPT & Perplexity."
        : `robots.txt disallows ${blockedList} from indexing product & pricing routes.`,
      fixAction:
        "Apply the Rescue Pack Cloudflare WAF AI-Search CIDR allowlist and purpose-split robots.txt.",
    });
  }

  if (robotsAccess.namedGroupOverrideTrap) {
    findings.push({
      code: "ROBOTS_NAMED_GROUP_OVERRIDE_TRAP",
      severity: "warning",
      title: "RFC 9309 robots.txt named-group override trap detected",
      humanView: "Site owner expects User-agent: * rules to cover all AI assistants.",
      aiCrawlerView:
        "Named bot directives override User-agent: * or narrow allowlists exclude Claude (Brave) & Perplexity discovery.",
      fixAction:
        "Replace brittle bot allowlists with wildcard search allow + explicit training-only opt-out.",
    });
  }

  if (htmlSignals.ssrReadability.isCsrEmptyShell) {
    findings.push({
      code: "CSR_EMPTY_SHELL_HIDES_CONTENT",
      severity: "critical",
      title: "Client-only JS shell renders near-blank HTML to AI crawlers",
      humanView: "Hydrated JS app renders full catalog, copy, and interactive pricing.",
      aiCrawlerView: `Initial non-JS HTML contains only ${htmlSignals.ssrReadability.ssrWordCount} visible words inside an empty SPA container (~80%+ of AI fetchers never execute JS).`,
      fixAction:
        "Deploy the Rescue Pack SSR JSON-LD + /pricing.md + Edge/WooCommerce feed shim.",
    });
  }

  if (
    !htmlSignals.ssrReadability.hasJsonLdPriceAndAvailability ||
    !htmlSignals.ssrReadability.hasVisiblePriceInSsr
  ) {
    findings.push({
      code: "MISSING_SSR_PRICE_OR_PRODUCT_SCHEMA",
      severity:
        htmlSignals.detectedPlatform === "woocommerce" ||
        htmlSignals.detectedPlatform === "shopware" ||
        htmlSignals.detectedPlatform === "magento" ||
        htmlSignals.detectedPlatform === "prestashop"
          ? "critical"
          : "warning",
      title: "Live price or Offer availability missing from initial SSR HTML / JSON-LD",
      humanView: htmlSignals.ssrReadability.hasVisiblePriceInSsr
        ? `Human shopper sees ${htmlSignals.ssrReadability.detectedVisiblePriceSample}, but machine Offer schema is incomplete.`
        : "Pricing is hidden behind JS toggles, sub-pages, or missing from initial HTML.",
      aiCrawlerView:
        "No verified SSR Schema.org Offer (price + availability) paired with visible HTML price — AI engines fall back to stale 3rd-party pages (pricing accuracy drops from 60% to 37%).",
      fixAction:
        "Install the <8KB WooCommerce AI Shopping Rescue plugin (or SSR Offer JSON-LD + /pricing.md).",
    });
  } else if (
    htmlSignals.ssrReadability.hasProductOrOfferJsonLd &&
    !htmlSignals.ssrReadability.hasGtinOrSkuIdentifier
  ) {
    findings.push({
      code: "MISSING_PRODUCT_GTIN_OR_AVAILABILITY",
      severity: "warning",
      title: "Product JSON-LD lacks GTIN / SKU / MPN identifier",
      humanView: "Product page renders title and price for human visitors.",
      aiCrawlerView:
        "ChatGPT Shopping (ACP) and Google AI Mode (UCP) silently filter out SKUs missing GTIN/SKU product identifiers during comparison queries.",
      fixAction:
        "Expose GTIN-14 / SKU identifiers via the WooCommerce AI Shopping Rescue feed.",
    });
  }

  if (hasShopifyParityGap) {
    findings.push({
      code: "NON_SHOPIFY_UCP_ACP_PARITY_GAP",
      severity: htmlSignals.detectedPlatform === "woocommerce" ? "critical" : "warning",
      title: `Non-Shopify AI Shopping Feed Gap (${PLATFORM_LABELS[htmlSignals.detectedPlatform]})`,
      humanView: "Storefront works for direct human visitors who already know your URL.",
      aiCrawlerView:
        "Shopify auto-enabled native /.well-known/ucp & /api/ucp/mcp for competitors; your domain exposes zero UCP or ACP machine-readable shopping feed.",
      fixAction:
        "Upload siteready-ai-shopping-rescue.zip to publish /.well-known/ucp, JSON product feed, and Instant IndexNow push in 5 minutes.",
    });
  }

  if (!hasNativeLlmsTxt || !hasPricingMd) {
    findings.push({
      code: "MISSING_NATIVE_LLMS_OR_PRICING_MD",
      severity: "warning",
      title: `Missing ${!hasNativeLlmsTxt && !hasPricingMd ? "/llms.txt and /pricing.md" : !hasNativeLlmsTxt ? "/llms.txt" : "/pricing.md"} machine discovery files`,
      humanView: "Navigation menus and pricing tiers require clicking through HTML pages.",
      aiCrawlerView:
        "Task & procurement agents find 404/HTML fallback when checking /pricing.md and /llms.txt (v2.1).",
      fixAction:
        "Serve the sanitized Nov 2026 v2.1 /llms.txt and plain-text /pricing.md included in the Rescue Pack.",
    });
  }

  const hasCritical = findings.some((f) => f.severity === "critical");
  const splitViewVerdict: AiCommerceAuditResult["splitViewVerdict"] = hasCritical
    ? "blocked_or_blind"
    : findings.length > 0
      ? "partial_leak"
      : "ai_ready";

  return {
    detectedPlatform: htmlSignals.detectedPlatform,
    platformLabel: PLATFORM_LABELS[htmlSignals.detectedPlatform],
    crawlerAccess: {
      robotsTxtStatus: robotsProbe.status,
      robotsTxtFound,
      wafChallengeDetected,
      namedGroupOverrideTrap: robotsAccess.namedGroupOverrideTrap,
      blockedSearchBots: robotsAccess.blockedSearchBots,
      allowedSearchBots: robotsAccess.allowedSearchBots,
    },
    ssrReadability: htmlSignals.ssrReadability,
    agenticCommerceParity: {
      isNonShopifyStoreOrSite,
      hasNativeUcpEndpoint,
      hasAgentCatalogLink: htmlSignals.hasAgentCatalogLink,
      hasNativeLlmsTxt,
      hasPricingMd,
      hasShopifyParityGap,
    },
    splitViewVerdict,
    findings,
  };
}
