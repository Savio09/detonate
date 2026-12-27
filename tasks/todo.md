# Detonate Task Checklist

## Task 1: Baseline, dependencies, verified SDK types, and task plan docs
**Description:** Finish baseline setup by installing `anchorbrowser`, `openai`, and `lucide-react`, verifying the installed `anchorbrowser` TypeScript API, creating `.env.example`, writing `tasks/plan.md` and `tasks/todo.md`, ignoring `prizes/`, and verifying the baseline compiles cleanly before any feature code.

**Acceptance criteria:**
- [x] `anchorbrowser`, `openai`, and `lucide-react` installed in `package.json`
- [x] Installed `anchorbrowser` SDK types inspected and documented in `tasks/plan.md`
- [x] `.env.example` created with variable names only (no secret values)
- [x] `prizes/` added to `.gitignore`

**Verification:**
- [x] Build succeeds: `./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build`
- [x] Git initialized with clean initial baseline commit

**Dependencies:** None

**Files touched:**
- `package.json`, `package-lock.json`
- `.env.example`, `.gitignore`
- `tasks/plan.md`, `tasks/todo.md`

**Estimated scope:** Small (baseline setup)

---

## Task 2: Deterministic link forensics and unit tests
**Description:** Implement pure TypeScript URL normalization, SSRF/private-host guards, registrable domain extraction, shortener & brand-impersonation detection, page-trap inspection, and deterministic risk scoring, backed by a runnable unit test script.

**Acceptance criteria:**
- [x] Rejects non-HTTP(S) schemes and private/loopback SSRF hosts (`localhost`, `127.0.0.1`, `10.x`, `192.168.x`, `169.254.x`)
- [x] Scores redirect host mismatches, young domains, suspicious TLDs, punycode, HTTP-only links, brand lookalikes, and credential traps deterministically into two labels (`safe` / `suspicious`)
- [x] Unit tests verify safe, suspicious, trap-HTML, and SSRF cases

**Verification:**
- [x] Unit tests pass: `node --test tests/forensics.test.ts`
- [x] Typecheck & build succeed: `./node_modules/.bin/tsc -b && ./node_modules/.bin/tsc --noEmit -p convex/tsconfig.json && ./node_modules/.bin/vite build`

**Dependencies:** Task 1

**Files likely touched:**
- `convex/lib/forensics.ts`
- `convex/lib/forensics.test.mjs` (or `.ts` test runner script)

**Estimated scope:** Small (2 files)

---

## Task 3: Convex schema and instant host resolution backend
**Description:** Define the `linkScans` table and indexes in `convex/schema.ts`, implement queries/mutations with a 10-minute cache in `convex/scans.ts`, and implement the `"use node"` `resolveLink` action in `convex/detonateActions.ts` (HTTP redirect chain walker, RDAP domain age lookup, deterministic scoring, and optional OpenAI `gpt-4o-mini` summary).

**Acceptance criteria:**
- [x] `convex/schema.ts` defines `linkScans` with `by_normalized_url` and `by_updated_at` indexes
- [x] `requestResolve` serves fresh cached results and schedules `resolveLink` on cache miss
- [x] `resolveLink` walks up to 6 redirects with SSRF checks per hop (including `<meta refresh>` + DNS IP resolution), queries RDAP, and patches the scan record

**Verification:**
- [x] `node --test tests/forensics.test.ts && ./node_modules/.bin/tsc -b && ./node_modules/.bin/tsc --noEmit -p convex/tsconfig.json && ./node_modules/.bin/vite build` passes

**Dependencies:** Task 2

**Files likely touched:**
- `convex/schema.ts`
- `convex/scans.ts`
- `convex/detonateActions.ts`

**Estimated scope:** Medium (3 files)

---

## Checkpoint: After Tasks 1–3
- [x] Forensics unit tests pass
- [x] Typecheck & build pass cleanly
- [ ] Review backend architecture with human before building UI

---

## Task 4: Interactive Hover X-Ray Playground UI (Stage 1)
**Description:** Build the interactive Hover Playground with realistic hoverable links + custom URL injector, and Stage 1 of the viewport-aware floating `HoverDetonateOverlay` showing true resolved host, redirect hops, RDAP domain age, and risk signals on hover.

**Acceptance criteria:**
- [x] Hovering any playground or custom link for ~220ms opens the floating X-Ray card beside the cursor without clipping off-screen
- [x] Moving the cursor into the floating card keeps it open; `Escape` or outside click closes it
- [x] Displays resolved host, hop chain, domain age, risk badge (`safe` / `suspicious`), and plain-English summary reactively via `useQuery`

