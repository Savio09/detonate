const DEFAULT_CONVEX_SITE_URL = "https://fiery-leopard-329.convex.site";

const DEFAULT_SETTINGS = {
  convexSiteUrl: DEFAULT_CONVEX_SITE_URL,
  enabled: true,
  modifierOnly: false,
};

function normalizeSiteUrl(raw) {
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^http:\/\/(127\.0\.0\.1|localhost):3210$/i.test(trimmed)) {
    return trimmed.replace(":3210", ":3211");
  }
  return trimmed.replace(/\.convex\.cloud$/i, ".convex.site");
}

async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return {
    convexSiteUrl: normalizeSiteUrl(stored.convexSiteUrl) || DEFAULT_CONVEX_SITE_URL,
    enabled: stored.enabled !== false,
    modifierOnly: Boolean(stored.modifierOnly),
  };
}

async function callConvex(path, options = {}) {
  const { convexSiteUrl } = await getSettings();
  if (!convexSiteUrl) {
    const err = new Error(
      "Set your Convex Site URL (e.g. http://127.0.0.1:3211 or https://<deployment>.convex.site) in the Detonate extension popup.",
    );
    err.needsSetup = true;
    throw err;
  }
  const res = await fetch(`${convexSiteUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Detonate API returned HTTP ${res.status}`);
  }
  return data;
}

async function fetchImageAsDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const mime = blob.type || "image/png";
  return `data:${mime};base64,${btoa(binary)}`;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "DETONATE_RESOLVE":
        return await callConvex("/api/resolve", {
          method: "POST",
          body: JSON.stringify({
            url: message.url,
            forceRefresh: Boolean(message.forceRefresh),
          }),
        });
      case "DETONATE_SCAN":
        return await callConvex(`/api/scan?id=${encodeURIComponent(message.scanId)}`, {
          method: "GET",
        });
      case "DETONATE_SANDBOX_START":
        return await callConvex("/api/sandbox/start", {
          method: "POST",
          body: JSON.stringify({ scanId: message.scanId }),
        });
      case "DETONATE_SANDBOX_CLOSE":
        return await callConvex("/api/sandbox/close", {
          method: "POST",
          body: JSON.stringify({ scanId: message.scanId }),
        });
      case "DETONATE_FETCH_IMAGE":
        return { dataUrl: await fetchImageAsDataUrl(message.url) };
      default:
        throw new Error("Unknown Detonate message type.");
    }
  })()
    .then((data) => sendResponse({ ok: true, data }))
    .catch((err) =>
      sendResponse({
        ok: false,
        needsSetup: Boolean(err?.needsSetup),
        error: err instanceof Error ? err.message : "Detonate request failed.",
      }),
    );

  return true;
});
