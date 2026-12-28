export type RiskVerdict = "safe" | "suspicious";

export type SignalSeverity = "high" | "medium" | "low" | "info";

export interface ForensicSignal {
  severity: SignalSeverity;
  label: string;
  detail: string;
}

export interface DetectedTraps {
  hasPasswordInput: boolean;
  hasCardInput: boolean;
  hasUrgencyLanguage: boolean;
  externalFormAction: boolean;
}

export interface NormalizedUrlResult {
  normalizedUrl: string;
  originalHost: string;
  isHttps: boolean;
  hasPunycode: boolean;
}

export interface ForensicsInput {
  originalHost: string;
  finalHost: string;
  finalUrl?: string;
  redirectChain: string[];
  isHttps: boolean;
  hasPunycode: boolean;
  domainAgeDays?: number;
  pageText?: string;
  detectedTraps?: DetectedTraps;
}

export interface ForensicsResult {
  verdict: RiskVerdict;
  riskScore: number;
  brandImpersonated?: string;
  signals: ForensicSignal[];
  fallbackSummary: string;
  fallbackNextSteps: string[];
}

const MULTI_PART_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "gov.uk",
  "ac.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
  "ne.jp",
  "or.jp",
  "com.br",
  "co.nz",
  "co.za",
  "com.mx",
  "com.sg",
  "co.in",
]);

const KNOWN_SHORTENERS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "ow.ly",
  "rb.gy",
  "is.gd",
  "cutt.ly",
  "shorturl.at",
  "rebrand.ly",
  "goo.gl",
  "buff.ly",
  "lnkd.in",
]);

const HIGH_RISK_TLDS = new Set([
  "xyz",
  "top",
  "click",
  "zip",
  "mov",
  "gq",
  "tk",
  "ml",
  "cf",
  "work",
  "loan",
  "buzz",
  "rest",
  "cfd",
]);

interface BrandRule {
  brand: string;
  tokens: string[];
  officialDomains: string[];
}

const BRAND_RULES: BrandRule[] = [
  { brand: "USPS", tokens: ["usps"], officialDomains: ["usps.com", "usps.gov"] },
  { brand: "FedEx", tokens: ["fedex"], officialDomains: ["fedex.com"] },
  { brand: "UPS", tokens: ["ups-delivery", "ups-track", "ups-parcel"], officialDomains: ["ups.com"] },
  { brand: "Chase", tokens: ["chase", "jpmorgan"], officialDomains: ["chase.com", "jpmorgan.com"] },
  { brand: "Bank of America", tokens: ["bankofamerica", "bofa"], officialDomains: ["bankofamerica.com", "bofa.com"] },
  { brand: "Wells Fargo", tokens: ["wellsfargo"], officialDomains: ["wellsfargo.com"] },
  { brand: "PayPal", tokens: ["paypal"], officialDomains: ["paypal.com", "paypal.me"] },
  { brand: "Apple", tokens: ["apple", "icloud"], officialDomains: ["apple.com", "icloud.com"] },
  { brand: "Google", tokens: ["google", "gmail"], officialDomains: ["google.com", "gmail.com", "accounts.google.com"] },
  { brand: "Microsoft", tokens: ["microsoft", "office365", "onedrive"], officialDomains: ["microsoft.com", "live.com", "office.com", "outlook.com"] },
  { brand: "Amazon", tokens: ["amazon", "amzn"], officialDomains: ["amazon.com", "amzn.to", "aws.amazon.com"] },
  { brand: "Netflix", tokens: ["netflix"], officialDomains: ["netflix.com"] },
  { brand: "Stripe", tokens: ["stripe"], officialDomains: ["stripe.com"] },
  { brand: "IRS", tokens: ["irs-gov", "irs-refund", "irs-tax"], officialDomains: ["irs.gov"] },
  { brand: "Coinbase", tokens: ["coinbase"], officialDomains: ["coinbase.com"] },
  { brand: "DocuSign", tokens: ["docusign"], officialDomains: ["docusign.com", "docusign.net"] },
];

const URGENCY_PATTERNS = [
  /verify\s+(your\s+)?(account|identity)\s+immediately/i,
  /account\s+(has\s+been\s+)?(suspended|locked|frozen|restricted)/i,
  /redelivery\s+fee/i,
  /act\s+within\s+\d+\s+(hours?|minutes?)/i,
  /unauthorized\s+(login|sign[- ]?in|transaction)/i,
  /pay\s+with\s+(a\s+)?gift\s+card/i,
  /final\s+notice/i,
  /urgent\s+action\s+required/i,
];