**Verification:**
- [x] `node --test tests/forensics.test.ts && ./node_modules/.bin/tsc -b && ./node_modules/.bin/tsc --noEmit -p convex/tsconfig.json && ./node_modules/.bin/vite build` passes
- [x] Shift-left browser UI audit passes: `node scripts/ui-audit.mjs` (13/13 checks green across 1440px, 768px, and 390px + visual screenshot review)

**Dependencies:** Task 3

**Files likely touched:**
- `src/data/playgroundLinks.ts`
- `src/components/HoverDetonateOverlay.tsx`
- `src/App.tsx`, `src/main.tsx`, `src/index.css`, `index.html`

**Estimated scope:** Medium (4–5 files)

---

## Task 5: Cursor-anchored Anchor Browser cloud sandbox (Stage 2) and Live Feed
**Description:** Wire Anchor Browser remote session lifecycle (`startSandbox`, `closeSandbox`, 120s scheduled auto-cleanup, Convex File Storage screenshot capture, and rendered page trap scan) into the Convex backend, expand `HoverDetonateOverlay` into the floating remote-computer window (`live_view_url` iframe + saved screenshot tab), and add the realtime Live Detonation Feed tab.

**Acceptance criteria:**
- [x] Clicking "Open Remote Sandbox" launches an Anchor Browser session and streams `live_view_url` inside the floating cursor window
- [x] Cloud screenshot is saved in Convex File Storage and viewable even after the remote session closes
- [x] Closing the overlay terminates the Anchor Browser session; 120s scheduler prevents leaked sessions
- [x] Live History tab shows recent scans and cached screenshots in real time

**Verification:**
- [x] `node --test tests/forensics.test.ts && ./node_modules/.bin/tsc -b && ./node_modules/.bin/tsc --noEmit -p convex/tsconfig.json && ./node_modules/.bin/vite build` passes
- [x] Shift-left browser UI audit passes: `node scripts/ui-audit.mjs --out .ui-audit/slice5` (13/13 checks green + visual screenshot inspection)

**Dependencies:** Task 4

**Files likely touched:**
- `convex/scans.ts`, `convex/detonateActions.ts`
- `src/components/HoverDetonateOverlay.tsx`, `src/components/InspectorPanel.tsx`, `src/components/LiveFeedPanel.tsx`, `src/App.tsx`

**Estimated scope:** Medium (5 files)

---

## Checkpoint: After Tasks 4–5
- [x] Full web app builds cleanly with zero TypeScript errors
- [x] Shift-left Playwright UI audit (13/13) passes across desktop, tablet, and mobile
- [ ] Hover X-Ray + Remote Sandbox + Live Feed reviewed with human

---

## Task 6: Convex HTTP API, Chrome Extension (`/extension`), and `hackathon.md`
**Description:** Expose CORS-enabled HTTP endpoints in `convex/http.ts`, build the Manifest V3 Shadow DOM Chrome Extension in `/extension` (works on any webpage including `mail.google.com`), add the Extension Guide tab in the UI, and create `hackathon.md` from verified local repo evidence.

**Acceptance criteria:**
- [x] `convex/http.ts` handles `/api/resolve`, `/api/scan`, `/api/sandbox/start`, and `/api/sandbox/close` with CORS preflight
- [x] `/extension` loads as a valid Manifest V3 extension using Shadow DOM + background service worker for isolated hover overlays
- [x] `hackathon.md` matches Build Break format with verified partner evidence (`convex, anchorbrowser`) and passes redaction scan (left uncommitted)

**Verification:**
- [x] `node --test tests/forensics.test.ts && ./node_modules/.bin/tsc -b && ./node_modules/.bin/tsc --noEmit -p convex/tsconfig.json && ./node_modules/.bin/vite build` passes
- [x] Extension manifest JSON and JS syntax verified (`node --check`)
- [x] Shift-left browser UI audit passes (`node scripts/ui-audit.mjs`, 17/17 checks green)
- [x] `hackathon.md` reviewed for redaction and accuracy

**Dependencies:** Task 5

**Files likely touched:**
- `convex/http.ts`
- `extension/manifest.json`, `extension/content.js`, `extension/popup.html`, `extension/popup.js`, `extension/README.md`
- `src/components/ExtensionGuidePanel.tsx`, `src/App.tsx`
- `hackathon.md`

**Estimated scope:** Medium (backend HTTP + isolated extension folder + log)
