import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function hashClientIp(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `ip_${(hash >>> 0).toString(16)}`;
}

function deriveClientKey(request: Request): string {
  const forwarded =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for") ||
    request.headers.get("x-real-ip") ||
    "";
  const firstIp = forwarded.split(",")[0]?.trim();
  return firstIp ? hashClientIp(firstIp) : "ext_anonymous";
}

function isRateLimitError(message: string): boolean {
  return /rate limit:/i.test(message);
}

const preflight = httpAction(async () => {
  return new Response(null, { status: 204, headers: corsHeaders });
});

const http = httpRouter();

for (const path of [
  "/api/resolve",
  "/api/scan",
  "/api/sandbox/start",
  "/api/sandbox/close",
]) {
  http.route({ path, method: "OPTIONS", handler: preflight });
}

http.route({
  path: "/api/resolve",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    let payload: { url?: unknown; forceRefresh?: unknown };
    try {
      payload = (await request.json()) as { url?: unknown; forceRefresh?: unknown };
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    if (typeof payload.url !== "string" || !payload.url.trim()) {
      return jsonResponse({ error: "Missing required `url` string." }, 400);
    }

    try {
      const result = await ctx.runMutation(api.scans.requestResolve, {
        url: payload.url,
        source: "extension",
        forceRefresh: payload.forceRefresh === true,
        clientKey: deriveClientKey(request),
      });
      return jsonResponse(result, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to resolve URL.";
      return jsonResponse({ error: message }, isRateLimitError(message) ? 429 : 400);
    }
  }),
});

http.route({
  path: "/api/scan",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return jsonResponse({ error: "Missing `id` query parameter." }, 400);
    }

    try {
      const scan = await ctx.runQuery(api.scans.getById, {
        scanId: id as Id<"linkScans">,
      });
      if (!scan) {
        return jsonResponse({ error: "Scan not found." }, 404);
      }
      return jsonResponse(scan, 200);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Invalid scan id." },
        400,
      );
    }
  }),
});

http.route({
  path: "/api/sandbox/start",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    let payload: { scanId?: unknown };
    try {
      payload = (await request.json()) as { scanId?: unknown };
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    if (typeof payload.scanId !== "string" || !payload.scanId.trim()) {
      return jsonResponse({ error: "Missing required `scanId` string." }, 400);
    }

    try {
      const result = await ctx.runMutation(api.scans.requestSandbox, {
        scanId: payload.scanId as Id<"linkScans">,
        clientKey: deriveClientKey(request),
      });
      return jsonResponse(result, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to start sandbox.";
      return jsonResponse({ error: message }, isRateLimitError(message) ? 429 : 400);
    }
  }),
});

http.route({
  path: "/api/sandbox/close",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    let payload: { scanId?: unknown };
    try {
      payload = (await request.json()) as { scanId?: unknown };
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    if (typeof payload.scanId !== "string" || !payload.scanId.trim()) {
      return jsonResponse({ error: "Missing required `scanId` string." }, 400);
    }

    try {
      const result = await ctx.runMutation(api.scans.requestCloseSandbox, {
        scanId: payload.scanId as Id<"linkScans">,
      });
      return jsonResponse(result, 200);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Failed to close sandbox." },
        400,
      );
    }
  }),
});

export default http;
