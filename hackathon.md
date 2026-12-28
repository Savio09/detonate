# Hackathon log

- **Project:** Detonate
- **Event:** Build Break
- **What it does:** Hover any link to trace its real destination host, redirect chain, DNS IP, and domain age, or preview the page inside an isolated Anchor Browser cloud computer at your cursor.
- **Live app:** https://detonate-sepia.vercel.app
- **Repo:** https://github.com/Savio09/detonate
- **Frontend:** Vercel
- **Convex deployment:** https://fiery-leopard-329.convex.cloud
- **Components:** none
- **Partner stack:** convex, anchorbrowser
- **Convex features:** schema, tables, indexes, queries, mutations, actions, scheduled functions, HTTP actions, file storage, realtime queries
- **Auth:** none
- **AI models:** gpt-4o-mini (optional plain-English summary via OpenAI when `OPENAI_API_KEY` is configured)
- **Started:** 2026-12-27T09:02:30Z
- **Last updated:** 2026-12-28T04:58:57Z

## Partner evidence

- **Convex:** `linkScans` schema and indexes, reactive queries, 10-minute cached resolve mutations, Node actions, 120-second scheduled sandbox cleanup, file storage for cloud snapshots, and CORS HTTP actions (`convex/schema.ts`, `convex/scans.ts`, `convex/detonateActions.ts`, `convex/http.ts`)
- **Anchor Browser:** isolated remote browser sessions (`live_view_url`), post-JS redirect URL capture (`/v1/sessions/{id}/pages`), cloud webpage screenshots stored in Convex Storage, and rendered HTML trap scanning via `api.anchorbrowser.io` (`convex/detonateActions.ts`, `src/components/HoverDetonateOverlay.tsx`, `package.json`)

## Log

### 2026-12-27 - d81605d
Built the deterministic link-forensics engine and Convex host-resolution backend. Added SSRF and private-host guards, manual HTTP redirect walking up to 6 hops with HTML meta-refresh detection and truncation warnings, DNS IPv4 lookup, RDAP domain-age lookup, two-label (`safe` / `suspicious`) scoring, optional `gpt-4o-mini` plain-English summaries, and 9 unit tests. Convex features: schema, tables, indexes, queries, mutations, actions, scheduled functions (`convex/lib/forensics.ts`, `convex/schema.ts`, `convex/scans.ts`, `convex/detonateActions.ts`, `tests/forensics.test.ts`).

### 2026-12-27 - f3656c6
Shipped the interactive Hover X-Ray workspace and cursor-anchored Anchor Browser cloud sandbox. Built a simulated Inbox/Web Feed browser workspace with a live bottom-left raw URL status bar, a viewport-clamped floating hover popover that expands into a live Anchor Browser iframe (`live_view_url`), Convex File Storage snapshots with a full-width scrollable lightbox modal, a persistent Host Inspector, a realtime History feed, and a 17-check Playwright UI audit script. Convex features: realtime queries, file storage, scheduled functions (`src/App.tsx`, `src/components/HoverDetonateOverlay.tsx`, `src/components/InspectorPanel.tsx`, `src/components/LiveFeedPanel.tsx`, `convex/detonateActions.ts`, `scripts/ui-audit.mjs`).

### 2026-12-27 - 860de92
Exposed CORS-enabled Convex HTTP endpoints (`/api/resolve`, `/api/scan`, `/api/sandbox/start`, `/api/sandbox/close`) and shipped the companion Manifest V3 Chrome extension in `extension/` with a background service worker (bypassing host-page CSP), Shadow DOM hover popover, relative and nested-child link support, automatic Convex site URL normalization, an in-app Load Unpacked setup tab, and a live Chromium extension audit (`scripts/ext-audit.mjs`). Deployed Convex production to `https://fiery-leopard-329.convex.cloud` and the Vite frontend to `https://detonate-sepia.vercel.app`, verifying live redirect resolution, Anchor Browser remote sandbox streaming, and full-width cloud snapshots end-to-end. Convex features: HTTP actions (`convex/http.ts`, `extension/manifest.json`, `extension/background.js`, `extension/content.js`, `src/components/ExtensionGuidePanel.tsx`, `scripts/ext-audit.mjs`).

### 2026-12-28 - cef1e28
Added a custom pulled-pin grenade favicon, reusable `<DetonateLogo />` header mark, and Chrome extension icons (`public/detonate.svg`, `src/components/DetonateLogo.tsx`, `extension/icons/`), and prevented the Chrome extension from stacking a duplicate hover popover on the native Detonate web app (`index.html`, `extension/content.js`, `src/index.css`). Upgraded both hover popovers and the Host Inspector to display full resolved destination URLs (`finalUrl`) and page titles, added direct executable/archive download detection, wired post-JS redirect capture from Anchor Browser session pages, and fixed RDAP domain-age lookups with a `User-Agent` header and authoritative TLD fallbacks (`convex/lib/forensics.ts`, `convex/detonateActions.ts`, `convex/scans.ts`, `src/components/HoverDetonateOverlay.tsx`, `src/components/InspectorPanel.tsx`, `tests/forensics.test.ts`).
