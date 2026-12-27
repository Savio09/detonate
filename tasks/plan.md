# Implementation Plan: Detonate

## Overview
**Detonate** upgrades the browser's bottom-left URL preview into two real-time safety layers:
1. **Hover Link X-Ray (Stage 1):** Hovering over any link reveals the true final destination host (tracing HTTP redirects server-side via Convex), redirect hop count, RDAP domain age, brand-impersonation signals, and a plain-English risk verdict right beside your cursor.
2. **Cursor-Anchored Cloud Sandbox (Stage 2):** Expanding the hover card opens that link on an isolated remote **Anchor Browser** cloud computer (`live_view_url`) right at your cursor—capturing a cloud screenshot into **Convex File Storage** and inspecting the rendered page for credential/card traps without your own device ever touching the site.

Delivered across two surfaces backed by one Convex backend:
- A live interactive **Hover Playground** web app (Vite + React + TypeScript + Convex) so anyone can hover over real links and test custom URLs immediately with zero install.
- A companion **Manifest V3 Chrome Extension** (`/extension`) bringing the same Shadow DOM hover X-Ray and cloud sandbox to every website (including `mail.google.com`, laying the foundation for deeper Gmail integration next).

## Architecture Decisions
- **Convex 1.51.2 conventions** (verified in `node_modules/convex/docs/what-to-use-when.md`):
  - Explicit table names on `ctx.db` (`ctx.db.get("linkScans", id)`, `ctx.db.patch("linkScans", id, ...)`, `ctx.db.insert("linkScans", doc)`).
  - Bounded reads (`.take(30)`) and indexed lookups (`by_normalized_url`, `by_updated_at`); never call `Date.now()` inside queries.
  - Dedicated `"use node";` file (`convex/detonateActions.ts`) for Node actions calling Anchor Browser, RDAP, HTTP redirect walking, and optional OpenAI `gpt-4o-mini`.
- **Verified Anchor Browser SDK surface (`anchorbrowser@1.0.0`, inspected in `node_modules/anchorbrowser/dist/index.d.ts`):**
  - `client.setConfig({ auth: () => apiKey })`
  - `Sessions.createSession({ body: { session: { initial_url, ... } } })` → returns `id`, `cdp_url`, `live_view_url`.
  - `Sessions.goto({ path: { sessionId }, body: { url } })`
  - `Sessions.deleteSession({ path: { session_id } })` (plus a 120s Convex `ctx.scheduler.runAfter` failsafe so cloud sessions never leak).
  - `Tools.screenshotWebpage` (`/v1/tools/screenshot`) / `/v1/sessions/{sessionId}/screenshot` and `Tools.fetchWebpage` (`/v1/tools/fetch-webpage`) for cloud screenshot capture into Convex File Storage and rendered trap detection.
- **Deterministic-first scoring (2 risk labels only):** Hard URL, redirect-chain, RDAP domain-age, brand-lookalike, and page-trap checks always produce a grounded binary verdict (`safe` or `suspicious`, plus `pending` while resolving) even when `OPENAI_API_KEY` is unset; when configured, `gpt-4o-mini` polishes the plain-English summary and next steps.
- **Incremental learning cadence:** Built in 6 thin vertical slices (`Implement -> Verify -> Walkthrough -> Local Commit`).

## Task List

### Phase 1: Foundation & Forensics
- [x] Task 1: Baseline, dependencies, verified SDK types, and task plan docs
- [x] Task 2: Deterministic link forensics (`convex/lib/forensics.ts`) and unit tests

### Phase 2: Backend & Hover X-Ray
- [x] Task 3: Convex schema (`linkScans`) and instant host resolution backend (`resolveLink`)

### Checkpoint: Backend Foundation
- [x] Forensics unit tests pass, typecheck & build pass cleanly

### Phase 3: Interactive Hover UI & Cloud Sandbox
- [x] Task 4: Interactive Hover X-Ray Playground UI (Stage 1 floating host popover)
- [x] Task 5: Cursor-anchored Anchor Browser cloud sandbox window (Stage 2) and Live Feed

### Checkpoint: Full Web App End-to-End
- [x] Hover X-Ray, Remote Sandbox (`live_view_url` + stored screenshot), and Live Feed build and work cleanly

### Phase 4: Chrome Extension & Build Break Log
- [ ] Task 6: Convex HTTP API (`convex/http.ts`), Manifest V3 Chrome Extension (`/extension`), and `hackathon.md`

### Checkpoint: Complete
- [ ] All acceptance criteria met
- [ ] Ready for deployment and Build Break submission review

## Risks and Mitigations
| Risk | Impact | Mitigation |
|------|--------|------------|
| SSRF via user-submitted URLs or redirect hops | High | Validate scheme (`http:`/`https:` only) and reject private/loopback/link-local hosts on initial URL and every redirect hop in `convex/lib/forensics.ts`. |
| Leaked Anchor Browser sessions burning credits | High | Close session when user closes hover window *and* schedule a 120s `ctx.scheduler.runAfter` auto-cleanup on every session start. |
| Casual mouse movement spawning too many cloud VMs | Medium | 2-stage hover: 220ms dwell runs fast, free host/redirect resolution; Stage 2 cloud sandbox opens on click (or opt-in "Auto-Sandbox on hover" toggle). |
| Missing API keys during local testing | Medium | Deterministic forensics work with zero keys; missing `ANCHORBROWSER_API_KEY` or `OPENAI_API_KEY` degrades cleanly with actionable setup messages. |
