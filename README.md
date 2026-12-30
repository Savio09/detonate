# Detonate

**Hover any link to see where it actually resolves—or open it inside an isolated remote cloud browser right at your cursor.**

Detonate upgrades the browser's tiny bottom-left URL preview into two real-time safety layers powered by **Convex** and **Anchor Browser**:

1. **Instant Hover Link X-Ray:** Traces HTTP `3xx` redirects and HTML `<meta http-equiv="refresh">` bounces server-side (up to 6 hops with SSRF protection on every hop), resolves DNS IPv4 addresses, queries RDAP domain registration age, and scores links deterministically as **Safe** or **Suspicious**.
2. **Cursor-Anchored Remote Cloud Sandbox:** Expands the hover popover into an isolated **Anchor Browser** cloud computer (`live_view_url`) so your own machine never touches suspicious links—saving a full-width scrollable cloud snapshot into **Convex File Storage** and scanning rendered HTML for credential, card, urgency, and external-form traps.

Includes both a live interactive **Web Workspace** (`Inbox`, `Web Feed`, `Add Link`, `History`, `Extension`) and a companion **Manifest V3 Chrome Extension** (`extension/`) that brings the same Shadow DOM hover overlay to any website (including Gmail, GitHub, Reddit, and X).

---

## Live Demo

Try it live at **[detonate-sepia.vercel.app](https://detonate-sepia.vercel.app)** · [Privacy Policy](https://detonate-sepia.vercel.app/privacy.html)

![Detonate hover link X-Ray and remote cloud sandbox demo](./docs/detonate-demo.gif)

[Watch full-resolution MP4 demo (1280×800)](./docs/detonate-demo.mp4)

---

## Stack & Architecture

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS
- **Backend:** [Convex](https://www.convex.dev) (`convex/schema.ts`, `convex/scans.ts`, `convex/detonateActions.ts`, `convex/http.ts`, `convex/lib/forensics.ts`)
  - `linkScans` table with `by_normalized_url` (10-minute cache) and `by_updated_at` indexes
  - `"use node"` actions for manual redirect walking, DNS resolution, RDAP lookups, Anchor Browser orchestration, and optional OpenAI `gpt-4o-mini` plain-English summaries
  - 120-second `ctx.scheduler.runAfter` leak-proof sandbox cleanup + Convex File Storage for snapshots
  - CORS-enabled HTTP Actions (`/api/resolve`, `/api/scan`, `/api/sandbox/start`, `/api/sandbox/close`)
- **Cloud Sandbox:** [Anchor Browser](https://anchorbrowser.io) (`api.anchorbrowser.io/v1/sessions`, `/v1/tools/screenshot`, `/v1/tools/fetch/webpage`)
- **Extension:** Manifest V3 Shadow DOM overlay + background service worker (`extension/`)

---

## Local Development

```bash
npm install
npx convex dev
```

Set your Anchor Browser API key (and optional OpenAI key) in Convex:

```bash
npx convex env set ANCHORBROWSER_API_KEY <your-anchorbrowser-key>
# Optional: plain-English summary polish
npx convex env set OPENAI_API_KEY <your-openai-key>
```

Start the frontend:

```bash
npm run dev
```

### Load the Chrome Extension locally

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` directory.
3. Hover any link on Gmail, X, Reddit, or GitHub—the extension defaults to Detonate's production backend (`https://fiery-leopard-329.convex.site`) out of the box, or open the Detonate popup to point it at your own local/self-hosted Convex HTTP Site URL.

To package a clean Chrome Web Store release zip and generate `1280×800` / `440×280` store assets:

```bash
npm run build:extension
```

---

## Verification & Shift-Left Audits

```bash
# Deterministic URL/SSRF/forensics unit tests
node --test tests/forensics.test.ts

# Typecheck & production build
npm run build

# Playwright browser UI & snapshot modal audit (1440px, 768px, 390px)
npm run verify:ui

# Live unpacked Chrome extension end-to-end audit
npm run verify:ext
```

See [LOGBOOK.md](./LOGBOOK.md) for engineering trade-offs (redirect hop limits, SSRF guards, bundle-size optimization, and shift-left browser audits).
