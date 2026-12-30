const siteUrlInput = document.getElementById("site-url");
const enabledCheckbox = document.getElementById("enabled");
const modifierCheckbox = document.getElementById("modifier-only");
const saveBtn = document.getElementById("save-btn");
const statusEl = document.getElementById("status");

function normalizeSiteUrl(raw) {
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^http:\/\/(127\.0\.0\.1|localhost):3210$/i.test(trimmed)) {
    return trimmed.replace(":3210", ":3211");
  }
  return trimmed.replace(/\.convex\.cloud$/i, ".convex.site");
}

const DEFAULT_CONVEX_SITE_URL = "https://fiery-leopard-329.convex.site";

chrome.storage.sync.get(
  { convexSiteUrl: DEFAULT_CONVEX_SITE_URL, enabled: true, modifierOnly: false },
  (stored) => {
    siteUrlInput.value = stored.convexSiteUrl || DEFAULT_CONVEX_SITE_URL;
    enabledCheckbox.checked = stored.enabled !== false;
    modifierCheckbox.checked = Boolean(stored.modifierOnly);
  },
);

saveBtn.addEventListener("click", () => {
  const cleaned = normalizeSiteUrl(siteUrlInput.value) || DEFAULT_CONVEX_SITE_URL;
  siteUrlInput.value = cleaned;
  chrome.storage.sync.set(
    {
      convexSiteUrl: cleaned,
      enabled: enabledCheckbox.checked,
      modifierOnly: modifierCheckbox.checked,
    },
    () => {
      statusEl.textContent =
        cleaned === DEFAULT_CONVEX_SITE_URL
          ? "Using default Detonate server. Refresh open tabs to test."
          : `Saved (${cleaned}). Refresh open tabs to test.`;
      setTimeout(() => {
        statusEl.textContent = "";
      }, 3000);
    },
  );
});
