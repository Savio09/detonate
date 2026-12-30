import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..");
const EXT_SRC = path.join(ROOT, "extension");
const DIST_ROOT = path.join(ROOT, "dist-extension");
const STAGE_DIR = path.join(DIST_ROOT, "stage");
const ASSETS_DIR = path.join(DIST_ROOT, "store-assets");

const CHROMIUM_BIN =
  "/Users/fdeclan/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const CHROME_BIN =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PROD_SITE_PERMISSION = "https://fiery-leopard-329.convex.site/*";

// 1. Build clean Chrome Web Store release zip (no localhost/127.0.0.1 dev host permissions)
fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(STAGE_DIR, "icons"), { recursive: true });
fs.mkdirSync(ASSETS_DIR, { recursive: true });

const manifest = JSON.parse(
  fs.readFileSync(path.join(EXT_SRC, "manifest.json"), "utf8"),
);
const version = manifest.version || "0.1.0";
const releaseManifest = {
  ...manifest,
  host_permissions: [PROD_SITE_PERMISSION],
};
fs.writeFileSync(
  path.join(STAGE_DIR, "manifest.json"),
  `${JSON.stringify(releaseManifest, null, 2)}\n`,
);

for (const file of [
  "background.js",
  "content.js",
  "popup.html",
  "popup.js",
  "sandbox.html",
  "sandbox.js",
]) {
  fs.copyFileSync(path.join(EXT_SRC, file), path.join(STAGE_DIR, file));
}

for (const icon of ["icon16.png", "icon32.png", "icon48.png", "icon128.png"]) {
  fs.copyFileSync(
    path.join(EXT_SRC, "icons", icon),
    path.join(STAGE_DIR, "icons", icon),
  );
}

const zipPath = path.join(DIST_ROOT, `detonate-cws-v${version}.zip`);
fs.rmSync(zipPath, { force: true });
execFileSync("zip", ["-rq", zipPath, "."], { cwd: STAGE_DIR });
console.log(`Built CWS zip: ${zipPath}`);

// 2. Generate exact-dimension Chrome Web Store assets (1280x800 screenshots + 440x280 promo tile)
const previewPort = 4175;
const previewUrl = `http://127.0.0.1:${previewPort}/`;
const previewServer = spawn(
  path.join(ROOT, "node_modules/.bin/vite"),
  ["preview", "--host", "127.0.0.1", "--port", String(previewPort), "--strictPort"],
  { cwd: ROOT, stdio: "pipe" },
);
await new Promise((r) => setTimeout(r, 1500));

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "detonate-cws-assets-"));

// Realistic local webmail mock with strict Gmail-like CSP for Screenshot 2
const mailServer = http.createServer((_req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy":
      "default-src 'self'; frame-src 'self' https://*.google.com; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:;",
  });
  res.end(`<!doctype html>
  <html lang="en">
    <head><meta charset="utf-8" /><title>Inbox — Webmail</title></head>
    <body style="margin:0;background:#f6f8fc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1f1f1f;">
      <div style="height:56px;background:#fff;border-bottom:1px solid #e5e7eb;display:flex;align-items:center;padding:0 24px;gap:16px;">
        <strong style="font-size:16px;letter-spacing:-0.01em;">Webmail</strong>
        <div style="flex:1;max-width:460px;background:#eaf1fb;border-radius:999px;padding:8px 16px;font-size:13px;color:#5f6368;">Search mail</div>
      </div>
      <div style="max-width:960px;margin:24px auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:28px 32px;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
        <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid #f1f5f9;padding-bottom:14px;">
          <h1 style="margin:0;font-size:19px;font-weight:600;">Action required: confirm your delivery address</h1>
          <span style="font-size:12px;color:#64748b;">10:14 AM</span>
        </div>
        <p style="margin:12px 0 20px;font-size:13px;color:#64748b;">From: <strong>Shipping &amp; Dispatch Desk</strong> &nbsp;·&nbsp; To: You</p>
        <p style="font-size:14px;line-height:1.65;margin:0 0 14px;">Hi,</p>
        <p style="font-size:14px;line-height:1.65;margin:0 0 14px;">
          Before clicking unfamiliar links in your inbox, hover over
          <a id="webmail-link" href="https://example.com" style="color:#1d4ed8;font-weight:500;">confirm your delivery window</a>
          to trace its real destination and open it inside an isolated remote cloud browser.
        </p>
      </div>
    </body>
  </html>`);
});
await new Promise((r) => mailServer.listen(0, "127.0.0.1", r));
const mailPort = mailServer.address().port;

const context = await chromium.launchPersistentContext(userDataDir, {
  executablePath: fs.existsSync(CHROMIUM_BIN)
    ? CHROMIUM_BIN
    : fs.existsSync(CHROME_BIN)
      ? CHROME_BIN
      : undefined,
  headless: true,
  args: [
    `--disable-extensions-except=${STAGE_DIR}`,
    `--load-extension=${STAGE_DIR}`,
    "--headless=new",
  ],
});

