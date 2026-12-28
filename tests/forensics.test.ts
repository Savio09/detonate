import test from "node:test";
import assert from "node:assert/strict";
import {
  detectPageTraps,
  detectSuspiciousDestinationFile,
  getRegistrableDomain,
  isPrivateHost,
  normalizeAndValidateUrl,
  scoreForensics,
} from "../convex/lib/forensics.ts";

test("rejects dangerous non-HTTP(S) schemes", () => {
  for (const badUrl of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "ftp://example.com/file.zip",
  ]) {
    assert.throws(() => normalizeAndValidateUrl(badUrl));
  }
});

test("blocks SSRF private, loopback, and cloud metadata hosts", () => {
  for (const ssrfUrl of [
    "http://localhost:3000",
    "http://127.0.0.1/admin",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/internal",
    "http://192.168.1.1/",
    "http://172.16.0.4/",
    "http://[::1]:8080/",
    "http://2130706433/",
  ]) {
    assert.throws(() => normalizeAndValidateUrl(ssrfUrl), `Should block ${ssrfUrl}`);
  }
  assert.equal(isPrivateHost("example.com"), false);
  assert.equal(isPrivateHost("internal.local"), true);
});

test("extracts registrable domains including multi-part suffixes", () => {
  assert.equal(getRegistrableDomain("www.stripe.com"), "stripe.com");
  assert.equal(getRegistrableDomain("docs.convex.dev"), "convex.dev");
  assert.equal(getRegistrableDomain("news.bbc.co.uk"), "bbc.co.uk");
});

test("scores established direct HTTPS domain as safe", () => {
  const normalized = normalizeAndValidateUrl("https://stripe.com/payments");
  const result = scoreForensics({
    originalHost: normalized.originalHost,
    finalHost: normalized.originalHost,
    redirectChain: [normalized.normalizedUrl],
    isHttps: normalized.isHttps,
    hasPunycode: normalized.hasPunycode,
    domainAgeDays: 4500,
  });

  assert.equal(result.verdict, "safe");
  assert.equal(result.riskScore, 0);
  assert.equal(result.brandImpersonated, undefined);
});

test("scores brand lookalike phishing URL with young domain and card trap as suspicious", () => {
  const normalized = normalizeAndValidateUrl("https://usps-redelivery-fee.top/pay");
  const result = scoreForensics({
    originalHost: normalized.originalHost,
    finalHost: normalized.originalHost,
    redirectChain: [normalized.normalizedUrl],
    isHttps: true,
    hasPunycode: false,
    domainAgeDays: 3,
    detectedTraps: {
      hasPasswordInput: false,
      hasCardInput: true,
      hasUrgencyLanguage: true,
      externalFormAction: false,
    },
  });

  assert.equal(result.verdict, "suspicious");
  assert.equal(result.brandImpersonated, "USPS");
  assert.ok(result.riskScore >= 80);
});

test("scores shortener redirecting to unrelated domain as suspicious", () => {
  const result = scoreForensics({
    originalHost: "bit.ly",
    finalHost: "claim-reward.xyz",
    redirectChain: [
      "https://bit.ly/3xDemo",
      "https://hop1.click/go",
      "https://claim-reward.xyz/prize",
    ],
    isHttps: true,
    hasPunycode: false,
  });

  assert.equal(result.verdict, "suspicious");
  assert.ok(result.signals.some((s) => s.label === "Shortened link unmasked"));
  assert.ok(result.signals.some((s) => s.label === "2 redirect hops"));
});

