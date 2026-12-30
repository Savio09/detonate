import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { detectedTrapsValidator, signalValidator } from "./schema";
import { normalizeAndValidateUrl } from "./lib/forensics";

const CACHE_TTL_MS = 10 * 60 * 1000;
const RESOLVE_LIMIT_MAX = 60;
const RESOLVE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const SANDBOX_LIMIT_MAX = 8;
const SANDBOX_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_CONCURRENT_SANDBOXES = 5;
const ACTIVE_SANDBOX_FRESH_MS = 150_000;

async function enforceRateLimit(
  ctx: MutationCtx,
  key: string,
  maxRequests: number,
  windowMs: number,
  errorMessage: string,
) {
  const now = Date.now();
  const existing = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .first();

  if (!existing) {
    await ctx.db.insert("rateLimits", { key, count: 1, windowStart: now });
    return;
  }

  if (now - existing.windowStart >= windowMs) {
    await ctx.db.patch("rateLimits", existing._id, {
      count: 1,
      windowStart: now,
    });
    return;
  }

  if (existing.count >= maxRequests) {
    throw new Error(errorMessage);
  }

  await ctx.db.patch("rateLimits", existing._id, {
    count: existing.count + 1,
  });
}

async function withScreenshotUrl(
  ctx: { storage: { getUrl: (id: Doc<"linkScans">["screenshotStorageId"] & {}) => Promise<string | null> } },
  doc: Doc<"linkScans">,
) {
  const screenshotUrl = doc.screenshotStorageId
    ? await ctx.storage.getUrl(doc.screenshotStorageId)
    : null;
  return { ...doc, screenshotUrl };
}

export const listRecent = query({
  args: {},
  handler: async (ctx) => {
    const scans = await ctx.db
      .query("linkScans")
      .withIndex("by_updated_at")
      .order("desc")
      .take(30);

    return await Promise.all(
      scans.map((scan) => withScreenshotUrl(ctx, scan)),
    );
  },
});

export const getById = query({
  args: { scanId: v.id("linkScans") },
  handler: async (ctx, args) => {
    const scan = await ctx.db.get("linkScans", args.scanId);
    if (!scan) return null;
    return await withScreenshotUrl(ctx, scan);
  },
});

export const getByUrl = query({
  args: { url: v.string() },
  handler: async (ctx, args) => {
    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeAndValidateUrl(args.url).normalizedUrl;
    } catch {
      return null;
    }

    const scan = await ctx.db
      .query("linkScans")
      .withIndex("by_normalized_url", (q) =>
        q.eq("normalizedUrl", normalizedUrl),
      )
      .order("desc")
      .first();

    if (!scan) return null;
    return await withScreenshotUrl(ctx, scan);
  },
});

