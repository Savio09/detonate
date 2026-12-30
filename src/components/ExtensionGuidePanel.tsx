import { useState } from "react";
import { Check, Copy, ExternalLink, Puzzle, ShieldCheck } from "lucide-react";

const CHROME_STORE_URL = (
  (import.meta.env.VITE_CHROME_STORE_URL as string | undefined) ?? ""
).trim();

const GITHUB_EXTENSION_URL =
  "https://github.com/Savio09/detonate/tree/master/extension";

function deriveConvexSiteUrl(): string {
  const cloudUrl = (import.meta.env.VITE_CONVEX_URL as string | undefined) ?? "";
  if (!cloudUrl) return "";
  if (/^http:\/\/(127\.0\.0\.1|localhost):3210\/?$/i.test(cloudUrl)) {
    return cloudUrl.replace(":3210", ":3211").replace(/\/+$/, "");
  }
  return cloudUrl.replace(/\.convex\.cloud\/?$/i, ".convex.site").replace(/\/+$/, "");
}

export function ExtensionGuidePanel() {
  const siteUrl = deriveConvexSiteUrl();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!siteUrl) return;
    try {
      await navigator.clipboard.writeText(siteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="flex-1 p-5 sm:p-6 pb-16 space-y-5">
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-700">
          <Puzzle className="h-4 w-4" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-zinc-950">
            Use Detonate on any website (including Gmail)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">
            The companion Manifest V3 extension injects an isolated Shadow DOM
            hover popover on any webpage, proxies API calls through a background
            service worker, and works out of the box with Detonate&apos;s cloud
            backend.
          </p>
        </div>
      </div>

      {/* Primary Chrome Web Store Install CTA */}
      <div className="rounded-md border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Chrome Extension (Manifest V3)
          </span>
          {!CHROME_STORE_URL && (
            <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
              Chrome Web Store submission in review
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={CHROME_STORE_URL || GITHUB_EXTENSION_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
          >
            <Puzzle className="h-3.5 w-3.5" />
            {CHROME_STORE_URL
              ? "Add to Chrome — Chrome Web Store"
              : "Get Extension on GitHub (Unpacked)"}
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/privacy.html"
            className="text-xs font-medium text-zinc-600 hover:text-zinc-950 underline underline-offset-2"
          >
            Privacy Policy
          </a>
        </div>
      </div>

      {/* Optional Self-Hosted Convex Site URL box */}
      <div className="rounded-md border border-zinc-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Default Convex HTTP Site URL (Optional Override)
          </span>
          {siteUrl && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:text-zinc-950 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy URL
                </>
              )}
            </button>
          )}
        </div>
        <p className="mt-1.5 break-all font-mono text-xs text-zinc-900">
          {siteUrl || "https://fiery-leopard-329.convex.site"}
        </p>
      </div>

      {/* 3-Step Load Unpacked Guide */}
      <ol className="space-y-2.5 text-xs text-zinc-700">
        <li className="flex items-start gap-2.5">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-950 font-mono text-[10px] font-semibold text-white">
            1
          </span>
          <span>
            Open{" "}
            <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[11px]">
              chrome://extensions
            </code>{" "}
            in Chrome and enable <strong>Developer mode</strong>.
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-950 font-mono text-[10px] font-semibold text-white">
            2
          </span>
          <span>
            Click <strong>Load unpacked</strong> and select the{" "}
            <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[11px]">
              extension/
            </code>{" "}
            directory from the repository.
          </span>
        </li>
        <li className="flex items-start gap-2.5">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-950 font-mono text-[10px] font-semibold text-white">
            3
          </span>
          <span>
            Hover any link on Gmail, X, Reddit, or GitHub to inspect its true
            destination or launch a remote Anchor Browser sandbox (no manual
            server setup needed).
          </span>
        </li>
      </ol>

      {/* Endpoints summary */}
      <div className="border-t border-zinc-100 pt-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Convex HTTP Endpoints
        </h3>
        <ul className="mt-2 space-y-1 font-mono text-[11px] text-zinc-600">
          <li>POST /api/resolve — trace redirects, DNS &amp; RDAP</li>
          <li>GET /api/scan?id=&lt;scanId&gt; — fetch live scan &amp; snapshot URL</li>
          <li>POST /api/sandbox/start — launch isolated Anchor Browser session</li>
          <li>POST /api/sandbox/close — terminate remote session immediately</li>
        </ul>
      </div>
    </div>
  );
}