try {
  // Screenshot 1 (1280x800): Web playground hover destination X-Ray + Host Inspector
  const page1 = await context.newPage();
  await page1.setViewportSize({ width: 1280, height: 800 });
  await page1.goto(previewUrl, { waitUntil: "networkidle" });
  await page1.waitForTimeout(450);
  await page1.locator("main a[href]").first().hover();
  await page1
    .waitForFunction(
      () => {
        const dest = document.querySelector('[data-testid="resolved-destination-url"]');
        return Boolean(dest && /httpbingo\.org\/get/i.test(dest.textContent ?? ""));
      },
      { timeout: 6000 },
    )
    .catch(() => {});
  await page1.waitForTimeout(600);
  await page1.screenshot({
    path: path.join(ASSETS_DIR, "screenshot-1-hover-xray.png"),
    fullPage: false,
  });
  await page1.close();

  // Screenshot 2 (1280x800): Strict-CSP webmail hover + live Anchor Browser cloud sandbox
  const page2 = await context.newPage();
  await page2.setViewportSize({ width: 1280, height: 800 });
  await page2.goto(`http://127.0.0.1:${mailPort}/`, { waitUntil: "networkidle" });
  await page2.waitForTimeout(400);
  await page2.locator("#webmail-link").hover();
  await page2.waitForTimeout(1800);
  await page2.evaluate(() => {
    document
      .querySelector("#detonate-shadow-root")
      ?.shadowRoot?.querySelector('[data-action="start-sandbox"]')
      ?.click();
  });

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const anchorFrame = page2
      .frames()
      .find((f) => f.url().startsWith("https://live.anchorbrowser.io"));
    if (anchorFrame) {
      const ready = await anchorFrame
        .evaluate(() => {
          const text = (document.body?.innerText || "").trim();
          const hasSurface =
            Array.from(document.querySelectorAll("canvas")).some(
              (c) => c.width > 50 && c.height > 50,
            ) ||
            Array.from(document.querySelectorAll("video")).some(
              (v) => v.readyState >= 2,
            );
          return hasSurface && !/\b(connecting|starting\s+browser)\b/i.test(text);
        })
        .catch(() => false);
      if (ready) break;
    }
    await page2.waitForTimeout(700);
  }
  await page2.waitForTimeout(2500);
  await page2.screenshot({
    path: path.join(ASSETS_DIR, "screenshot-2-webmail-sandbox.png"),
    fullPage: false,
  });
  await page2.keyboard.press("Escape");
  await page2.waitForTimeout(400);
  await page2.close();

  // Small Promo Tile (440x280)
  const svgMarkup = fs.readFileSync(path.join(ROOT, "public/detonate.svg"), "utf8");
  const promoPage = await context.newPage();
  await promoPage.setViewportSize({ width: 440, height: 280 });
  await promoPage.setContent(`<!doctype html>
  <html>
    <body style="margin:0;width:440px;height:280px;background:#09090b;color:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:32px;box-sizing:border-box;position:relative;overflow:hidden;">
      <div style="position:absolute;inset:0;background:radial-gradient(circle at 85% 20%, rgba(245,158,11,0.18), transparent 55%);"></div>
      <div style="position:relative;display:flex;align-items:center;gap:14px;">
        <div style="width:56px;height:56px;flex:0 0 56px;">${svgMarkup.replace('width="64" height="64"', 'width="56" height="56"')}</div>
        <div>
          <div style="font-size:28px;font-weight:700;letter-spacing:-0.03em;line-height:1.1;">Detonate</div>
          <div style="font-size:12px;color:#f59e0b;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;margin-top:4px;">Hover Link X-Ray &amp; Cloud Sandbox</div>
        </div>
      </div>
      <p style="position:relative;margin:20px 0 0;font-size:14px;line-height:1.5;color:#d4d4d8;max-width:360px;">
        Hover any link to reveal its true destination, redirects, and domain age—or open it in an isolated cloud browser.
      </p>
      <div style="position:relative;margin-top:18px;display:flex;gap:8px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:#a1a1aa;">
        <span style="padding:3px 8px;border-radius:4px;border:1px solid #27272a;background:#18181b;">Safe · Suspicious</span>
        <span style="padding:3px 8px;border-radius:4px;border:1px solid #27272a;background:#18181b;">Anchor Browser</span>
        <span style="padding:3px 8px;border-radius:4px;border:1px solid #27272a;background:#18181b;">Convex</span>
      </div>
    </body>
  </html>`);
  await promoPage.waitForTimeout(150);
  await promoPage.screenshot({
    path: path.join(ASSETS_DIR, "promo-tile-440x280.png"),
    fullPage: false,
  });
  await promoPage.close();

  console.log(`Generated store assets in: ${ASSETS_DIR}`);
} finally {
  await context.close();
  previewServer.kill();
  mailServer.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}