export const requestResolve = mutation({
  args: {
    url: v.string(),
    source: v.union(
      v.literal("playground"),
      v.literal("custom"),
      v.literal("extension"),
    ),
    forceRefresh: v.optional(v.boolean()),
    clientKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { normalizedUrl, originalHost, isHttps, hasPunycode } =
      normalizeAndValidateUrl(args.url);

    const existing = await ctx.db
      .query("linkScans")
      .withIndex("by_normalized_url", (q) =>
        q.eq("normalizedUrl", normalizedUrl),
      )
      .order("desc")
      .first();

    const now = Date.now();
    if (
      existing &&
      existing.resolveStatus === "ready" &&
      !args.forceRefresh &&
      now - existing.updatedAt < CACHE_TTL_MS
    ) {
      return { scanId: existing._id, cached: true };
    }

    const rateKey = `resolve:${args.clientKey ?? "web"}`;
    await enforceRateLimit(
      ctx,
      rateKey,
      RESOLVE_LIMIT_MAX,
      RESOLVE_LIMIT_WINDOW_MS,
      "Rate limit: too many link lookups in a short window. Try again in a few minutes.",
    );

    if (existing) {
      await ctx.db.patch("linkScans", existing._id, {
        submittedUrl: args.url.trim(),
        source: args.source,
        resolveStatus: "resolving",
        verdict: "pending",
        resolveError: undefined,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.detonateActions.resolveLink, {
        scanId: existing._id,
      });
      return { scanId: existing._id, cached: false };
    }

    const scanId = await ctx.db.insert("linkScans", {
      normalizedUrl,
      submittedUrl: args.url.trim(),
      source: args.source,
      resolveStatus: "resolving",
      originalHost,
      redirectChain: [normalizedUrl],
      hopCount: 0,
      isHttps,
      hasPunycode,
      verdict: "pending",
      riskScore: 0,
      signals: [],
      sandboxStatus: "idle",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.detonateActions.resolveLink, {
      scanId,
    });

    return { scanId, cached: false };
  },
});

export const getInternalScan = internalQuery({
  args: { scanId: v.id("linkScans") },
  handler: async (ctx, args) => {
    return await ctx.db.get("linkScans", args.scanId);
  },
});

export const patchResolution = internalMutation({
  args: {
    scanId: v.id("linkScans"),
    resolveStatus: v.union(v.literal("ready"), v.literal("failed")),
    finalUrl: v.optional(v.string()),
    finalHost: v.optional(v.string()),
    redirectChain: v.array(v.string()),
    hopCount: v.number(),
    httpStatus: v.optional(v.number()),
    metaRefreshDetected: v.optional(v.boolean()),
    resolvedIps: v.optional(v.array(v.string())),
    isHttps: v.boolean(),
    hasPunycode: v.boolean(),
    domainAgeDays: v.optional(v.number()),
    registrar: v.optional(v.string()),
    brandImpersonated: v.optional(v.string()),
    pageTitle: v.optional(v.string()),
    verdict: v.union(v.literal("safe"), v.literal("suspicious")),
    riskScore: v.number(),
    signals: v.array(signalValidator),
    summary: v.string(),
    nextSteps: v.array(v.string()),
    resolveError: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { scanId, ...fields } = args;
    await ctx.db.patch("linkScans", scanId, {
      ...fields,
      updatedAt: Date.now(),
    });
  },
});

const SANDBOX_MAX_LIFETIME_MS = 120_000;

export const requestSandbox = mutation({
  args: {
    scanId: v.id("linkScans"),
    clientKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const scan = await ctx.db.get("linkScans", args.scanId);
    if (!scan) {
      throw new Error("Scan record not found.");
    }

    if (scan.sandboxStatus === "live" && scan.liveViewUrl) {
      return { scanId: scan._id, alreadyLive: true };
    }

    if (scan.sandboxStatus === "starting") {
      return { scanId: scan._id, alreadyLive: false };
    }

    const now = Date.now();
    const [liveRows, startingRows] = await Promise.all([
      ctx.db
        .query("linkScans")
        .withIndex("by_sandbox_status", (q) => q.eq("sandboxStatus", "live"))
        .take(10),
      ctx.db
        .query("linkScans")
        .withIndex("by_sandbox_status", (q) => q.eq("sandboxStatus", "starting"))
        .take(10),
    ]);
    const activeCount = [...liveRows, ...startingRows].filter(
      (row) => now - row.updatedAt < ACTIVE_SANDBOX_FRESH_MS,
    ).length;
    if (activeCount >= MAX_CONCURRENT_SANDBOXES) {
      throw new Error(
        "Rate limit: remote sandboxes are busy right now. Please try again in a minute.",
      );
    }

    const rateKey = `sandbox:${args.clientKey ?? "web"}`;
    await enforceRateLimit(
      ctx,
      rateKey,
      SANDBOX_LIMIT_MAX,
      SANDBOX_LIMIT_WINDOW_MS,
      "Rate limit: you have reached the remote sandbox limit (8 per 15 min). Try again shortly.",
    );

    await ctx.db.patch("linkScans", args.scanId, {
      sandboxStatus: "starting",
      sandboxError: undefined,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.detonateActions.startSandbox, {
      scanId: args.scanId,
    });

    await ctx.scheduler.runAfter(
      SANDBOX_MAX_LIFETIME_MS,
      internal.detonateActions.closeSandboxIfActive,
      { scanId: args.scanId },
    );

    return { scanId: args.scanId, alreadyLive: false };
  },
});

export const requestCloseSandbox = mutation({
  args: { scanId: v.id("linkScans") },
  handler: async (ctx, args) => {
    const scan = await ctx.db.get("linkScans", args.scanId);
    if (!scan) return { ok: true };

    if (!scan.anchorSessionId) {
      await ctx.db.patch("linkScans", args.scanId, {
        sandboxStatus: scan.screenshotStorageId ? "captured" : "closed",
        liveViewUrl: undefined,
        updatedAt: Date.now(),
      });
      return { ok: true };
    }

    await ctx.scheduler.runAfter(0, internal.detonateActions.closeSandbox, {
      scanId: args.scanId,
    });
    return { ok: true };
  },
});

export const patchSandboxLive = internalMutation({
  args: {
    scanId: v.id("linkScans"),
    anchorSessionId: v.string(),
    liveViewUrl: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch("linkScans", args.scanId, {
      sandboxStatus: "live",
      anchorSessionId: args.anchorSessionId,
      liveViewUrl: args.liveViewUrl,
      sandboxError: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const patchSandboxCapture = internalMutation({
  args: {
    scanId: v.id("linkScans"),
    screenshotStorageId: v.optional(v.id("_storage")),
    detectedTraps: v.optional(detectedTrapsValidator),
    pageTitle: v.optional(v.string()),
    finalUrl: v.optional(v.string()),
    finalHost: v.optional(v.string()),
    redirectChain: v.optional(v.array(v.string())),
    hopCount: v.optional(v.number()),
    brandImpersonated: v.optional(v.string()),
    verdict: v.union(v.literal("safe"), v.literal("suspicious")),
    riskScore: v.number(),
    signals: v.array(signalValidator),
    summary: v.string(),
    nextSteps: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const {
      scanId,
      screenshotStorageId,
      detectedTraps,
      pageTitle,
      finalUrl,
      finalHost,
      redirectChain,
      hopCount,
      ...rest
    } = args;
    const existing = await ctx.db.get("linkScans", scanId);
    if (!existing) return;

    await ctx.db.patch("linkScans", scanId, {
      ...rest,
      screenshotStorageId: screenshotStorageId ?? existing.screenshotStorageId,
      detectedTraps: detectedTraps ?? existing.detectedTraps,
      pageTitle: pageTitle ?? existing.pageTitle,
      finalUrl: finalUrl ?? existing.finalUrl,
      finalHost: finalHost ?? existing.finalHost,
      redirectChain: redirectChain ?? existing.redirectChain,
      hopCount: hopCount ?? existing.hopCount,
      updatedAt: Date.now(),
    });
  },
});

export const patchSandboxError = internalMutation({
  args: {
    scanId: v.id("linkScans"),
    sandboxError: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch("linkScans", args.scanId, {
      sandboxStatus: "failed",
      sandboxError: args.sandboxError,
      liveViewUrl: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const markSandboxClosed = internalMutation({
  args: { scanId: v.id("linkScans") },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get("linkScans", args.scanId);
    if (!existing) return;

    await ctx.db.patch("linkScans", args.scanId, {
      sandboxStatus: existing.screenshotStorageId ? "captured" : "closed",
      liveViewUrl: undefined,
      anchorSessionId: undefined,
      updatedAt: Date.now(),
    });
  },
});
