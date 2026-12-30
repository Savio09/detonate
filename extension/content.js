(() => {
  function isNativeDetonateApp() {
    return Boolean(
      document.querySelector('meta[name="detonate-app"]') ||
        document.querySelector('[data-detonate-native="true"]'),
    );
  }
  if (isNativeDetonateApp()) return;
  if (window.__detonateInjected) return;
  window.__detonateInjected = true;

  const DWELL_MS = 260;
  const CLOSE_GRACE_MS = 200;
  const VIEWPORT_PADDING = 12;

  const DEFAULT_CONVEX_SITE_URL = "https://fiery-leopard-329.convex.site";

  let settings = {
    convexSiteUrl: DEFAULT_CONVEX_SITE_URL,
    enabled: true,
    modifierOnly: false,
  };

  chrome.storage.sync.get(settings, (stored) => {
    settings = {
      convexSiteUrl:
        (stored.convexSiteUrl || "").trim().replace(/\/+$/, "") ||
        DEFAULT_CONVEX_SITE_URL,
      enabled: stored.enabled !== false,
      modifierOnly: Boolean(stored.modifierOnly),
    };
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.convexSiteUrl) {
      settings.convexSiteUrl =
        (changes.convexSiteUrl.newValue || "").trim().replace(/\/+$/, "") ||
        DEFAULT_CONVEX_SITE_URL;
    }
    if (changes.enabled) settings.enabled = changes.enabled.newValue !== false;
    if (changes.modifierOnly) {
      settings.modifierOnly = Boolean(changes.modifierOnly.newValue);
    }
  });

  function sendBg(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response?.ok) {
          const err = new Error(response?.error || "Request failed");
          err.needsSetup = Boolean(response?.needsSetup);
          reject(err);
          return;
        }
        resolve(response.data);
      });
    });
  }

  // Isolated Shadow DOM host
  const host = document.createElement("div");
  host.id = "detonate-shadow-root";
  const shadow = host.attachShadow({ mode: "open" });

  const CSS_TEXT = `
    :host {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 2147483647;
      pointer-events: none;
    }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .hidden { display: none !important; }
    .card {
      position: fixed;
      pointer-events: auto;
      background: #ffffff;
      color: #18181b;
      border: 1px solid #e4e4e7;
      border-radius: 10px;
      box-shadow: 0 18px 42px -12px rgba(9, 9, 11, 0.28);
      overflow: hidden;
      font-size: 12px;
      line-height: 1.45;
    }
    .hdr {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 12px; background: #fafafa; border-bottom: 1px solid #f4f4f5;
    }
    .hdr-left { display: flex; align-items: center; gap: 8px; }
    .badge {
      display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px;
      border-radius: 5px; font-weight: 600; font-size: 11px; border: 1px solid #e4e4e7;
      background: #f4f4f5; color: #3f3f46;
    }
    .badge.safe { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
    .badge.suspicious { background: #fffbeb; border-color: #fde68a; color: #92400e; }
    .score { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #71717a; }
    .icon-btn {
      border: 0; background: transparent; color: #71717a; cursor: pointer;
      padding: 2px 6px; border-radius: 4px; font-size: 14px; line-height: 1;
    }
    .icon-btn:hover { background: #e4e4e7; color: #18181b; }
    .body { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
    .host-box {
      padding: 8px 10px; border-radius: 6px; border: 1px solid #e4e4e7; background: #fafafa;
    }
    .host-box.changed { border-color: #fde68a; background: #fffbeb; }
    .eyebrow {
      display: flex; justify-content: space-between; font-size: 10px;
      text-transform: uppercase; letter-spacing: 0.05em; color: #71717a; font-weight: 600;
    }
    .host-line {
      margin-top: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px; word-break: break-all; display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
    }
    .old-host { color: #a1a1aa; text-decoration: line-through; }
    .new-host { color: #09090b; font-weight: 600; }
    .dest-url {
      margin-top: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px; color: #52525b; word-break: break-all;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .page-title {
      margin-top: 3px; font-size: 11px; color: #71717a;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .chips { display: flex; flex-wrap: wrap; gap: 5px; font-size: 11px; color: #52525b; }
    .chip {
      padding: 2px 6px; border: 1px solid #e4e4e7; border-radius: 4px; background: #fff;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px;
    }
    .summary { margin: 0; color: #3f3f46; font-size: 12px; }
    .details { display: flex; flex-direction: column; gap: 8px; }
    .err {
      padding: 8px 10px; border-radius: 6px; border: 1px solid #fde68a;
      background: #fffbeb; color: #92400e; font-size: 11px;
    }
    .sandbox {
      border-radius: 6px; overflow: hidden; border: 1px solid #27272a; background: #09090b;
    }
    .sandbox-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      padding: 6px 10px; background: #18181b; color: #e4e4e7; font-size: 11px;
    }
    .sandbox-actions { display: flex; gap: 5px; align-items: center; }
    .sandbox iframe { width: 100%; height: 260px; border: 0; display: block; background: #09090b; }
    .sandbox img { width: 100%; max-height: 260px; object-fit: cover; object-position: top; display: block; }
    .sandbox-loading { padding: 36px 12px; text-align: center; color: #a1a1aa; font-size: 11px; }
    .ftr {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 12px; background: #fafafa; border-top: 1px solid #f4f4f5;
    }
    .btn {
      border: 0; border-radius: 6px; background: #09090b; color: #fff;
      padding: 6px 10px; font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .btn:hover { background: #27272a; }
    .btn-ghost {
      border: 1px solid #3f3f46; border-radius: 4px; background: #27272a; color: #f4f4f5;
      padding: 2px 7px; font-size: 10px; cursor: pointer; text-decoration: none;
    }
    .link-raw { color: #52525b; font-size: 11px; text-decoration: none; font-weight: 500; }
    .link-raw:hover { color: #09090b; text-decoration: underline; }
  `;

  if (typeof CSSStyleSheet !== "undefined" && "replaceSync" in CSSStyleSheet.prototype) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS_TEXT);
    shadow.adoptedStyleSheets = [sheet];
  } else {
    const style = document.createElement("style");
    style.textContent = CSS_TEXT;
    shadow.appendChild(style);
  }

  // Persistent DOM structure so polling updates NEVER destroy an active sandbox iframe
  const card = document.createElement("div");
  card.className = "card hidden";

  const hdrEl = document.createElement("div");
  hdrEl.className = "hdr";

  const bodyEl = document.createElement("div");
  bodyEl.className = "body";

  const errEl = document.createElement("div");
  errEl.className = "err hidden";

  const hostBoxEl = document.createElement("div");
  hostBoxEl.className = "host-box";

  const sandboxSlotEl = document.createElement("div");
  sandboxSlotEl.className = "hidden";

  const detailsEl = document.createElement("div");
  detailsEl.className = "details";

  bodyEl.append(errEl, hostBoxEl, sandboxSlotEl, detailsEl);

  const ftrEl = document.createElement("div");
  ftrEl.className = "ftr";

  card.append(hdrEl, bodyEl, ftrEl);
  shadow.appendChild(card);

  document.documentElement.appendChild(host);

  let dwellTimer = null;
  let closeTimer = null;
  let pollTimer = null;
  let pendingAnchor = null;
  let activeAnchor = null;
  let activeScanId = null;
  let activeScan = null;
  let activeError = null;
  let activeNeedsSetup = false;
  let sandboxExpanded = false;
  let sandboxViewMode = "live";
  let mountedSandboxKey = null;
  let cachedImageDataUrl = null;
  let activeRect = null;

  function findInspectableAnchor(target) {
    if (!target || typeof target.closest !== "function") return null;
    if (isNativeDetonateApp() || target.closest('[data-detonate-native="true"]')) {
      return null;
    }
    if (host.contains(target)) return null;
    const anchor = target.closest("a[href]");
    if (!anchor) return null;
    const rawHref = (anchor.getAttribute("href") || "").trim();
    if (!rawHref || rawHref.startsWith("#")) return null;
    const resolved = anchor.href || "";
    if (!/^https?:\/\//i.test(resolved)) return null;
    return anchor;
  }

  function clearTimers() {
    if (dwellTimer) clearTimeout(dwellTimer);
    if (closeTimer) clearTimeout(closeTimer);
    dwellTimer = null;
    closeTimer = null;
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  function resetSandboxSlot() {
    sandboxSlotEl.innerHTML = "";
    sandboxSlotEl.classList.add("hidden");
    mountedSandboxKey = null;
  }

  function closeCard() {
    clearTimers();
    stopPolling();
    if (sandboxExpanded && activeScanId) {
      sendBg({ type: "DETONATE_SANDBOX_CLOSE", scanId: activeScanId }).catch(() => {});
    }
    sandboxExpanded = false;
    sandboxViewMode = "live";
    pendingAnchor = null;
    activeAnchor = null;
    activeScanId = null;
    activeScan = null;
    activeError = null;
    activeNeedsSetup = false;
    cachedImageDataUrl = null;
    resetSandboxSlot();
    card.classList.add("hidden");
  }

  function positionCard() {
    if (!activeRect || card.classList.contains("hidden")) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const desiredWidth = sandboxExpanded ? 480 : 340;
    const width = Math.min(desiredWidth, vw - VIEWPORT_PADDING * 2);
    card.style.width = `${width}px`;

    const height = card.offsetHeight || (sandboxExpanded ? 440 : 210);
    let left = activeRect.left;
    if (left + width > vw - VIEWPORT_PADDING) {
      left = vw - width - VIEWPORT_PADDING;
    }
    left = Math.max(VIEWPORT_PADDING, left);

    const spaceBelow = vh - activeRect.bottom - VIEWPORT_PADDING;
    let top =
      spaceBelow >= height + 8
        ? activeRect.bottom + 8
        : activeRect.top - height - 8;
    top = Math.max(VIEWPORT_PADDING, Math.min(top, vh - height - VIEWPORT_PADDING));

    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildSandboxFrameUrl(liveViewUrl) {
    return `${chrome.runtime.getURL("sandbox.html")}#url=${encodeURIComponent(liveViewUrl)}`;
  }

  function syncSandboxSlot(scan) {
    if (!sandboxExpanded || activeError) {
      resetSandboxSlot();
      return;
    }

    sandboxSlotEl.classList.remove("hidden");
    const status = scan?.sandboxStatus || "starting";
    const liveViewUrl = scan?.liveViewUrl || "";
    const isLive = status === "live" && Boolean(liveViewUrl);

    if (isLive && sandboxViewMode === "live") {
      const frameUrl = buildSandboxFrameUrl(liveViewUrl);
      const nextKey = `live:${frameUrl}`;
      if (mountedSandboxKey === nextKey) {
        // Keep the live iframe untouched; only reveal the Snapshot toggle once ready.
        const toggleBtn = sandboxSlotEl.querySelector('[data-action="toggle-sandbox-view"]');
        if (toggleBtn) {
          toggleBtn.classList.toggle("hidden", !cachedImageDataUrl);
        }
        return;
      }

      mountedSandboxKey = nextKey;
      sandboxSlotEl.innerHTML = `
        <div class="sandbox">
          <div class="sandbox-bar">
            <span>Remote Cloud Sandbox · Anchor Browser</span>
            <div class="sandbox-actions">
              <button class="btn-ghost ${cachedImageDataUrl ? "" : "hidden"}" data-action="toggle-sandbox-view">Snapshot</button>
              <a class="btn-ghost" href="${escapeHtml(liveViewUrl)}" target="_blank" rel="noopener noreferrer">Popout</a>
              <button class="btn-ghost" data-action="end-sandbox">End</button>
            </div>
          </div>
          <iframe src="${escapeHtml(frameUrl)}" title="Anchor Browser sandbox" allow="clipboard-read; clipboard-write"></iframe>
        </div>
      `;
      return;
    }

    if (cachedImageDataUrl && (sandboxViewMode === "snapshot" || status === "captured")) {
      const nextKey = `snapshot:${cachedImageDataUrl.slice(0, 64)}:${isLive ? "live" : "static"}`;
      if (mountedSandboxKey === nextKey) return;
      mountedSandboxKey = nextKey;
      sandboxSlotEl.innerHTML = `
        <div class="sandbox">
          <div class="sandbox-bar">
            <span>Remote Cloud Sandbox · Snapshot</span>
            <div class="sandbox-actions">
              ${isLive ? `<button class="btn-ghost" data-action="toggle-sandbox-view">Live</button>` : ""}
              ${liveViewUrl ? `<a class="btn-ghost" href="${escapeHtml(liveViewUrl)}" target="_blank" rel="noopener noreferrer">Popout</a>` : ""}
              <button class="btn-ghost" data-action="end-sandbox">End</button>
            </div>
          </div>
          <img src="${cachedImageDataUrl}" alt="Cloud snapshot" />
        </div>
      `;
      return;
    }

    if (status === "failed") {
      const errMsg = scan?.sandboxError || "Sandbox unavailable";
      const nextKey = `failed:${errMsg}`;
      if (mountedSandboxKey === nextKey) return;
      mountedSandboxKey = nextKey;
      sandboxSlotEl.innerHTML = `
        <div class="sandbox">
          <div class="sandbox-bar">
            <span>Remote Cloud Sandbox · Anchor Browser</span>
            <div class="sandbox-actions">
              <button class="btn-ghost" data-action="end-sandbox">End</button>
            </div>
          </div>
          <div class="sandbox-loading">${escapeHtml(errMsg)}</div>
        </div>
      `;
      return;
    }

    const nextKey = "starting";
    if (mountedSandboxKey === nextKey) return;
    mountedSandboxKey = nextKey;
    sandboxSlotEl.innerHTML = `
      <div class="sandbox">
        <div class="sandbox-bar">
          <span>Remote Cloud Sandbox · Anchor Browser</span>
          <div class="sandbox-actions">
            <button class="btn-ghost" data-action="end-sandbox">End</button>
          </div>
        </div>
        <div class="sandbox-loading">Booting isolated Anchor Browser session...</div>
      </div>
    `;
  }

  function render() {
    if (!activeAnchor) {
      card.classList.add("hidden");
      return;
    }

    const url = activeAnchor.href;
    let rawHost = url;
    try {
      rawHost = new URL(url).hostname;
    } catch {
      // keep raw
    }

    const scan = activeScan;
    const resolving = !activeError && (!scan || scan.resolveStatus === "resolving");
    const origHost = scan?.originalHost || rawHost;
    const finalHost = scan?.finalHost || origHost;
    const finalUrl = scan?.finalUrl || url;
    const changed = Boolean(scan?.finalHost && scan.finalHost !== origHost);
    const urlChanged = Boolean(
      scan?.finalUrl && scan.finalUrl !== (scan.normalizedUrl || url),
    );
    const verdict = scan?.verdict || "pending";

    const badgeClass = activeNeedsSetup
      ? ""
      : activeError || verdict === "suspicious"
        ? "suspicious"
        : verdict === "safe"
          ? "safe"
          : "";
    const badgeLabel = resolving
      ? "Tracing..."
      : activeNeedsSetup
        ? "Setup needed"
        : activeError || verdict === "suspicious"
          ? "Suspicious"
          : "Safe";

    hdrEl.innerHTML = `
      <div class="hdr-left">
        <span class="badge ${badgeClass}">${badgeLabel}</span>
        ${!resolving && scan ? `<span class="score">${scan.riskScore}/100</span>` : ""}
      </div>
      <button class="icon-btn" data-action="close" title="Close (Esc)">×</button>
    `;

    if (activeError) {
      errEl.textContent = activeError;
      errEl.classList.remove("hidden");
      hostBoxEl.classList.add("hidden");
      detailsEl.classList.add("hidden");
      resetSandboxSlot();
    } else {
      errEl.classList.add("hidden");
      hostBoxEl.classList.remove("hidden");
      hostBoxEl.className = `host-box ${changed ? "changed" : ""}`;
      hostBoxEl.innerHTML = `
        <div class="eyebrow">
          <span>${changed ? "Host changed" : urlChanged ? "Destination changed" : "Resolved destination"}</span>
          <span>${scan ? (scan.hopCount === 0 ? "direct" : `${scan.hopCount} hops`) : ""}</span>
        </div>
        <div class="host-line">
          ${changed ? `<span class="old-host">${escapeHtml(origHost)}</span><span>→</span>` : ""}
          <span class="new-host">${escapeHtml(finalHost)}</span>
        </div>
        <div class="dest-url" title="${escapeHtml(finalUrl)}">${escapeHtml(finalUrl)}</div>
        ${scan?.pageTitle ? `<div class="page-title">${escapeHtml(scan.pageTitle)}</div>` : ""}
      `;

      syncSandboxSlot(scan);

      detailsEl.classList.remove("hidden");
      detailsEl.innerHTML = `
        ${
          !resolving && scan
            ? `<div class="chips">
                ${typeof scan.domainAgeDays === "number" ? `<span class="chip">${scan.domainAgeDays >= 365 ? `${Math.floor(scan.domainAgeDays / 365)}+ yrs` : `${scan.domainAgeDays}d old`}</span>` : ""}
                ${scan.httpStatus ? `<span class="chip">HTTP ${scan.httpStatus}</span>` : ""}
                ${scan.resolvedIps?.[0] ? `<span class="chip">${escapeHtml(scan.resolvedIps[0])}</span>` : ""}
              </div>`
            : ""
        }
        ${scan?.summary ? `<p class="summary">${escapeHtml(scan.summary)}</p>` : ""}
      `;
    }

    ftrEl.innerHTML = `
      ${
        !activeError && activeScanId && !sandboxExpanded
          ? `<button class="btn" data-action="start-sandbox">Open Remote Sandbox</button>`
          : `<span class="score">${sandboxExpanded ? "Isolated · Esc to exit" : "Detonate"}</span>`
      }
      <a class="link-raw" href="${escapeHtml(scan?.finalUrl || url)}" target="_blank" rel="noopener noreferrer">Open raw ↗</a>
    `;

    card.classList.remove("hidden");
    positionCard();
  }

  card.addEventListener("click", async (event) => {
    const actionEl = event.target?.closest?.("[data-action]");
    const action = actionEl?.getAttribute?.("data-action");
    if (action === "close") {
      closeCard();
      return;
    }
    if (action === "start-sandbox" && activeScanId) {
      sandboxExpanded = true;
      sandboxViewMode = "live";
      cachedImageDataUrl = null;
      mountedSandboxKey = null;
      if (activeScan) {
        activeScan = {
          ...activeScan,
          sandboxStatus: "starting",
          liveViewUrl: undefined,
          sandboxError: undefined,
        };
      }
      render();
      try {
        await sendBg({ type: "DETONATE_SANDBOX_START", scanId: activeScanId });
        startPolling(activeScanId);
      } catch (err) {
        activeError = err instanceof Error ? err.message : "Could not start sandbox.";
        render();
      }
      return;
    }
    if (action === "toggle-sandbox-view") {
      sandboxViewMode = sandboxViewMode === "live" ? "snapshot" : "live";
      render();
      return;
    }
    if (action === "end-sandbox" && activeScanId) {
      sandboxExpanded = false;
      sandboxViewMode = "live";
      resetSandboxSlot();
      sendBg({ type: "DETONATE_SANDBOX_CLOSE", scanId: activeScanId }).catch(() => {});
      render();
    }
  });

  card.addEventListener("mouseenter", () => {
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = null;
  });

  card.addEventListener("mouseleave", () => {
    if (sandboxExpanded) return;
    closeTimer = setTimeout(closeCard, CLOSE_GRACE_MS);
  });

  function startPolling(scanId) {
    stopPolling();
    let ticks = 0;
    pollTimer = setInterval(async () => {
      ticks += 1;
      if (ticks > 60 || activeScanId !== scanId) {
        stopPolling();
        return;
      }
      try {
        const scan = await sendBg({ type: "DETONATE_SCAN", scanId });
        if (activeScanId !== scanId) return;
        activeScan = scan;
        if (scan.screenshotUrl && !cachedImageDataUrl) {
          sendBg({ type: "DETONATE_FETCH_IMAGE", url: scan.screenshotUrl })
            .then((res) => {
              if (activeScanId !== scanId) return;
              cachedImageDataUrl = res.dataUrl;
              render();
            })
            .catch(() => {});
        }
        render();
        const doneResolving = scan.resolveStatus !== "resolving";
        const doneSandbox =
          !sandboxExpanded ||
          (scan.sandboxStatus !== "starting" &&
            (scan.sandboxStatus !== "live" || Boolean(scan.screenshotUrl)));
        if (doneResolving && doneSandbox) {
          stopPolling();
        }
      } catch {
        stopPolling();
      }
    }, 600);
  }

  async function inspectAnchor(anchor) {
    pendingAnchor = null;
    activeAnchor = anchor;
    activeRect = anchor.getBoundingClientRect();
    activeScanId = null;
    activeScan = null;
    activeError = null;
    activeNeedsSetup = false;
    sandboxExpanded = false;
    sandboxViewMode = "live";
    cachedImageDataUrl = null;
    resetSandboxSlot();
    render();

    try {
      const result = await sendBg({ type: "DETONATE_RESOLVE", url: anchor.href });
      if (activeAnchor !== anchor) return;
      activeScanId = result.scanId;
      const scan = await sendBg({ type: "DETONATE_SCAN", scanId: result.scanId });
      if (activeAnchor !== anchor) return;
      activeScan = scan;
      render();
      if (scan.resolveStatus === "resolving") {
        startPolling(result.scanId);
      }
    } catch (err) {
      if (activeAnchor !== anchor) return;
      activeNeedsSetup = Boolean(err?.needsSetup);
      activeError = err instanceof Error ? err.message : "Detonate lookup failed.";
      render();
    }
  }

  document.addEventListener(
    "mouseover",
    (event) => {
      if (!settings.enabled) return;
      if (settings.modifierOnly && !event.altKey) return;
      const anchor = findInspectableAnchor(event.target);
      if (!anchor) return;
      if (anchor === activeAnchor || anchor === pendingAnchor) {
        if (closeTimer) {
          clearTimeout(closeTimer);
          closeTimer = null;
        }
        return;
      }

      clearTimers();
      pendingAnchor = anchor;
      const delay = settings.modifierOnly ? 0 : DWELL_MS;
      dwellTimer = setTimeout(() => {
        inspectAnchor(anchor);
      }, delay);
    },
    true,
  );

  document.addEventListener(
    "mouseout",
    (event) => {
      const anchor = findInspectableAnchor(event.target);
      if (!anchor) return;
      if (event.relatedTarget && anchor.contains(event.relatedTarget)) {
        return;
      }
      if (pendingAnchor === anchor) {
        pendingAnchor = null;
      }
      if (dwellTimer) {
        clearTimeout(dwellTimer);
        dwellTimer = null;
      }
      if (!sandboxExpanded) {
        closeTimer = setTimeout(closeCard, CLOSE_GRACE_MS);
      }
    },
    true,
  );

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activeAnchor) {
      closeCard();
    }
  });
  window.addEventListener("resize", positionCard);
  window.addEventListener("scroll", positionCard, true);
})();
