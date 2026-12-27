# Engineering Decision Logbook — Detonate

A running record of key technical trade-offs and why we made them while building Detonate.

---

## 1. Capping server-side redirect walking at `MAX_REDIRECT_HOPS = 6`
- **Where:** `convex/detonateActions.ts` (`resolveLink`)
- **Decision:** Walk HTTP `3xx` and HTML `<meta http-equiv="refresh">` redirects manually up to **6 hops** (5s timeout per hop), and explicitly flag any chain that is still redirecting at hop 6 as truncated and `suspicious` (+25 risk score).
- **Trade-offs & assumptions:**
  - *Latency vs. completeness:* Chrome's default redirect limit is 20 hops. At 5s/hop, a malicious "tarpit" server could stall a hover-triggered Convex Node action for up to 100 seconds. Capping at 6 hops bounds worst-case redirect walking to ~30s while covering almost all legitimate web redirects (typically 1–3 hops, e.g., `http → https → www` or `shortener → tracker → destination`).
  - *Avoiding silent truncation:* Without an explicit truncation check, an attacker could chain 7 redirects so our resolver stopped on an innocent-looking 6th hop. Setting `hitMaxHops` and flagging `"Redirect limit reached"` ensures truncated chains are always surfaced as `suspicious`.
  - *No JavaScript execution in Stage 1:* Raw `fetch(..., { redirect: "manual" })` only inspects HTTP headers and the first 8KB of HTML (catching `<meta refresh>`). JavaScript redirects (`window.location`) and cookie-gated redirects are intentionally deferred to **Stage 2 (Anchor Browser remote cloud sandbox)** so Stage 1 stays fast and cheap.

## 2. Two risk labels only (`safe` and `suspicious`)
- **Where:** `convex/lib/forensics.ts`, `convex/schema.ts`
- **Decision:** Use only two final risk labels (`safe` for score `< 25`, `suspicious` for score `>= 25`, plus `pending` while resolving) instead of a 3-tier `safe / suspicious / scam` model.
- **Trade-offs:** Avoids overclaiming ("scam") on false positives and makes the compact hover popover immediately scannable at a glance.

## 3. Deterministic forensics own the verdict; OpenAI only writes plain English
- **Where:** `convex/lib/forensics.ts`, `convex/detonateActions.ts`
- **Decision:** SSRF protection, redirect-host mismatch, brand-lookalike rules, RDAP domain age, punycode, HTTP-only, and page-trap checks compute `verdict` and `riskScore` deterministically. When `OPENAI_API_KEY` is configured, `gpt-4o-mini` turns those observed signals into a calm 1–2 sentence summary without ever being allowed to change the verdict.
- **Trade-offs:** Hardcoded brand rules only cover the top ~16 most-impersonated brands, so we rely on brand-agnostic signals (cross-domain redirects, `< 30d` domain age, punycode, HTTP, rendered page traps) for unknown brands—and the system still works cleanly even without an OpenAI key.

## 4. Pairing the live Web Playground with a Chrome Extension
- **Where:** Web app (`src/`) + upcoming Manifest V3 extension (`/extension`)
- **Decision:** Build the interactive Hover Playground in the web app so anyone can test Detonate immediately at the public URL, and ship a companion Chrome Extension for real browsing across external websites (including Gmail).
- **Trade-offs:** Browser same-origin security policy forbids any standalone webpage from reading hovered links on other tabs/domains. A lightweight Shadow DOM extension backed by Convex HTTP Actions solves cross-site hovering cleanly without duplicating backend logic.