function stripIpv6Brackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;
}

export function isIpLiteral(hostname: string): boolean {
  const clean = stripIpv6Brackets(hostname.toLowerCase());
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return true;
  if (/^(0x[0-9a-f]+|\d+)$/.test(clean)) return true;
  if (clean.includes(":")) return true;
  return false;
}

export function isPrivateHost(hostname: string): boolean {
  const clean = stripIpv6Brackets(hostname.trim().toLowerCase()).replace(/\.$/, "");
  if (!clean) return true;

  if (
    clean === "localhost" ||
    clean.endsWith(".localhost") ||
    clean.endsWith(".local") ||
    clean.endsWith(".internal") ||
    clean === "0.0.0.0"
  ) {
    return true;
  }

  // Pure decimal or hex IP obfuscation (e.g., 2130706433 or 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/.test(clean)) {
    return true;
  }

  // IPv4 literal check
  const ipv4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }

  // IPv6 loopback, link-local, unique-local, or IPv4-mapped addresses
  if (clean.includes(":")) {
    if (
      clean === "::1" ||
      clean === "::" ||
      clean.startsWith("fe80:") ||
      clean.startsWith("fc") ||
      clean.startsWith("fd") ||
      clean.startsWith("::ffff:")
    ) {
      return true;
    }
  }

  return false;
}

export function normalizeAndValidateUrl(raw: string): NormalizedUrlResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("URL cannot be empty.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid URL format. Include http:// or https://.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Blocked unsupported URL scheme: ${parsed.protocol}`);
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateHost(host)) {
    throw new Error(`Blocked private or local host: ${host}`);
  }

  const hasPunycode = host.split(".").some((label) => label.startsWith("xn--"));
  parsed.hostname = host;

  return {
    normalizedUrl: parsed.toString(),
    originalHost: host,
    isHttps: parsed.protocol === "https:",
    hasPunycode,
  };
}

export function getRegistrableDomain(hostname: string): string {
  const clean = stripIpv6Brackets(hostname.trim().toLowerCase())
    .replace(/\.$/, "")
    .replace(/^www\./, "");

  if (isIpLiteral(clean)) {
    return clean;
  }

  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) {
    return clean;
  }

  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }

  return lastTwo;
}

export function isKnownShortener(hostname: string): boolean {
  const domain = getRegistrableDomain(hostname);
  return KNOWN_SHORTENERS.has(domain);
}

export function detectBrandImpersonation(
  hostname: string,
  pageText?: string,
): string | undefined {
  const cleanHost = hostname.trim().toLowerCase();
  const registrable = getRegistrableDomain(cleanHost);

  for (const rule of BRAND_RULES) {
    const isOfficial = rule.officialDomains.some(
      (official) => registrable === official || cleanHost.endsWith(`.${official}`),
    );
    if (isOfficial) continue;

    if (rule.tokens.some((token) => cleanHost.includes(token))) {
      return rule.brand;
    }
  }

  if (pageText && pageText.length > 0) {
    const lowerText = pageText.toLowerCase();
    for (const rule of BRAND_RULES) {
      const isOfficial = rule.officialDomains.some(
        (official) => registrable === official || cleanHost.endsWith(`.${official}`),
      );
      if (isOfficial) continue;

      const claimsBrand = rule.tokens.some(
        (token) =>
          token.length >= 4 &&
          (lowerText.includes(`${token} account`) ||
            lowerText.includes(`${token} delivery`) ||
            lowerText.includes(`${token} security`) ||
            lowerText.includes(`sign in to ${token}`)),
      );
      if (claimsBrand) {
        return rule.brand;
      }
    }
  }

  return undefined;
}

const EXECUTABLE_EXTENSIONS = [
  ".exe",
  ".msi",
  ".dmg",
  ".pkg",
  ".apk",
  ".scr",
  ".bat",
  ".cmd",
  ".ps1",
  ".sh",
  ".vbs",
  ".iso",
];

const ARCHIVE_EXTENSIONS = [".tar.gz", ".tgz", ".zip", ".rar", ".7z"];

