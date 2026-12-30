import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..");
const DOCS_DIR = path.join(ROOT, "docs");
fs.mkdirSync(DOCS_DIR, { recursive: true });

const APP_URL = "https://detonate-sepia.vercel.app/";
const CHROME_PATH =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FFMPEG = "/opt/homebrew/bin/ffmpeg";

const tmpVideoDir = fs.mkdtempSync(path.join(os.tmpdir(), "detonate-demo-vid-"));

const browser = await chromium.launch({
  executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
  headless: true,
});

let framesDir = path.join(tmpVideoDir, "frames");
fs.mkdirSync(framesDir, { recursive: true });
const capturedFrames = [];

try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });

  const page = await context.newPage();

  await page.goto(APP_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(450);

  // Inject a crisp visible pointer cursor so viewers can follow mouse glides in headless recordings
  await page.evaluate(() => {
    const cursor = document.createElement("div");
    cursor.id = "__demo_cursor";
    cursor.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M5 3L19 12L12 13.8L8.8 20L5 3Z" fill="#09090B" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>`;
    cursor.style.cssText =
      "position:fixed;left:640px;top:360px;z-index:2147483647;pointer-events:none;transform:translate(-4px,-3px);filter:drop-shadow(0 2px 4px rgba(0,0,0,0.28));";
    document.body.appendChild(cursor);
    window.addEventListener(
      "mousemove",
      (e) => {
        cursor.style.left = `${e.clientX}px`;
        cursor.style.top = `${e.clientY}px`;
      },
      { passive: true },
    );
  });

  // Start lossless CDP screencast right after UI is painted
  const cdp = await context.newCDPSession(page);
  let frameIdx = 0;
  cdp.on("Page.screencastFrame", async (event) => {
    const idx = frameIdx++;
    const frameFile = path.join(
      framesDir,
      `frame-${String(idx).padStart(5, "0")}.png`,
    );
    fs.writeFileSync(frameFile, Buffer.from(event.data, "base64"));
    capturedFrames.push({
      file: frameFile,
      ts: event.metadata.timestamp || Date.now() / 1000,
    });
    await cdp
      .send("Page.screencastFrameAck", { sessionId: event.sessionId })
      .catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "png",
    maxWidth: 1280,
    maxHeight: 800,
    everyNthFrame: 3,
  });

  await page.mouse.move(640, 360);
  await page.waitForTimeout(450);

  async function glideTo(locator, steps = 18) {
    const pt = await locator.evaluate((el) => {
      const r = el.getClientRects()[0] || el.getBoundingClientRect();
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
    });
    await page.mouse.move(pt.x, pt.y, { steps });
    return pt;
  }

  // Beat 1: Hover 2-hop redirect link -> reveals full destination URL + Host Inspector
  const link1 = page.locator("main a[href*='httpbingo.org/redirect/2']").first();
  await glideTo(link1, 22);
  await page
    .waitForFunction(
      () => {
        const dlg = document.querySelector('[role="dialog"]');
        const dest = dlg?.querySelector('[data-testid="resolved-destination-url"]');
        return Boolean(
          dlg &&
            dest &&
            /httpbingo\.org\/get/i.test(dest.textContent ?? "") &&
            !/Tracing/i.test(dlg.textContent ?? ""),
        );
      },
      { timeout: 8000 },
    )
    .catch(() => {});
  await page.waitForTimeout(2100);
  console.log("Beat 1 ready");

  // Close Beat 1 popover cleanly before gliding to Beat 2 link
  await page.keyboard.press("Escape");
  await page.waitForTimeout(280);

  // Beat 2: Hover cross-host redirect link -> Suspicious + host change
  const link2 = page.locator("main a[href*='redirect-to']").first();
  await glideTo(link2, 18);
  await page
    .waitForFunction(
      () => {
        const dlg = document.querySelector('[role="dialog"]');
        const text = dlg?.textContent ?? "";
        return Boolean(
          dlg && /Suspicious/i.test(text) && /example\.com/i.test(text),
        );
      },
      { timeout: 10000 },
    )
    .catch(() => {});
  await page.waitForTimeout(2100);
  console.log("Beat 2 ready");

  // Beat 3: Click Open Remote Sandbox -> live Anchor Browser cloud computer
  const sandboxBtn = page
    .locator('[role="dialog"] button', { hasText: "Open Remote Sandbox" })
    .first();
  if ((await sandboxBtn.count()) > 0) {
    await glideTo(sandboxBtn, 16);
    await page.waitForTimeout(220);
    await sandboxBtn.click();
  }
  console.log("Beat 3 sandbox launching");

  const deadline = Date.now() + 22000;
  while (Date.now() < deadline) {
    const anchorFrame = page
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
          return (
            hasSurface && !/\b(connecting|starting\s+browser)\b/i.test(text)
          );
        })
        .catch(() => false);
      if (ready) break;
    }
    await page.waitForTimeout(600);
  }

  // Hold on the live remote browser painting example.com
  await page.waitForTimeout(3400);

  await cdp.send("Page.stopScreencast").catch(() => {});

  // Cleanly close Anchor Browser session so we don't leak it
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);

  await context.close();
} finally {
  await browser.close();
}

