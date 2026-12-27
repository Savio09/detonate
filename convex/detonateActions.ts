"use node";

import dns from "node:dns/promises";
import OpenAI from "openai";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  getRegistrableDomain,
  isPrivateHost,
  normalizeAndValidateUrl,
  scoreForensics,
  type ForensicSignal,
  type RiskVerdict,
} from "./lib/forensics";

const MAX_REDIRECT_HOPS = 6;
const USER_AGENT = "Detonate-Link-Inspector/1.0 (+https://buildbreak.sh)";

function extractMetaRefreshUrl(html: string, baseUrl: string): string | null {
  const match = html.match(
    /<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["'][^"']*url\s*=\s*([^"'\s;>]+)/i,
  );
  if (!match?.[1]) return null;
  try {
    return new URL(match[1].trim(), baseUrl).toString();
  } catch {
    return null;
  }
}

function extractHtmlTitle(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([^<]{1,160})<\/title>/i);
  if (!match?.[1]) return undefined;
  return match[1].replace(/\s+/g, " ").trim() || undefined;
}

async function readHeadChunk(res: Response, maxBytes = 8192): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

async function resolvePublicIps(hostname: string): Promise<{
  ips: string[];
  blockedPrivateIp: boolean;
}> {
  try {
    const ips = await Promise.race([
      dns.resolve4(hostname),
      new Promise<string[]>((_, reject) =>
        setTimeout(() => reject(new Error("DNS timeout")), 3000),
      ),
    ]);
    const blockedPrivateIp = ips.some((ip) => isPrivateHost(ip));
    return {
      ips: blockedPrivateIp ? [] : ips.slice(0, 4),
      blockedPrivateIp,
    };
  } catch {
    return { ips: [], blockedPrivateIp: false };
  }
}

async function fetchRdapInfo(domain: string): Promise<{
  domainAgeDays?: number;
  registrar?: string;
}> {
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: { Accept: "application/rdap+json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return {};

    const data = (await res.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{
        roles?: string[];
        vcardArray?: [string, Array<[string, Record<string, unknown>, string, string]>];
      }>;
    };

    let domainAgeDays: number | undefined;
    const regEvent = data.events?.find(
      (ev) => ev.eventAction === "registration" && typeof ev.eventDate === "string",
    );
    if (regEvent?.eventDate) {
      const regMs = Date.parse(regEvent.eventDate);
      if (!Number.isNaN(regMs)) {
        domainAgeDays = Math.max(
          0,
          Math.floor((Date.now() - regMs) / (1000 * 60 * 60 * 24)),
        );
      }
    }

    let registrar: string | undefined;
    const registrarEntity = data.entities?.find((ent) =>
      ent.roles?.includes("registrar"),
    );
    const vcardItems = registrarEntity?.vcardArray?.[1];
    if (Array.isArray(vcardItems)) {
      const fnItem = vcardItems.find((item) => item[0] === "fn");
      if (fnItem && typeof fnItem[3] === "string") {
        registrar = fnItem[3].trim();
      }
    }

    return { domainAgeDays, registrar };
  } catch {
    return {};
  }
}

async function polishSummaryWithOpenAI(args: {
  originalHost: string;
  finalHost: string;
  hopCount: number;
  verdict: RiskVerdict;
  riskScore: number;
  domainAgeDays?: number;
  signals: ForensicSignal[];
  fallbackSummary: string;
  fallbackNextSteps: string[];
}): Promise<{ summary: string; nextSteps: string[] }> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      summary: args.fallbackSummary,
      nextSteps: args.fallbackNextSteps,
    };
  }

  try {
    const openai = new OpenAI({ apiKey });
    const completion = await openai.chat.completions.create(
      {
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You explain link-inspection results in calm, plain English for everyday users. Return JSON with keys `summary` (1-2 concise sentences) and `nextSteps` (array of 2 short actionable strings). Base every claim strictly on the supplied facts. Never change the verdict.",
          },
          {
            role: "user",
            content: JSON.stringify({
              originalHost: args.originalHost,
              finalHost: args.finalHost,
              hopCount: args.hopCount,
              verdict: args.verdict,
              riskScore: args.riskScore,
              domainAgeDays: args.domainAgeDays ?? null,
              signals: args.signals,
            }),
          },
        ],
      },
      { timeout: 7000 },
    );

    const raw = completion.choices[0]?.message?.content;
    if (!raw) {
      return { summary: args.fallbackSummary, nextSteps: args.fallbackNextSteps };
    }
    const parsed = JSON.parse(raw) as {
      summary?: unknown;
      nextSteps?: unknown;
    };
    const summary =
      typeof parsed.summary === "string" && parsed.summary.trim().length > 0
        ? parsed.summary.trim()
        : args.fallbackSummary;
    const nextSteps =
      Array.isArray(parsed.nextSteps) &&
      parsed.nextSteps.every((s) => typeof s === "string" && s.trim().length > 0)
        ? (parsed.nextSteps as string[]).slice(0, 3)
        : args.fallbackNextSteps;

    return { summary, nextSteps };
  } catch {
    return {
      summary: args.fallbackSummary,
      nextSteps: args.fallbackNextSteps,
    };
  }
}