export function detectSuspiciousDestinationFile(
  url?: string,
): { kind: "executable" | "archive"; ext: string } | undefined {
  if (!url) return undefined;
  let pathname: string;
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    return undefined;
  }

  for (const ext of EXECUTABLE_EXTENSIONS) {
    if (pathname.endsWith(ext)) {
      return { kind: "executable", ext };
    }
  }
  for (const ext of ARCHIVE_EXTENSIONS) {
    if (pathname.endsWith(ext)) {
      return { kind: "archive", ext };
    }
  }
  return undefined;
}

export function detectPageTraps(content: string, finalHost: string): DetectedTraps {
  const hasPasswordInput =
    /<input[^>]+type=["']?password["']?/i.test(content) ||
    /enter\s+your\s+password/i.test(content);

  const hasCardInput =
    /card\s*number|credit\s*card|cvv|cvc|expir(ation|y)\s*date|billing\s+zip/i.test(
      content,
    ) || /autocomplete=["']?cc-/i.test(content);

  const hasUrgencyLanguage = URGENCY_PATTERNS.some((pattern) =>
    pattern.test(content),
  );

  let externalFormAction = false;
  const finalRegistrable = getRegistrableDomain(finalHost);
  const formActionMatches = content.matchAll(
    /<form[^>]+action=["'](https?:\/\/[^"']+)["']/gi,
  );
  for (const match of formActionMatches) {
    try {
      const actionHost = new URL(match[1]).hostname.toLowerCase();
      if (getRegistrableDomain(actionHost) !== finalRegistrable) {
        externalFormAction = true;
        break;
      }
    } catch {
      // Ignore malformed action URLs
    }
  }

  return {
    hasPasswordInput,
    hasCardInput,
    hasUrgencyLanguage,
    externalFormAction,
  };
}

export function scoreForensics(input: ForensicsInput): ForensicsResult {
  const signals: ForensicSignal[] = [];
  let riskScore = 0;

  const originalRegistrable = getRegistrableDomain(input.originalHost);
  const finalRegistrable = getRegistrableDomain(input.finalHost);
  const hopCount = Math.max(0, input.redirectChain.length - 1);
  const shortener = isKnownShortener(input.originalHost);

  const brandImpersonated = detectBrandImpersonation(
    input.finalHost,
    input.pageText,
  );

  if (brandImpersonated) {
    riskScore += 55;
    signals.push({
      severity: "high",
      label: `Possible ${brandImpersonated} lookalike`,
      detail: `Host ${input.finalHost} references ${brandImpersonated} without matching its official domain.`,
    });
  }

  if (originalRegistrable !== finalRegistrable) {
    riskScore += shortener ? 20 : 25;
    signals.push({
      severity: "medium",
      label: shortener ? "Shortened link unmasked" : "Cross-domain redirect",
      detail: `Link starts at ${input.originalHost} but resolves to ${input.finalHost}.`,
    });
  }

  if (hopCount >= 2) {
    riskScore += 15;
    signals.push({
      severity: "medium",
      label: `${hopCount} redirect hops`,
      detail: `Multiple redirects (${hopCount} hops) obscure the final destination.`,
    });
  }

  if (!input.isHttps) {
    riskScore += 25;
    signals.push({
      severity: "medium",
      label: "Unencrypted HTTP",
      detail: "Connection is not encrypted with HTTPS.",
    });
  }

  if (input.hasPunycode) {
    riskScore += 30;
    signals.push({
      severity: "high",
      label: "Punycode / IDN domain",
      detail: `Host ${input.finalHost} uses xn-- encoding often abused for lookalike characters.`,
    });
  }

  if (isIpLiteral(input.finalHost)) {
    riskScore += 35;
    signals.push({
      severity: "high",
      label: "Raw IP address host",
      detail: `Destination ${input.finalHost} uses a direct IP address instead of a domain name.`,
    });
  }

  const tld = finalRegistrable.split(".").pop() ?? "";
  if (HIGH_RISK_TLDS.has(tld)) {
    riskScore += 20;
    signals.push({
      severity: "medium",
      label: `High-risk .${tld} TLD`,
      detail: `The .${tld} top-level domain is frequently used in disposable phishing campaigns.`,
    });
  }

  const resolvedFinalUrl =
    input.finalUrl ?? input.redirectChain[input.redirectChain.length - 1];
  const fileRisk = detectSuspiciousDestinationFile(resolvedFinalUrl);
  if (fileRisk?.kind === "executable") {
    riskScore += 40;
    signals.push({
      severity: "high",
      label: `Direct executable download (${fileRisk.ext})`,
      detail: `Destination URL points directly to a downloadable ${fileRisk.ext} file.`,
    });
  } else if (fileRisk?.kind === "archive") {
    riskScore += 25;
    signals.push({
      severity: "medium",
      label: `Direct archive download (${fileRisk.ext})`,
      detail: `Destination URL points directly to a downloadable ${fileRisk.ext} archive.`,
    });
  }

  if (typeof input.domainAgeDays === "number") {
    if (input.domainAgeDays < 30) {
      riskScore += 40;
      signals.push({
        severity: "high",
        label: `Newly registered (${input.domainAgeDays}d old)`,
        detail: "Domain was registered less than 30 days ago.",
      });
    } else if (input.domainAgeDays < 90) {
      riskScore += 20;
      signals.push({
        severity: "medium",
        label: `Young domain (${input.domainAgeDays}d old)`,
        detail: "Domain was registered less than 90 days ago.",
      });
    } else if (input.domainAgeDays >= 365) {
      const years = Math.floor(input.domainAgeDays / 365);
      signals.push({
        severity: "info",
        label: `Established domain (${years}+ yr${years === 1 ? "" : "s"})`,
        detail: `Domain has been registered for ${input.domainAgeDays} days.`,
      });
    }
  }

  if (input.detectedTraps) {
    const traps = input.detectedTraps;
    if (traps.hasCardInput) {
      riskScore += 30;
      signals.push({
        severity: "high",
        label: "Payment / card fields detected",
        detail: "Page asks for credit card or billing details.",
      });
    }
    if (traps.hasPasswordInput && (brandImpersonated || originalRegistrable !== finalRegistrable)) {
      riskScore += 30;
      signals.push({
        severity: "high",
        label: "Credential login form",
        detail: "Page contains a password prompt on a redirected or unverified host.",
      });
    }
    if (traps.hasUrgencyLanguage) {
      riskScore += 20;
      signals.push({
        severity: "medium",
        label: "Urgency pressure wording",
        detail: "Page copy uses high-pressure account or fee warning phrasing.",
      });
    }
    if (traps.externalFormAction) {
      riskScore += 30;
      signals.push({
        severity: "high",
        label: "External form target",
        detail: "A form on this page submits data to a different domain.",
      });
    }
  }

  if (signals.every((s) => s.severity === "info")) {
    signals.push({
      severity: "info",
      label: "Direct HTTPS destination",
      detail: `Resolves cleanly to ${input.finalHost} with no hidden host switch.`,
    });
  }

  const clampedScore = Math.min(100, Math.max(0, riskScore));
  const verdict: RiskVerdict = clampedScore >= 25 ? "suspicious" : "safe";

  const nonInfoSignalCount = signals.filter((s) => s.severity !== "info").length;

  const fallbackSummary =
    verdict === "suspicious"
      ? brandImpersonated
        ? `Caution: this link resolves to ${input.finalHost}, which looks like a ${brandImpersonated} lookalike rather than the official site.`
        : `Caution: this link resolves to ${input.finalHost} and triggered ${nonInfoSignalCount} risk signal${nonInfoSignalCount === 1 ? "" : "s"}.`
      : hopCount > 0 || nonInfoSignalCount > 0
        ? `Looks safe: resolves to ${input.finalHost} over HTTPS after ${hopCount} redirect hop${hopCount === 1 ? "" : "s"}, with low overall risk.`
        : `Looks safe: resolves directly to ${input.finalHost} over HTTPS with no risk signals detected.`;

  const fallbackNextSteps =
    verdict === "suspicious"
      ? [
          "Do not enter passwords, payment cards, or personal information.",
          "Inspect the page inside the remote Anchor Browser sandbox before trusting it.",
          brandImpersonated
            ? `If you need ${brandImpersonated}, type its official website directly into your browser.`
            : "Verify the sender through an independent channel before clicking.",
        ]
      : [
          `Confirm ${input.finalHost} is the destination you expected.`,
          "You can still preview the page in the remote sandbox if you want extra peace of mind.",
        ];

  return {
    verdict,
    riskScore: clampedScore,
    brandImpersonated,
    signals,
    fallbackSummary,
    fallbackNextSteps,
  };
}