if (capturedFrames.length < 2) {
  throw new Error(`Too few frames captured: ${capturedFrames.length}`);
}

// Build ffmpeg concat manifest with exact per-frame durations (clamped to [0.03s, 2.5s])
const concatPath = path.join(tmpVideoDir, "frames.ffconcat");
const lines = ["ffconcat version 1.0"];
for (let i = 0; i < capturedFrames.length; i++) {
  const cur = capturedFrames[i];
  const next = capturedFrames[i + 1];
  const rawDur = next ? next.ts - cur.ts : 1.0;
  const dur = Math.max(0.03, Math.min(2.5, Number.isFinite(rawDur) ? rawDur : 0.08));
  lines.push(`file '${cur.file.replace(/'/g, "'\\''")}'`);
  lines.push(`duration ${dur.toFixed(4)}`);
}
// Repeat final frame per ffmpeg concat demuxer requirement
lines.push(
  `file '${capturedFrames[capturedFrames.length - 1].file.replace(/'/g, "'\\''")}'`,
);
fs.writeFileSync(concatPath, `${lines.join("\n")}\n`);

const mp4Path = path.join(DOCS_DIR, "detonate-demo.mp4");
const gifPath = path.join(DOCS_DIR, "detonate-demo.gif");
const palettePath = path.join(tmpVideoDir, "palette.png");

// Encode crisp H.264 MP4 (1280x800, 30fps, faststart for web/social)
execFileSync(
  FFMPEG,
  [
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    concatPath,
    "-vf",
    "fps=30,scale=1280:800:flags=lanczos",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "medium",
    "-crf",
    "20",
    "-movflags",
    "+faststart",
    "-an",
    mp4Path,
  ],
  { stdio: "pipe" },
);

// Encode 2-pass palette-optimized GIF for inline GitHub README playback
function buildGif(width, fps) {
  const vf = `fps=${fps},scale=${width}:-1:flags=lanczos`;
  execFileSync(
    FFMPEG,
    [
      "-y",
      "-i",
      mp4Path,
      "-vf",
      `${vf},palettegen=stats_mode=diff`,
      palettePath,
    ],
    { stdio: "pipe" },
  );
  execFileSync(
    FFMPEG,
    [
      "-y",
      "-i",
      mp4Path,
      "-i",
      palettePath,
      "-lavfi",
      `${vf} [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=3`,
      gifPath,
    ],
    { stdio: "pipe" },
  );
  return fs.statSync(gifPath).size;
}

let gifBytes = buildGif(960, 10);
if (gifBytes > 4 * 1024 * 1024) {
  gifBytes = buildGif(840, 8);
}

const mp4Bytes = fs.statSync(mp4Path).size;
console.log(
  `Recorded demo successfully:\n  MP4: ${mp4Path} (${(mp4Bytes / 1024 / 1024).toFixed(2)} MB)\n  GIF: ${gifPath} (${(gifBytes / 1024 / 1024).toFixed(2)} MB)`,
);

fs.rmSync(tmpVideoDir, { recursive: true, force: true });
