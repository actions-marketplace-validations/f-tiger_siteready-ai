import {
  type DnsLookupFn,
  UrlGuardError,
  validateOutboundUrl,
} from "@siteready/core-audit";

/**
 * EU Battery Passport `/01/*` Cookie, GA4 & Marketing Tracker Leak Scanner
 *
 * Statutory basis:
 * - EU TDDDG § 25 (German Telecommunications Digital Services Data Protection Act)
 * - GDPR Art. 5(1)(c) data minimization
 * - Regulation (EU) 2023/1542 Annex XIII: statutory Digital Product Passport views
 *   must be directly accessible without consent walls, marketing cookies, or third-party trackers.
 *
 * Security invariants (GEMINI.md § 3):
 * - Every initial URL and every HTTP redirect hop (`redirect: "manual"`, max 5 hops)
 *   MUST pass `validateOutboundUrl` from `@siteready/core-audit` (blocking localhost,
 *   127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16, IPv6 private/ULA,
 *   and non-HTTP(S) schemes).
 * - Strict 6s timeout and 1.5 MiB (`1,572,864` bytes) streaming body cap.
 */

const SCAN_TIMEOUT_MS = 6_000;
const SCAN_MAX_BYTES = 1_572_864; // 1.5 MiB
const SCAN_MAX_REDIRECTS = 5;

export interface DetectedTrackerFinding {
  id: string;
  category: "analytics" | "advertising_pixel" | "ecommerce_tracking" | "external_font" | "third_party_embed";
  severity: "error" | "warning";
  label: string;
  evidence: string;
}

export interface DppCookieLeakScanResult {
  ok: boolean;
  url: string;
  finalUrl: string;
  statusCode: number;
  redirectHops: number;
  htmlByteLength: number;
  setCookieCount: number;
  setCookieNames: string[];
  detectedTrackers: DetectedTrackerFinding[];
  verdict: "COMPLIANT_ZERO_TRACKING" | "LEAK_DETECTED";
  remediationUrl: string;
  summary: string;
}