test("scores unencrypted HTTP and punycode lookalikes as suspicious", () => {
  const httpNorm = normalizeAndValidateUrl("http://neverssl.com");
  const httpResult = scoreForensics({
    originalHost: httpNorm.originalHost,
    finalHost: httpNorm.originalHost,
    redirectChain: [httpNorm.normalizedUrl],
    isHttps: httpNorm.isHttps,
    hasPunycode: httpNorm.hasPunycode,
  });
  assert.equal(httpResult.verdict, "suspicious");

  const punyNorm = normalizeAndValidateUrl("https://xn--pypal-4ve.com/login");
  assert.equal(punyNorm.hasPunycode, true);
  const punyResult = scoreForensics({
    originalHost: punyNorm.originalHost,
    finalHost: punyNorm.originalHost,
    redirectChain: [punyNorm.normalizedUrl],
    isHttps: punyNorm.isHttps,
    hasPunycode: punyNorm.hasPunycode,
  });
  assert.equal(punyResult.verdict, "suspicious");
});

test("detectPageTraps flags credential/card forms, urgency copy, and external form actions", () => {
  const trapHtml = `
    <form action="https://collector-evil.xyz/steal" method="POST">
      <p>Urgent action required: your account has been suspended. Enter credit card number and CVV.</p>
      <input type="password" name="pw" />
    </form>
  `;
  const traps = detectPageTraps(trapHtml, "usps-check.top");
  assert.deepEqual(traps, {
    hasPasswordInput: true,
    hasCardInput: true,
    hasUrgencyLanguage: true,
    externalFormAction: true,
  });

  const benignHtml = `<main><h1>Welcome to Example</h1><p>Read our documentation.</p></main>`;
  assert.deepEqual(detectPageTraps(benignHtml, "example.com"), {
    hasPasswordInput: false,
    hasCardInput: false,
    hasUrgencyLanguage: false,
    externalFormAction: false,
  });
});

test("safe multi-hop same-host redirect summary never claims direct resolution", () => {
  const result = scoreForensics({
    originalHost: "httpbingo.org",
    finalHost: "httpbingo.org",
    redirectChain: [
      "https://httpbingo.org/redirect/2",
      "https://httpbingo.org/relative-redirect/1",
      "https://httpbingo.org/get",
    ],
    isHttps: true,
    hasPunycode: false,
  });

  assert.equal(result.verdict, "safe");
  assert.equal(result.riskScore, 15);
  assert.doesNotMatch(result.fallbackSummary, /resolves directly/i);
  assert.doesNotMatch(result.fallbackSummary, /no suspicious signals/i);
  assert.match(result.fallbackSummary, /2 redirect hops/i);
});

test("flags direct executable downloads at the destination URL as suspicious", () => {
  const result = scoreForensics({
    originalHost: "downloads.example.com",
    finalHost: "downloads.example.com",
    finalUrl: "https://downloads.example.com/files/Invoice_Update.exe?dl=1",
    redirectChain: ["https://downloads.example.com/files/Invoice_Update.exe?dl=1"],
    isHttps: true,
    hasPunycode: false,
    domainAgeDays: 2000,
  });

  assert.equal(result.verdict, "suspicious");
  assert.ok(result.riskScore >= 40);
  assert.ok(
    result.signals.some(
      (s) => s.severity === "high" && s.label === "Direct executable download (.exe)",
    ),
  );
  assert.deepEqual(
    detectSuspiciousDestinationFile("https://example.com/releases/app.dmg"),
    { kind: "executable", ext: ".dmg" },
  );
});

test("flags direct archive downloads while leaving normal paths unaffected", () => {
  const zipResult = scoreForensics({
    originalHost: "files.example.com",
    finalHost: "files.example.com",
    finalUrl: "https://files.example.com/drop/statement.zip",
    redirectChain: ["https://files.example.com/drop/statement.zip"],
    isHttps: true,
    hasPunycode: false,
    domainAgeDays: 2000,
  });

  assert.equal(zipResult.verdict, "suspicious");
  assert.ok(zipResult.riskScore >= 25);
  assert.ok(
    zipResult.signals.some(
      (s) => s.severity === "medium" && s.label === "Direct archive download (.zip)",
    ),
  );
  assert.equal(detectSuspiciousDestinationFile("https://httpbingo.org/get"), undefined);
});
