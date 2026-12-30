import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const EXT_PATH = path.resolve("extension");
const OUT_DIR = path.resolve(".ui-audit/ext");
fs.mkdirSync(OUT_DIR, { recursive: true });

const CHROMIUM_BIN =
  "/Users/fdeclan/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";

const checks = [];
function record(name, pass, detail) {
  checks.push({ name, pass, detail });
}

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "detonate-ext-audit-"));

const APP_PORT = 4174;
const APP_URL = `http://127.0.0.1:${APP_PORT}/`;
const appServer = spawn(
  "./node_modules/.bin/vite",
  ["preview", "--host", "127.0.0.1", "--port", String(APP_PORT), "--strictPort"],
  { stdio: "pipe" },
);
await new Promise((resolve) => setTimeout(resolve, 1500));

const context = await chromium.launchPersistentContext(userDataDir, {
  executablePath: fs.existsSync(CHROMIUM_BIN) ? CHROMIUM_BIN : undefined,
  headless: true,
  args: [
    `--disable-extensions-except=${EXT_PATH}`,
    `--load-extension=${EXT_PATH}`,
    "--headless=new",
  ],
});

try {
  // Discover loaded extension ID from its MV3 service worker
  let worker = context.serviceWorkers()[0];
  if (!worker) {
    worker = await context.waitForEvent("serviceworker", { timeout: 10000 });
  }
  const extId = new URL(worker.url()).host;
  record("extension-worker-loaded", Boolean(extId), `extensionId=${extId}`);

  // 0. Zero-config install check: hover a link BEFORE ever opening popup settings
  const zeroConfigPage = await context.newPage();
  await zeroConfigPage.setViewportSize({ width: 1280, height: 800 });
  await zeroConfigPage.goto("https://example.com", { waitUntil: "networkidle" });
  await zeroConfigPage.waitForTimeout(300);
  await zeroConfigPage.locator("a[href]").first().hover();
  await zeroConfigPage.waitForTimeout(1800);
  const zeroConfigCard = await zeroConfigPage.evaluate(() => {
    const card = document
      .querySelector("#detonate-shadow-root")
      ?.shadowRoot?.querySelector(".card");
    return card
      ? {
          visible: getComputedStyle(card).display !== "none",
          text: card.textContent?.replace(/\s+/g, " ").trim().slice(0, 180),
        }
      : { visible: false, text: "" };
  });
  record(
    "default-prod-url-zero-config",
    zeroConfigCard.visible &&
      !/Setup needed/i.test(zeroConfigCard.text) &&
      /iana\.org/i.test(zeroConfigCard.text),
    JSON.stringify(zeroConfigCard),
  );
  await zeroConfigPage.close();

  // Configure popup with :3210 to verify auto-normalization to :3211
  const popupPage = await context.newPage();
  await popupPage.goto(`chrome-extension://${extId}/popup.html`, {
    waitUntil: "domcontentloaded",
  });
  await popupPage.fill("#site-url", "http://127.0.0.1:3210");
  await popupPage.click("#save-btn");
  await popupPage.waitForTimeout(250);
  const savedVal = await popupPage.inputValue("#site-url");
  record(
    "popup-normalizes-local-convex-port",
    savedVal === "http://127.0.0.1:3211",
    `input after save=${savedVal}`,
  );
  // Switch to the live Convex site URL for end-to-end hover & sandbox checks
  await popupPage.fill("#site-url", "https://fiery-leopard-329.convex.site");
  await popupPage.click("#save-btn");
  await popupPage.waitForTimeout(250);
  await popupPage.close();

  // Open a real webpage and inject relative, nested-child, and direct links
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errs.push(m.text());
  });

  await page.goto("https://example.com", { waitUntil: "networkidle" });
  await page.waitForTimeout(350);

  await page.evaluate(() => {
    const container = document.createElement("div");
    container.style.cssText =
      "max-width:600px;margin:24px auto;padding:20px;background:#fff;border-radius:8px;display:flex;flex-direction:column;gap:14px;font-family:sans-serif;";
    container.innerHTML = `
      <a id="rel" href="/relative-path">Relative link (/relative-path)</a>
      <a id="nested" href="https://httpbingo.org/redirect/2" style="display:inline-block;padding:10px 14px;border:1px solid #d4d4d8;border-radius:6px;">
        <span id="nested-inner">Track parcel (nested span · 2 hops)</span>
      </a>
      <a id="direct" href="https://stripe.com/payments">Stripe official link</a>
    `;
    document.body.prepend(container);
  });

  const hasShadow = await page.evaluate(() =>
    Boolean(document.querySelector("#detonate-shadow-root")),
  );
  record("shadow-host-injected", hasShadow, `present=${hasShadow}`);

  // 1. Relative link test
  await page.locator("#rel").hover();
  await page.waitForTimeout(450);
  const relCard = await page.evaluate(() => {
    const card = document
      .querySelector("#detonate-shadow-root")
      ?.shadowRoot?.querySelector(".card");
    return card
      ? {
          visible: getComputedStyle(card).display !== "none",
          text: card.textContent?.replace(/\s+/g, " ").trim().slice(0, 140),
        }
      : { visible: false, text: "" };
  });
  record(
    "relative-link-opens-popover",
    relCard.visible && /example\.com/i.test(relCard.text),
    JSON.stringify(relCard),
  );

  // Close before next test
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);

  // 2. Nested <a><span> link test (move from outer <a> padding into inner <span> mid-dwell)
  const nestedBox = await page.locator("#nested").boundingBox();
  await page.mouse.move(nestedBox.x + 4, nestedBox.y + 12);
  await page.waitForTimeout(90);
  await page.mouse.move(nestedBox.x + 60, nestedBox.y + 18);
  await page.waitForTimeout(1500);

  await page.screenshot({
    path: path.join(OUT_DIR, "extension-hover.png"),
    fullPage: false,
  });

  const nestedCard = await page.evaluate(() => {
    const card = document
      .querySelector("#detonate-shadow-root")
      ?.shadowRoot?.querySelector(".card");
    const destEl = card?.querySelector(".dest-url");
    return card
      ? {
          visible: getComputedStyle(card).display !== "none",
          destUrl: destEl?.textContent?.trim() ?? "",
          text: card.textContent?.replace(/\s+/g, " ").trim().slice(0, 220),
        }
      : { visible: false, destUrl: "", text: "" };
  });
  record(
    "nested-link-resolves-live",
    nestedCard.visible &&
      /httpbingo\.org/i.test(nestedCard.text) &&
      /(Safe|Suspicious)/i.test(nestedCard.text),
    JSON.stringify(nestedCard),
  );
  record(
    "extension-shows-full-destination-url",
    /^https:\/\/httpbingo\.org\/get/i.test(nestedCard.destUrl),
    `destUrl=${nestedCard.destUrl || "(missing)"}`,
  );

  // 3. Escape closes popover
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  const hiddenAfterEsc = await page.evaluate(() => {
    const card = document
      .querySelector("#detonate-shadow-root")
      ?.shadowRoot?.querySelector(".card");
    return card ? getComputedStyle(card).display === "none" : true;
  });
  record(
    "escape-closes-popover",
    hiddenAfterEsc,
    `hiddenAfterEsc=${hiddenAfterEsc}`,
  );

  record(
    "zero-page-errors",
    errs.length === 0,
    errs.length === 0 ? "0 errors" : JSON.stringify(errs),
  );

  // 4. Native Detonate app with extension active: strictly 1 popover + no-op logo link
  const appPage = await context.newPage();
  await appPage.setViewportSize({ width: 1440, height: 900 });
  await appPage.goto(APP_URL, { waitUntil: "networkidle" });
  await appPage.waitForTimeout(450);

  await appPage.locator("main a[href]").first().hover();
  await appPage.waitForTimeout(650);
  await appPage.screenshot({
    path: path.join(OUT_DIR, "native-app-hover.png"),
    fullPage: false,
  });

  const nativeOverlayCheck = await appPage.evaluate(() => {
    const nativeDialogs = document.querySelectorAll('[role="dialog"]').length;
    const shadowHost = document.querySelector("#detonate-shadow-root");
    const extCard = shadowHost?.shadowRoot?.querySelector(".card");
    const extCardVisible = Boolean(
      shadowHost &&
        getComputedStyle(shadowHost).display !== "none" &&
        extCard &&
        getComputedStyle(extCard).display !== "none",
    );
    return {
      nativeDialogs,
      shadowHostPresent: Boolean(shadowHost),
      extCardVisible,
    };
  });
  record(
    "native-app-single-popover",
    nativeOverlayCheck.nativeDialogs === 1 &&
      !nativeOverlayCheck.shadowHostPresent &&
      !nativeOverlayCheck.extCardVisible,
    JSON.stringify(nativeOverlayCheck),
  );

  await appPage.keyboard.press("Escape");
  await appPage.waitForTimeout(150);

  const logoLink = appPage.locator('header h1 a[href="#"]').first();
  const logoPresent = (await logoLink.count()) === 1;
  let logoDetail = "header h1 a[href=\"#\"] not found";
  let logoOk = false;
  if (logoPresent) {
    await logoLink.hover();
    await appPage.waitForTimeout(400);
    const dialogsOnLogoHover = await appPage.locator('[role="dialog"]').count();
    const urlBefore = appPage.url();
    await logoLink.click();
    await appPage.waitForTimeout(150);
    const logoState = await appPage.evaluate(() => {
      const a = document.querySelector('header h1 a[href="#"]');
      const img = a?.querySelector('img[src="/detonate.svg"]');
      return {
        hasIcon: Boolean(img),
        text: a?.textContent?.trim() ?? "",
        hash: window.location.hash,
        href: window.location.href,
      };
    });
    logoOk =
      logoState.hasIcon &&
      logoState.text === "Detonate" &&
      dialogsOnLogoHover === 0 &&
      logoState.hash === "" &&
      logoState.href === urlBefore;
    logoDetail = JSON.stringify({ ...logoState, dialogsOnLogoHover });
  }
  record("logo-link-noop", logoOk, logoDetail);
  await appPage.close();

  // 5. Strict-CSP webmail remote sandbox test (Gmail-like frame-src + style-src)
  const popupProd = await context.newPage();
  await popupProd.goto(`chrome-extension://${extId}/popup.html`, {
    waitUntil: "domcontentloaded",
  });
  await popupProd.fill("#site-url", "https://fiery-leopard-329.convex.site");
  await popupProd.click("#save-btn");
  await popupProd.waitForTimeout(250);
  await popupProd.close();

  const mailPage = await context.newPage();
  await mailPage.setViewportSize({ width: 1280, height: 800 });
  await mailPage.route("https://example.com/**", async (route) => {
    const resp = await route.fetch();
    const headers = {
      ...resp.headers(),
      "content-security-policy":
        "default-src 'self'; frame-src 'self' https://*.google.com; connect-src 'self'; img-src 'self' data:;",
    };
    await route.fulfill({ response: resp, headers });
  });
  await mailPage.goto("https://example.com", { waitUntil: "networkidle" });
  await mailPage.waitForTimeout(350);

  await mailPage.evaluate(() => {
    window.__cspViolations = [];
    window.__sandboxIframeMounts = 0;
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolations.push({
        directive: e.violatedDirective,
        blockedURI: e.blockedURI,
      });
    });
    const root = document.querySelector("#detonate-shadow-root")?.shadowRoot;
    if (root) {
      new MutationObserver((muts) => {
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (
              n.nodeName === "IFRAME" ||
              (n.querySelectorAll && n.querySelectorAll("iframe").length > 0)
            ) {
              window.__sandboxIframeMounts += 1;
            }
          }
        }
      }).observe(root, { childList: true, subtree: true });
    }
  });

  await mailPage.locator("a[href]").first().hover();
  await mailPage.waitForTimeout(1600);
  await mailPage.evaluate(() => {
    document
      .querySelector("#detonate-shadow-root")
      ?.shadowRoot?.querySelector('[data-action="start-sandbox"]')
      ?.click();
  });

  // Wait up to 14s for Anchor Browser viewer frame to load and move past "Connecting"
  let anchorConnected = false;
  let anchorFrameUrl = "";
  let anchorStatusText = "";
  const deadline = Date.now() + 14000;
  while (Date.now() < deadline) {
    const anchorFrame = mailPage
      .frames()
      .find((f) => f.url().startsWith("https://live.anchorbrowser.io"));
    if (anchorFrame) {
      anchorFrameUrl = anchorFrame.url();
      const state = await anchorFrame
        .evaluate(() => {
          const text = (document.body?.innerText || "").trim();
          const canvases = Array.from(document.querySelectorAll("canvas"));
          const videos = Array.from(document.querySelectorAll("video"));
          const hasSurface =
            canvases.some((c) => c.width > 50 && c.height > 50) ||
            videos.some((v) => v.readyState >= 2);
          const stuckConnecting = /\bconnecting\b/i.test(text);
          return { text: text.slice(0, 120), hasSurface, stuckConnecting };
        })
        .catch(() => null);
      if (state) {
        anchorStatusText = state.text;
        if (state.hasSurface && !state.stuckConnecting) {
          anchorConnected = true;
          break;
        }
      }
    }
    await mailPage.waitForTimeout(700);
  }

  await mailPage.screenshot({
    path: path.join(OUT_DIR, "strict-csp-sandbox.png"),
    fullPage: false,
  });

  const strictCspDiag = await mailPage.evaluate(() => ({
    cspViolations: window.__cspViolations,
    iframeMounts: window.__sandboxIframeMounts,
  }));

  const frameOrStyleCsp = strictCspDiag.cspViolations.filter(
    (v) =>
      v.directive.includes("frame-src") || v.directive.includes("style-src"),
  );
  record(
    "strict-csp-sandbox-no-csp-block",
    frameOrStyleCsp.length === 0,
    JSON.stringify(frameOrStyleCsp),
  );
  record(
    "strict-csp-sandbox-single-iframe-mount",
    strictCspDiag.iframeMounts === 1,
    `iframeMounts=${strictCspDiag.iframeMounts}`,
  );
  record(
    "strict-csp-sandbox-live-connected",
    anchorConnected,
    JSON.stringify({ anchorConnected, anchorFrameUrl, anchorStatusText }),
  );

  await mailPage.keyboard.press("Escape");
  await mailPage.waitForTimeout(400);
  await mailPage.close();

  const failed = checks.filter((c) => !c.pass);
  console.log(`\nExtension Audit Report (${OUT_DIR}):`);
  for (const c of checks) {
    console.log(`  ${c.pass ? "PASS" : "FAIL"}  ${c.name} — ${c.detail}`);
  }
  console.log(
    `\nSummary: ${checks.length - failed.length}/${checks.length} passed, ${failed.length} failed.`,
  );

  if (failed.length > 0) {
    process.exitCode = 1;
  }
} finally {
  await context.close();
  appServer.kill();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}