const TRACKER_SIGNATURES: ReadonlyArray<{
  id: string;
  category: DetectedTrackerFinding["category"];
  severity: DetectedTrackerFinding["severity"];
  label: string;
  pattern: RegExp;
}> = [
  {
    id: "ga4-gtag",
    category: "analytics",
    severity: "error",
    label: "Google Tag Manager / GA4 script",
    pattern: /googletagmanager\.com\/(?:gtag\/js|gtm\.js)|google-analytics\.com\/(?:g\/collect|analytics\.js)/i,
  },
  {
    id: "ga-inline-cookie",
    category: "analytics",
    severity: "error",
    label: "Inline GA4 gtag() / _ga cookie reference",
    pattern: /\bgtag\(\s*['"](?:config|event)['"]|document\.cookie\s*=|_ga=|_gid=/i,
  },
  {
    id: "meta-pixel",
    category: "advertising_pixel",
    severity: "error",
    label: "Meta / Facebook Pixel",
    pattern: /connect\.facebook\.net\/[^"']*fbevents\.js|\bfbq\(\s*['"]init['"]/i,
  },
  {
    id: "tiktok-pixel",
    category: "advertising_pixel",
    severity: "error",
    label: "TikTok Advertising Pixel",
    pattern: /analytics\.tiktok\.com\/i18n\/pixel|\bttq\.load\(/i,
  },
  {
    id: "shopify-storefront-tracking",
    category: "ecommerce_tracking",
    severity: "error",
    label: "Shopify storefront analytics / web-pixel / trekkie",
    pattern: /shopify\.com\/s\/javascripts\/tricorder|trekkie|web-pixels-manager|_shopify_s|_shopify_y/i,
  },
  {
    id: "klaviyo-hotjar-clarity",
    category: "advertising_pixel",
    severity: "error",
    label: "Third-party marketing / session-replay tracker (Klaviyo / Hotjar / Clarity)",
    pattern: /static\.klaviyo\.com|static\.hotjar\.com|clarity\.ms\/tag/i,
  },
  {
    id: "youtube-cookie-iframe",
    category: "third_party_embed",
    severity: "error",
    label: "Standard youtube.com/embed iframe (sets DoubleClick/Google cookies on load)",
    pattern: /<iframe[^>]+src=["']https?:\/\/(?:www\.)?youtube\.com\/embed\//i,
  },
  {
    id: "external-google-fonts",
    category: "external_font",
    severity: "warning",
    label: "External Google Fonts CDN request (German LG München GDPR IP transfer risk)",
    pattern: /fonts\.googleapis\.com|fonts\.gstatic\.com/i,
  },
];

function extractSetCookieHeaders(headers: Headers): string[] {
  const maybeGetSetCookie = (
    headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  if (typeof maybeGetSetCookie === "function") {
    return maybeGetSetCookie.call(headers).filter(Boolean);
  }
  const combined = headers.get("set-cookie");
  if (!combined) return [];
  // Split multiple Set-Cookie values while avoiding Expires=Wed, 21 Oct... commas
  return combined
    .split(/,(?=\s*[!#$%&'*+\-.^_`|~0-9A-Za-z]+=)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseCookieName(rawSetCookie: string): string {
  const eqIdx = rawSetCookie.indexOf("=");
  if (eqIdx <= 0) return rawSetCookie.slice(0, 40).trim();
  return rawSetCookie.slice(0, eqIdx).trim().slice(0, 64);
}

async function readBoundedText(
  res: Response,
  maxBytes: number
): Promise<{ text: string; byteLength: number }> {
  const contentLengthHeader = res.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      throw new UrlGuardError(
        "BODY_TOO_LARGE",
        `Response Content-Length (${declared} bytes) exceeds 1.5 MiB safety cap.`
      );
    }
  }

  if (!res.body) {
    return { text: "", byteLength: 0 };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new UrlGuardError(
          "BODY_TOO_LARGE",
          `Response stream exceeded 1.5 MiB safety cap (${maxBytes} bytes).`
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    text: new TextDecoder("utf-8", { fatal: false }).decode(merged),
    byteLength: totalBytes,
  };
}

/**
 * Scans a public EU Battery Passport URL (`/01/{gtin14}/21/{serial}` or `/p/...`)
 * for Set-Cookie headers, analytics scripts, ad pixels, and external font CDNs.
 */
export async function scanBatteryPassportCookieLeaks(
  rawUrl: string,
  deps?: {
    fetchFn?: typeof fetch;
    lookupFn?: DnsLookupFn;
    timeoutMs?: number;
  }
): Promise<DppCookieLeakScanResult> {
  const fetchImpl = deps?.fetchFn ?? globalThis.fetch;
  const timeoutMs = deps?.timeoutMs ?? SCAN_TIMEOUT_MS;
  const startedAt = Date.now();

  let currentUrl = (await validateOutboundUrl(rawUrl, { lookupFn: deps?.lookupFn })).href;
  let redirectHops = 0;
  const collectedCookieNames: string[] = [];

  while (true) {
    const elapsed = Date.now() - startedAt;
    const remaining = Math.max(250, timeoutMs - elapsed);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);

    let res: Response;
    try {
      res = await fetchImpl(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          "User-Agent":
            "SiteReady-EU-Battery-DPP-CLI/1.0 (+https://github.com/f-tiger/siteready-ai)",
        },
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        throw new UrlGuardError(
          "TIMEOUT",
          `Timed out after ${timeoutMs}ms while scanning ${currentUrl}.`
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    for (const rawCookie of extractSetCookieHeaders(res.headers)) {
      collectedCookieNames.push(parseCookieName(rawCookie));
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => undefined);
      if (!location) {
        break;
      }
      redirectHops += 1;
      if (redirectHops > SCAN_MAX_REDIRECTS) {
        throw new UrlGuardError(
          "TOO_MANY_REDIRECTS",
          `Exceeded maximum redirect hops (${SCAN_MAX_REDIRECTS}).`
        );
      }
      const nextHref = new URL(location, currentUrl).href;
      currentUrl = (await validateOutboundUrl(nextHref, { lookupFn: deps?.lookupFn })).href;
      continue;
    }

    const { text: html, byteLength } = await readBoundedText(res, SCAN_MAX_BYTES);
    const detectedTrackers: DetectedTrackerFinding[] = [];

    for (const sig of TRACKER_SIGNATURES) {
      const match = sig.pattern.exec(html);
      if (match) {
        detectedTrackers.push({
          id: sig.id,
          category: sig.category,
          severity: sig.severity,
          label: sig.label,
          evidence: match[0].slice(0, 120),
        });
      }
    }

    const uniqueCookieNames = [...new Set(collectedCookieNames)];
    const hasBlockingError =
      uniqueCookieNames.length > 0 ||
      detectedTrackers.some((t) => t.severity === "error");
    const verdict: DppCookieLeakScanResult["verdict"] = hasBlockingError
      ? "LEAK_DETECTED"
      : "COMPLIANT_ZERO_TRACKING";

    const summary =
      verdict === "COMPLIANT_ZERO_TRACKING"
        ? detectedTrackers.length === 0
          ? "PASS: Zero Set-Cookie headers, zero analytics/ad pixels, and zero external font CDN requests detected."
          : `PASS WITH WARNINGS: Zero Set-Cookie headers or tracking pixels detected, but ${detectedTrackers.length} warning(s) found (e.g., external font CDN).`
        : `LEAK DETECTED: Found ${uniqueCookieNames.length} Set-Cookie header(s) and ${detectedTrackers.filter((t) => t.severity === "error").length} tracking script/embed error(s) on statutory battery passport route.`;

    return {
      ok: verdict === "COMPLIANT_ZERO_TRACKING",
      url: rawUrl,
      finalUrl: currentUrl,
      statusCode: res.status,
      redirectHops,
      htmlByteLength: byteLength,
      setCookieCount: uniqueCookieNames.length,
      setCookieNames: uniqueCookieNames,
      detectedTrackers,
      verdict,
      remediationUrl:
        "https://siteready.agiscorecard.com/eu-battery?utm_source=npm_cli&utm_medium=terminal&utm_campaign=cookie_leak_scan",
      summary,
    };
  }

  throw new UrlGuardError(
    "FETCH_ERROR",
    `Redirect response from ${currentUrl} lacked a Location header.`
  );
}
