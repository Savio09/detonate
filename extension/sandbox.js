(() => {
  const hash = window.location.hash.replace(/^#/, "");
  const params = new URLSearchParams(hash);
  const rawUrl = params.get("url") || "";

  function isAllowedAnchorUrl(candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:") return false;
      const host = parsed.hostname.toLowerCase();
      return host === "live.anchorbrowser.io" || host.endsWith(".anchorbrowser.io");
    } catch {
      return false;
    }
  }

  if (!isAllowedAnchorUrl(rawUrl)) {
    const msg = document.createElement("div");
    msg.className = "msg";
    msg.textContent = "Invalid or unsupported remote sandbox URL.";
    document.body.appendChild(msg);
    return;
  }

  const iframe = document.createElement("iframe");
  iframe.src = rawUrl;
  iframe.title = "Anchor Browser isolated remote sandbox";
  iframe.allow = "clipboard-read; clipboard-write";
  document.body.appendChild(iframe);
})();