export const resolveLink = internalAction({
  args: { scanId: v.id("linkScans") },
  handler: async (ctx, args) => {
    const scan = await ctx.runQuery(internal.scans.getInternalScan, {
      scanId: args.scanId,
    });
    if (!scan) return;

    const redirectChain: string[] = [scan.normalizedUrl];
    let currentUrl = scan.normalizedUrl;
    let finalHost = scan.originalHost;
    let isHttps = scan.isHttps;
    let hasPunycode = scan.hasPunycode;
    let httpStatus: number | undefined;
    let metaRefreshDetected = false;
    let hitMaxHops = false;
    let pageTitle: string | undefined;
    let resolveError: string | undefined;

    for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
      let currentParsed: ReturnType<typeof normalizeAndValidateUrl>;
      try {
        currentParsed = normalizeAndValidateUrl(currentUrl);
      } catch (err) {
        resolveError = err instanceof Error ? err.message : "Blocked redirect target";
        break;
      }

      finalHost = currentParsed.originalHost;
      isHttps = currentParsed.isHttps;
      hasPunycode = currentParsed.hasPunycode;

      const dnsCheck = await resolvePublicIps(finalHost);
      if (dnsCheck.blockedPrivateIp) {
        resolveError = `Blocked DNS resolution to private IP for ${finalHost}`;
        break;
      }

      let response: Response;
      try {
        response = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          },
          signal: AbortSignal.timeout(5000),
        });
      } catch (err) {
        resolveError =
          err instanceof Error ? `Network error: ${err.message}` : "Host unreachable";
        break;
      }

      httpStatus = response.status;

      if (
        response.status === 301 ||
        response.status === 302 ||
        response.status === 303 ||
        response.status === 307 ||
        response.status === 308
      ) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => {});
        if (!location) break;

        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
          const validated = normalizeAndValidateUrl(nextUrl);
          nextUrl = validated.normalizedUrl;
          finalHost = validated.originalHost;
          isHttps = validated.isHttps;
          hasPunycode = validated.hasPunycode;
        } catch (err) {
          resolveError =
            err instanceof Error ? err.message : "Blocked redirect destination";
          break;
        }

        if (redirectChain.includes(nextUrl)) {
          resolveError = "Redirect loop detected";
          break;
        }
        redirectChain.push(nextUrl);
        currentUrl = nextUrl;
        if (hop === MAX_REDIRECT_HOPS - 1) {
          hitMaxHops = true;
        }
        continue;
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.toLowerCase().includes("text/html")) {
        const headHtml = await readHeadChunk(response);
        if (!pageTitle) {
          pageTitle = extractHtmlTitle(headHtml);
        }
        const metaUrl = extractMetaRefreshUrl(headHtml, currentUrl);
        if (metaUrl && !redirectChain.includes(metaUrl)) {
          try {
            const validated = normalizeAndValidateUrl(metaUrl);
            metaRefreshDetected = true;
            redirectChain.push(validated.normalizedUrl);
            currentUrl = validated.normalizedUrl;
            finalHost = validated.originalHost;
            isHttps = validated.isHttps;
            hasPunycode = validated.hasPunycode;
            if (hop === MAX_REDIRECT_HOPS - 1) {
              hitMaxHops = true;
            }
            continue;
          } catch (err) {
            resolveError =
              err instanceof Error ? err.message : "Blocked meta-refresh destination";
            break;
          }
        }
      } else {
        await response.body?.cancel().catch(() => {});
      }

      break;
    }

    const finalDns = await resolvePublicIps(finalHost);
    const registrableDomain = getRegistrableDomain(finalHost);
    const rdap = await fetchRdapInfo(registrableDomain);

    const scored = scoreForensics({
      originalHost: scan.originalHost,
      finalHost,
      redirectChain,
      isHttps,
      hasPunycode,
      domainAgeDays: rdap.domainAgeDays,
      pageText: pageTitle,
    });

    const signals = [...scored.signals];
    if (hitMaxHops && !resolveError) {
      resolveError = `Redirect chain exceeded ${MAX_REDIRECT_HOPS} hops (truncated)`;
      signals.push({
        severity: "high",
        label: "Redirect limit reached",
        detail: `Stopped after ${MAX_REDIRECT_HOPS} redirects while the destination was still redirecting.`,
      });
    }
    if (metaRefreshDetected) {
      signals.push({
        severity: "medium",
        label: "HTML meta-refresh redirect",
        detail: "Page bounced to another destination using a hidden HTML meta-refresh tag.",
      });
    }
    if (resolveError) {
      signals.push({
        severity: "medium",
        label: "Incomplete host resolution",
        detail: resolveError,
      });
    }

    const finalScore = Math.min(
      100,
      scored.riskScore + (metaRefreshDetected ? 15 : 0) + (hitMaxHops ? 25 : 0),
    );
    const finalVerdict: RiskVerdict = finalScore >= 25 ? "suspicious" : "safe";

    const { summary, nextSteps } = await polishSummaryWithOpenAI({
      originalHost: scan.originalHost,
      finalHost,
      hopCount: Math.max(0, redirectChain.length - 1),
      verdict: finalVerdict,
      riskScore: finalScore,
      domainAgeDays: rdap.domainAgeDays,
      signals,
      fallbackSummary: scored.fallbackSummary,
      fallbackNextSteps: scored.fallbackNextSteps,
    });

    await ctx.runMutation(internal.scans.patchResolution, {
      scanId: args.scanId,
      resolveStatus: resolveError && redirectChain.length === 1 && !httpStatus ? "failed" : "ready",
      finalUrl: currentUrl,
      finalHost,
      redirectChain,
      hopCount: Math.max(0, redirectChain.length - 1),
      httpStatus,
      metaRefreshDetected,
      resolvedIps: finalDns.ips.length > 0 ? finalDns.ips : undefined,
      isHttps,
      hasPunycode,
      domainAgeDays: rdap.domainAgeDays,
      registrar: rdap.registrar,
      brandImpersonated: scored.brandImpersonated,
      pageTitle,
      verdict: finalVerdict,
      riskScore: finalScore,
      signals,
      summary,
      nextSteps,
      resolveError,
    });
  },
});
