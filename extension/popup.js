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

chrome.storage.sync.get(
  { convexSiteUrl: "", enabled: true, modifierOnly: false },
  (stored) => {
    siteUrlInput.value = stored.convexSiteUrl || "";
    enabledCheckbox.checked = stored.enabled !== false;
    modifierCheckbox.checked = Boolean(stored.modifierOnly);
  },
);

saveBtn.addEventListener("click", () => {
  const cleaned = normalizeSiteUrl(siteUrlInput.value);
  siteUrlInput.value = cleaned;
  chrome.storage.sync.set(
    {
      convexSiteUrl: cleaned,
      enabled: enabledCheckbox.checked,
      modifierOnly: modifierCheckbox.checked,
    },
    () => {
      statusEl.textContent = cleaned
        ? `Saved (${cleaned}). Refresh open tabs to test.`
        : "Saved. Add your Convex Site URL to enable lookups.";
      setTimeout(() => {
        statusEl.textContent = "";
      }, 3000);
    },
  );
});