## 5. Shift-Left Browser UI Audit (`scripts/ui-audit.mjs` / `npm run verify:ui`)
- **Where:** `scripts/ui-audit.mjs`, `package.json`
- **What went wrong in Slice 4:** Compile-only verification (`tsc -b` + `vite build`) missed 6 real UI defects: horizontal overflow on `390px` mobile (`scrollWidth=463`), floating popover blowing off-screen after viewport resize, popover colliding with `<h1>`, leaked dev-plan strings (`Stage 1`, `Slice 5`), generic AI-slop 3-card hero layout, and contradictory summary copy (`"resolves directly"` alongside `"2 redirect hops"`).
- **Decision:** Added an automated Playwright Chromium UI audit (`npm run verify:ui`) that boots Vite preview, asserts desktop/tablet/mobile overflow, header height, popover bounds + resize invariance, `Escape` dismissal, semantic copy consistency, anti-AI-slop layout checks, and zero runtime errors, and captures screenshots (`.ui-audit/`) for visual inspection before every UI commit.

## 6. Type-only `anchorbrowser` imports + double leak protection for cloud sandboxes
- **Where:** `convex/detonateActions.ts`, `convex/scans.ts`
- **Decision:** Import only TypeScript types (`import type { ... } from "anchorbrowser"`) and call Anchor Browser's OpenAPI-verified REST endpoints directly via Node `fetch`, paired with a 2-minute Anchor server-side timeout (`timeout: { max_duration: 2, idle_timeout: 2 }`) **and** a 120-second Convex `ctx.scheduler.runAfter` cleanup action (`closeSandboxIfActive`).
- **Trade-offs:** Inspecting `node_modules/anchorbrowser/dist/index.mjs` revealed a top-level static `import { chromium } from "playwright";`. Importing `anchorbrowser` at runtime inside a Convex `"use node"` action would drag Playwright into the Convex bundle (slow cold starts / bundle-size risk). Type-only imports keep 100% compile-time schema safety with 0 KB of Playwright bundled, while dual cleanup guarantees no remote browser session is ever orphaned if a user closes their tab.

## 7. Always extend `scripts/ui-audit.mjs` for every new interactive UI state
- **Where:** `scripts/ui-audit.mjs`, `src/components/InspectorPanel.tsx`
- **What went wrong:** When adding the snapshot lightbox modal, the existing 13 UI audit checks passed without ever clicking the new Expand button—missing that tall full-page screenshots (`1265 × 18771`) constrained by `max-h` + `object-contain` collapsed to an unreadable `50px`-wide sliver, and missing a redundant `"Expand"` text button above the icon.
- **Decision:** Render expanded snapshots at full readable width (`w-full h-auto`) inside a vertically scrollable modal body, keep only the icon-only Expand button with a native `title` tooltip, and assert rendered modal image width and single-control cleanliness inside `scripts/ui-audit.mjs`.

## 8. MV3 Background Service Worker + Shadow DOM for the Chrome Extension
- **Where:** `extension/background.js`, `extension/content.js`, `convex/http.ts`
- **Decision:** Route all extension API calls and snapshot image fetches through the Manifest V3 service worker (`background.js`), isolate the hover popover inside a Shadow DOM root, and include a Popout Sandbox link alongside the inline iframe.
- **Trade-offs:** Sites with strict Content Security Policies (Gmail, GitHub, X) block direct content-script `fetch` (`connect-src`), external images (`img-src`), or third-party `iframe` (`frame-src`). Proxying fetches in the service worker and providing a one-click Popout fallback keeps Detonate reliable across strict websites without weakening host security.

## 9. Shift-Left Live Chrome Extension Audit (`scripts/ext-audit.mjs` / `npm run verify:ext`)
- **Where:** `scripts/ext-audit.mjs`, `extension/content.js`, `extension/background.js`, `extension/manifest.json`
- **What went wrong:** Static syntax checks (`node --check`) missed three real browser bugs: `a[href^="http"]` ignored relative `<a href="/path">` links across Wikipedia/GitHub/Reddit, `mouseout` fired when moving between nested `<span>` children inside `<a>` (cancelling the dwell timer), and pasting `:3210`/`.convex.cloud` failed with 404.
- **Decision:** Added `scripts/ext-audit.mjs` to load the real unpacked `/extension` into Chromium for Testing, verify popup URL normalization (`:3210` → `:3211`), test relative and nested-child links live against `http://127.0.0.1:3211`, and capture a visual hover screenshot (`.ui-audit/ext/extension-hover.png`).
