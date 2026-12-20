import { z } from "zod";

export const AuditUrlInputSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, "URL is required")
    .max(2048, "URL exceeds maximum length of 2048 characters"),
});

export type AuditUrlInput = z.infer<typeof AuditUrlInputSchema>;

export interface GuardedFetchOptions {
  timeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  userAgent?: string;
}

export interface GuardedFetchResult {
  finalUrl: string;
  origin: string;
  html: string;
  byteLength: number;
  status: number;
  contentType: string;
}

export interface LlmsLink {
  label: string;
  relativePath: string;
  section: string;
  context?: string;
}

export interface LlmsTxtResult {
  specVersion: "2.1-nov-2026";
  title: string;
  summary: string;
  baseUrl: string;
  sections: string[];
  linkCount: number;
  content: string;
}

export type WcagRuleId =
  | "img-alt"
  | "heading-hierarchy"
  | "form-labels"
  | "landmark-roles"
  | "html-lang"
  | "link-text";

export interface WcagIssue {
  ruleId: WcagRuleId;
  wcagCriterion: string;
  severity: "error" | "warning";
  message: string;
  selectorHint?: string;
  snippet?: string;
}

export interface WcagRuleSummary {
  ruleId: WcagRuleId;
  wcagCriterion: string;
  passed: boolean;
  errorCount: number;
  warningCount: number;
}

export interface WcagAuditResult {
  standard: "WCAG 2.2 AA (Automated DOM Subset)";
  checksRun: WcagRuleId[];
  passedChecks: number;
  totalChecks: number;
  ruleSummaries: WcagRuleSummary[];
  issueCounts: {
    errors: number;
    warnings: number;
  };
  issues: WcagIssue[];
  disclaimer: string;
}

export type StorefrontPlatform =
  | "woocommerce"
  | "wordpress"
  | "shopify"
  | "shopware"
  | "magento"
  | "prestashop"
  | "custom_web";

export type AiSearchBotId =
  | "OAI-SearchBot"
  | "PerplexityBot"
  | "Claude-SearchBot"
  | "Googlebot";

export interface OptionalResourceFetchResult {
  ok: boolean;
  url: string;
  finalUrl: string;
  status: number | null;
  contentType: string;
  body: string;
  byteLength: number;
  isSoftHtmlFallback: boolean;
  wafChallengeDetected: boolean;
  errorCode?: string;
}

export interface AiCommerceFinding {
  code:
    | "WAF_OR_ROBOTS_BLOCKS_AI_SEARCH"
    | "ROBOTS_NAMED_GROUP_OVERRIDE_TRAP"
    | "CSR_EMPTY_SHELL_HIDES_CONTENT"
    | "MISSING_SSR_PRICE_OR_PRODUCT_SCHEMA"
    | "MISSING_PRODUCT_GTIN_OR_AVAILABILITY"
    | "NON_SHOPIFY_UCP_ACP_PARITY_GAP"
    | "MISSING_NATIVE_LLMS_OR_PRICING_MD";
  severity: "critical" | "warning";
  title: string;
  humanView: string;
  aiCrawlerView: string;
  fixAction: string;
}

export interface AiCommerceAuditResult {
  detectedPlatform: StorefrontPlatform;
  platformLabel: string;
  crawlerAccess: {
    robotsTxtStatus: number | null;
    robotsTxtFound: boolean;
    wafChallengeDetected: boolean;
    namedGroupOverrideTrap: boolean;
    blockedSearchBots: AiSearchBotId[];
    allowedSearchBots: AiSearchBotId[];
  };
  ssrReadability: {
    ssrWordCount: number;
    isCsrEmptyShell: boolean;
    hasVisiblePriceInSsr: boolean;
    detectedVisiblePriceSample: string | null;
    hasProductOrOfferJsonLd: boolean;
    hasJsonLdPriceAndAvailability: boolean;
    hasGtinOrSkuIdentifier: boolean;
    detectedSchemaTypes: string[];
  };
  agenticCommerceParity: {
    isNonShopifyStoreOrSite: boolean;
    hasNativeUcpEndpoint: boolean;
    hasAgentCatalogLink: boolean;
    hasNativeLlmsTxt: boolean;
    hasPricingMd: boolean;
    hasShopifyParityGap: boolean;
  };
  splitViewVerdict: "blocked_or_blind" | "partial_leak" | "ai_ready";
  findings: AiCommerceFinding[];
}

export interface SiteAuditReport {
  url: string;
  origin: string;
  auditedAt: string;
  htmlByteLength: number;
  llmsTxt: LlmsTxtResult;
  wcag: WcagAuditResult;
  aiCommerce?: AiCommerceAuditResult;
}

