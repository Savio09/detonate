# Detonate Chrome Extension (Manifest V3)

Brings Detonate's Hover Link X-Ray and Cursor-Anchored Cloud Sandbox to any website (including Gmail, X, Reddit, and GitHub) using an isolated Shadow DOM overlay and a Manifest V3 background service worker.

## Load Unpacked in Chrome (3 steps)

1. Open `chrome://extensions` in Chrome and toggle **Developer mode** on (top right).
2. Click **Load unpacked** and select this `extension/` folder.
3. Click the **Detonate** extension icon in your toolbar, paste your Convex Site URL (`https://<your-deployment>.convex.site`), and click **Save settings**.

Hover over any `http://` or `https://` link on any webpage to trace its real destination host—or click **Open Remote Sandbox** to inspect the page on an isolated Anchor Browser cloud computer.
