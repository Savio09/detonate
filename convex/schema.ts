import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const signalValidator = v.object({
  severity: v.union(
    v.literal("high"),
    v.literal("medium"),
    v.literal("low"),
    v.literal("info"),
  ),
  label: v.string(),
  detail: v.string(),
});

export const detectedTrapsValidator = v.object({
  hasPasswordInput: v.boolean(),
  hasCardInput: v.boolean(),
  hasUrgencyLanguage: v.boolean(),
  externalFormAction: v.boolean(),
});

export default defineSchema({
  // Kept temporarily until Slice 4 replaces the starter UI.
  messages: defineTable({
    author: v.string(),
    body: v.string(),
  }),

  linkScans: defineTable({
    normalizedUrl: v.string(),
    submittedUrl: v.string(),
    source: v.union(
      v.literal("playground"),
      v.literal("custom"),
      v.literal("extension"),
    ),
    resolveStatus: v.union(
      v.literal("resolving"),
      v.literal("ready"),
      v.literal("failed"),
    ),
    originalHost: v.string(),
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
    verdict: v.union(
      v.literal("pending"),
      v.literal("safe"),
      v.literal("suspicious"),
    ),
    riskScore: v.number(),
    signals: v.array(signalValidator),
    summary: v.optional(v.string()),
    nextSteps: v.optional(v.array(v.string())),
    sandboxStatus: v.union(
      v.literal("idle"),
      v.literal("starting"),
      v.literal("live"),
      v.literal("captured"),
      v.literal("closed"),
      v.literal("failed"),
    ),
    anchorSessionId: v.optional(v.string()),
    liveViewUrl: v.optional(v.string()),
    screenshotStorageId: v.optional(v.id("_storage")),
    pageTitle: v.optional(v.string()),
    detectedTraps: v.optional(detectedTrapsValidator),
    sandboxError: v.optional(v.string()),
    resolveError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_normalized_url", ["normalizedUrl"])
    .index("by_updated_at", ["updatedAt"])
    .index("by_sandbox_status", ["sandboxStatus"]),

  rateLimits: defineTable({
    key: v.string(),
    count: v.number(),
    windowStart: v.number(),
  }).index("by_key", ["key"]),
});
