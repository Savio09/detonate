const siteUrlInput = document.getElementById("site-url");
const enabledCheckbox = document.getElementById("enabled");
const modifierCheckbox = document.getElementById("modifier-only");
const saveBtn = document.getElementById("save-btn");
const statusEl = document.getElementById("status");

chrome.storage.sync.get(
  { convexSiteUrl: "", enabled: true, modifierOnly: false },
  (stored) => {
    siteUrlInput.value = stored.convexSiteUrl || "";
    enabledCheckbox.checked = stored.enabled !== false;
    modifierCheckbox.checked = Boolean(stored.modifierOnly);
  },
);

saveBtn.addEventListener("click", () => {
  const cleaned = siteUrlInput.value.trim().replace(/\/+$/, "");
  chrome.storage.sync.set(
    {
      convexSiteUrl: cleaned,
      enabled: enabledCheckbox.checked,
      modifierOnly: modifierCheckbox.checked,
    },
    () => {
      statusEl.textContent = "Saved. Hover any link to test.";
      setTimeout(() => {
        statusEl.textContent = "";
      }, 2500);
    },
  );
});
