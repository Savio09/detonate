import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const outDir =
  outIdx !== -1 && args[outIdx + 1]
    ? path.resolve(args[outIdx + 1])
    : path.resolve(".ui-audit/latest");

fs.mkdirSync(outDir, { recursive: true });

const PORT = 4173;
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME_PATH =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const checks = [];
function record(name, pass, detail) {
  checks.push({ name, pass, detail });
}

const server = spawn(
  "./node_modules/.bin/vite",
  ["preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
  { stdio: "pipe" },
);

// Wait for vite preview to start accepting connections
await new Promise((resolve) => setTimeout(resolve, 1500));

const launchOptions = fs.existsSync(CHROME_PATH)
  ? { executablePath: CHROME_PATH, headless: true }
  : { headless: true };

const browser = await chromium.launch(launchOptions);

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(450);

  // 1. Desktop screenshot & baseline metrics
  await page.screenshot({ path: path.join(outDir, "desktop.png"), fullPage: true });

  const desktop = await page.evaluate(() => {
    const header = document.querySelector("header");
    const h1 = document.querySelector("h1");
    const bodyText = document.body.innerText;
    const topCards = Array.from(document.querySelectorAll("section .rounded-xl"));
    const nestedBoxCards = topCards.filter(
      (card) => card.querySelectorAll("a.rounded-lg").length >= 3,
    );
    const hasUnderlinedHeroH1 = Boolean(
      h1 && h1.querySelector(".underline") && topCards.length >= 3,
    );
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
      h1Rect: h1 ? h1.getBoundingClientRect().toJSON() : null,
      headerRect: header ? header.getBoundingClientRect().toJSON() : null,
      bodyText,
      nestedBoxCardCount: nestedBoxCards.length,
      hasUnderlinedHeroH1,
    };
  });

  record(
    "desktop-no-overflow",
    !desktop.overflowX,
    `scrollWidth=${desktop.scrollWidth}, innerWidth=${desktop.innerWidth}`,
  );
  record(
    "desktop-header-height",
    desktop.headerHeight > 0 && desktop.headerHeight <= 72,
    `header height=${desktop.headerHeight}px (max 72px)`,
  );

  // 1b. DetonateLogo link check (icon + text inside <a href="#"> that stays put on click)
  const logoLink = page.locator('header h1 a[href="#"]').first();
  let logoCheckOk = false;
  let logoCheckDetail = 'header h1 a[href="#"] not found';
  if ((await logoLink.count()) === 1) {
    await logoLink.hover();
    await page.waitForTimeout(350);
    const dialogsOnLogoHover = await page.locator("[role='dialog']").count();
    const urlBefore = page.url();
    await logoLink.click();
    await page.waitForTimeout(120);
    const logoInfo = await page.evaluate(() => {
      const a = document.querySelector('header h1 a[href="#"]');
      return {
        hasIcon: Boolean(a?.querySelector('img[src="/detonate.svg"]')),
        text: a?.textContent?.trim() ?? "",
        hash: window.location.hash,
        href: window.location.href,
      };
    });
    logoCheckOk =
      logoInfo.hasIcon &&
      logoInfo.text === "Detonate" &&
      dialogsOnLogoHover === 0 &&
      logoInfo.hash === "" &&
      logoInfo.href === urlBefore;
    logoCheckDetail = JSON.stringify({ ...logoInfo, dialogsOnLogoHover });
  }
  record("logo-link-noop", logoCheckOk, logoCheckDetail);

  // 1c. Header Get Extension CTA + /privacy.html route check
  const hasHeaderExtCta =
    (await page.locator('[data-testid="header-extension-cta"]').count()) === 1;
  record(
    "header-extension-cta",
    hasHeaderExtCta,
    `header-extension-cta present=${hasHeaderExtCta}`,
  );

  const privacyRes = await page.request.get(`${URL}privacy.html`);
  const privacyText = await privacyRes.text();
  record(
    "privacy-page-loads",
    privacyRes.status() === 200 && /Privacy Policy/i.test(privacyText),
    `status=${privacyRes.status()}`,
  );

  // 2. Check for leaked dev/plan jargon
  const leakedPatterns = [/Slice\s+\d+/i, /Stage\s+1/i, /Lorem ipsum/i, /\bTODO\b/];
  const leakedHits = leakedPatterns
    .filter((re) => re.test(desktop.bodyText))
    .map((re) => re.source);
  record(
    "no-leaked-dev-jargon",
    leakedHits.length === 0,
    leakedHits.length === 0
      ? "Clean user-facing copy"
      : `Found dev jargon: ${leakedHits.join(", ")}`,
  );

  // 3. Anti-AI-slop layout gate (from frontend-ui-engineering skill)
  const aiSlopHits = [];
  if (desktop.nestedBoxCardCount >= 3) {
    aiSlopHits.push(`${desktop.nestedBoxCardCount} uniform nested box-grid cards`);
  }
  if (desktop.hasUnderlinedHeroH1) {
    aiSlopHits.push("generic underlined marketing hero above 3-card grid");
  }
  record(
    "no-ai-slop-layout",
    aiSlopHits.length === 0,
    aiSlopHits.length === 0 ? "Content-first tool layout" : aiSlopHits.join("; "),
  );

  // 4. Hover first link -> check popover bounds, header/h1 collision, full destination URL, and copy consistency
  const firstLink = page.locator("main a[href]").first();
  await firstLink.hover();
  await page.waitForTimeout(550);
  await page
    .waitForFunction(
      () => {
        const dest = document.querySelector('[data-testid="resolved-destination-url"]');
        return Boolean(dest && /httpbingo\.org\/get/i.test(dest.textContent ?? ""));
      },
      { timeout: 4500 },
    )
    .catch(() => {});
  await page.screenshot({ path: path.join(outDir, "hover.png"), fullPage: false });

  const hoverCheck = await page.evaluate(() => {
    const dlg = document.querySelector("[role='dialog']");
    if (!dlg) return { present: false };
    const r = dlg.getBoundingClientRect();
    const header = document.querySelector("header")?.getBoundingClientRect();
    const h1 = document.querySelector("h1")?.getBoundingClientRect();
    const destEl = dlg.querySelector('[data-testid="resolved-destination-url"]');
    const overlaps = (a, b) =>
      Boolean(
        a &&
          b &&
          a.left < b.right &&
          a.right > b.left &&
          a.top < b.bottom &&
          a.bottom > b.top,
      );
    return {
      present: true,
      rect: {
        left: Math.round(r.left),
        top: Math.round(r.top),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
        width: Math.round(r.width),
        height: Math.round(r.height),
      },
      inViewport:
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= window.innerWidth &&
        r.bottom <= window.innerHeight,
      overlapsHeader: overlaps(r, header),
      overlapsH1: overlaps(r, h1),
      destUrl: destEl?.textContent?.trim() ?? "",
      text: dlg.textContent ?? "",
    };
  });

  record(
    "hover-popover-visible-and-bounded",
    Boolean(hoverCheck.present && hoverCheck.inViewport),
    hoverCheck.present
      ? `rect=${JSON.stringify(hoverCheck.rect)}, inViewport=${hoverCheck.inViewport}`
      : "No [role=dialog] rendered on hover",
  );
  record(
    "hover-popover-no-header-or-h1-collision",
    Boolean(hoverCheck.present && !hoverCheck.overlapsHeader && !hoverCheck.overlapsH1),
    hoverCheck.present
      ? `overlapsHeader=${hoverCheck.overlapsHeader}, overlapsH1=${hoverCheck.overlapsH1}`
      : "No dialog to evaluate",
  );
  record(
    "popover-shows-full-destination-url",
    Boolean(hoverCheck.present && /^https:\/\/httpbingo\.org\/get/i.test(hoverCheck.destUrl)),
    `destUrl=${hoverCheck.destUrl || "(missing)"}`,
  );

  const contradictoryCopy =
    hoverCheck.present &&
    /redirect\s+hops?/i.test(hoverCheck.text) &&
    (/resolves\s+directly/i.test(hoverCheck.text) ||
      /no\s+suspicious\s+signals/i.test(hoverCheck.text));
  record(
    "popover-semantic-copy-consistent",
    !contradictoryCopy,
    contradictoryCopy
      ? 'Popover says "resolves directly / no suspicious signals" alongside redirect hops'
      : "Summary aligns with detected signals",
  );

  // 5. Resize to mobile while popover is open -> verify resize invariance & no overflow
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, "mobile.png"), fullPage: true });

  const mobile = await page.evaluate(() => {
    const header = document.querySelector("header");
    const dlg = document.querySelector("[role='dialog']");
    const dlgRect = dlg ? dlg.getBoundingClientRect() : null;
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
      dialogInViewport: dlgRect
        ? dlgRect.left >= 0 && dlgRect.right <= window.innerWidth
        : true,
      dialogRect: dlgRect
        ? {
            left: Math.round(dlgRect.left),
            right: Math.round(dlgRect.right),
            width: Math.round(dlgRect.width),
          }
        : null,
    };
  });

  record(
    "mobile-no-overflow",
    !mobile.overflowX,
    `scrollWidth=${mobile.scrollWidth}, innerWidth=${mobile.innerWidth}`,
  );
  record(
    "mobile-header-compact",
    mobile.headerHeight > 0 && mobile.headerHeight <= 72,
    `mobile header height=${mobile.headerHeight}px (max 72px)`,
  );
  record(
    "mobile-popover-resize-safe",
    mobile.dialogInViewport,
    mobile.dialogRect
      ? `dialog=${JSON.stringify(mobile.dialogRect)} inside 390px viewport`
      : "Dialog closed cleanly on resize",
  );

  // 6. Keyboard Escape closes popover
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  const dialogCountAfterEsc = await page.locator("[role='dialog']").count();
  record(
    "keyboard-escape-closes-popover",
    dialogCountAfterEsc === 0,
    `dialog count after Escape=${dialogCountAfterEsc}`,
  );

  // 7. Tablet overflow check
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(200);
  const tabletOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  record(
    "tablet-no-overflow",
    !tabletOverflow,
    `tablet 768px overflowX=${tabletOverflow}`,
  );

  // 8. Snapshot modal readability & cleanliness audit (when a snapshot exists in History)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  const historyBtn = page.getByRole("button", { name: /History/i });
  if (await historyBtn.count()) {
    await historyBtn.click();
    await page.waitForTimeout(700);
    const snapshotRow = page.locator("li", { hasText: "Snapshot" }).first();
    if (await snapshotRow.count()) {
      await snapshotRow.getByRole("button", { name: "Inspect" }).click();
      await page.waitForTimeout(600);
      await page.screenshot({
        path: path.join(outDir, "snapshot-thumb.png"),
        fullPage: false,
      });

      const redundantExpandTextCount = await page.evaluate(() => {
        const aside = document.querySelector("aside");
        if (!aside) return 0;
        return Array.from(aside.querySelectorAll("button")).filter(
          (b) => b.textContent?.trim() === "Expand",
        ).length;
      });
      record(
        "snapshot-no-redundant-expand-text",
        redundantExpandTextCount === 0,
        redundantExpandTextCount === 0
          ? "Icon-only expand button with title tooltip"
          : `Found ${redundantExpandTextCount} redundant visible "Expand" text button(s)`,
      );

      const expandBtn = page.locator('button[title="Expand snapshot"]');
      if (await expandBtn.count()) {
        await expandBtn.click();
        await page.waitForTimeout(350);
        await page.screenshot({
          path: path.join(outDir, "snapshot-modal.png"),
          fullPage: false,
        });

        const modalMetrics = await page.evaluate(() => {
          const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
          const img = dlg?.querySelector("img");
          if (!dlg || !img) return null;
          const dr = dlg.getBoundingClientRect();
          const ir = img.getBoundingClientRect();
          return {
            dialogWidth: Math.round(dr.width),
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            renderedWidth: Math.round(ir.width),
            renderedHeight: Math.round(ir.height),
          };
        });

        const minReadableWidth = modalMetrics
          ? Math.min(modalMetrics.naturalWidth * 0.5, modalMetrics.dialogWidth * 0.7)
          : 500;
        const readable = Boolean(
          modalMetrics && modalMetrics.renderedWidth >= minReadableWidth,
        );
        record(
          "snapshot-modal-readable-width",
          readable,
          modalMetrics
            ? `renderedWidth=${modalMetrics.renderedWidth}px (min ${Math.round(minReadableWidth)}px for ${modalMetrics.naturalWidth}x${modalMetrics.naturalHeight} image inside ${modalMetrics.dialogWidth}px modal)`
            : "Snapshot modal or image missing",
        );

        await page.keyboard.press("Escape");
        await page.waitForTimeout(150);
        const modalAfterEsc = await page
          .locator('[role="dialog"][aria-modal="true"]')
          .count();
        record(
          "snapshot-modal-escape-closes",
          modalAfterEsc === 0,
          `modal count after Escape=${modalAfterEsc}`,
        );
      }
    }
  }

  // 9. Extension tab renders cleanly
  const extBtn = page.getByRole("button", { name: "Extension", exact: true });
  if (await extBtn.count()) {
    await extBtn.click();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(outDir, "extension-tab.png"),
      fullPage: false,
    });
    const extCheck = await page.evaluate(() => ({
      hasLoadUnpacked: /Load unpacked/i.test(document.body.innerText),
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    }));
    record(
      "extension-tab-renders",
      extCheck.hasLoadUnpacked && !extCheck.overflowX,
      `hasLoadUnpacked=${extCheck.hasLoadUnpacked}, overflowX=${extCheck.overflowX}`,
    );
  }

  // 10. Console / runtime errors
  record(
    "zero-runtime-errors",
    consoleErrors.length === 0 && pageErrors.length === 0,
    consoleErrors.length === 0 && pageErrors.length === 0
      ? "0 console errors, 0 page errors"
      : `consoleErrors=${JSON.stringify(consoleErrors)}, pageErrors=${JSON.stringify(pageErrors)}`,
  );

  const failed = checks.filter((c) => !c.pass);
  console.log(`\nUI Audit Report (${outDir}):`);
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
  await browser.close();
  server.kill();
}
