import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import {
  ArrowUpRight,
  Clock,
  Globe,
  Inbox,
  Plus,
  Puzzle,
} from "lucide-react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  WEB_FEED_LINKS,
  cleanPastedUrl,
  type FeedLinkItem,
} from "./data/playgroundLinks";
import {
  HoverDetonateOverlay,
  type HoverTarget,
} from "./components/HoverDetonateOverlay";
import { InspectorPanel } from "./components/InspectorPanel";
import { LiveFeedPanel } from "./components/LiveFeedPanel";
import { ExtensionGuidePanel } from "./components/ExtensionGuidePanel";
import { DetonateLogo } from "./components/DetonateLogo";

const HOVER_DWELL_MS = 220;
const CLOSE_GRACE_MS = 180;
const CHROME_STORE_URL = (
  (import.meta.env.VITE_CHROME_STORE_URL as string | undefined) ?? ""
).trim();

type WorkspaceTab = "inbox" | "feed" | "custom" | "history" | "extension";

export default function App() {
  const requestResolve = useMutation(api.scans.requestResolve);
  const requestSandbox = useMutation(api.scans.requestSandbox);
  const requestCloseSandbox = useMutation(api.scans.requestCloseSandbox);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("inbox");
  const [modifierOnly, setModifierOnly] = useState(false);

  const [hoveredRawUrl, setHoveredRawUrl] = useState<string | null>(null);
  const [activeTarget, setActiveTarget] = useState<HoverTarget | null>(null);
  const [activeScanId, setActiveScanId] = useState<Id<"linkScans"> | null>(null);
  const [inspectedUrl, setInspectedUrl] = useState<string | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [sandboxRequested, setSandboxRequested] = useState(false);

  const [customUrlInput, setCustomUrlInput] = useState("");
  const [customLinks, setCustomLinks] = useState<FeedLinkItem[]>([]);

  const dwellTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  const clearTimers = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const triggerResolve = useCallback(
    async (
      url: string,
      source: "playground" | "custom",
      forceRefresh = false,
    ) => {
      activeUrlRef.current = url;
      setInspectedUrl(url);
      setClientError(null);
      if (forceRefresh) {
        setActiveScanId(null);
      }

      try {
        const result = await requestResolve({ url, source, forceRefresh });
        if (activeUrlRef.current === url) {
          setActiveScanId(result.scanId);
        }
      } catch (err) {
        if (activeUrlRef.current === url) {
          setActiveScanId(null);
          setClientError(
            err instanceof Error ? err.message : "Could not inspect this URL.",
          );
        }
      }
    },
    [requestResolve],
  );

  const openForElement = useCallback(
    (
      el: HTMLElement,
      url: string,
      label: string | undefined,
      source: "playground" | "custom",
    ) => {
      const domRect = el.getBoundingClientRect();
      setSandboxRequested(false);
      setActiveTarget({
        url,
        label,
        rect: {
          left: domRect.left,
          top: domRect.top,
          right: domRect.right,
          bottom: domRect.bottom,
          width: domRect.width,
          height: domRect.height,
        },
      });
      void triggerResolve(url, source, false);
    },
    [triggerResolve],
  );

  const bindLink = (
    url: string,
    label: string,
    source: "playground" | "custom" = "playground",
  ) => ({
    href: url,
    onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      clearTimers();
      setHoveredRawUrl(url);
      openForElement(e.currentTarget, url, label, source);
    },
    onMouseEnter: (e: React.MouseEvent<HTMLAnchorElement>) => {
      setHoveredRawUrl(url);
      if (modifierOnly && !e.altKey) return;
      clearTimers();
      const targetEl = e.currentTarget;
      const delay = modifierOnly ? 0 : HOVER_DWELL_MS;
      dwellTimerRef.current = window.setTimeout(() => {
        openForElement(targetEl, url, label, source);
      }, delay);
    },
    onMouseLeave: () => {
      setHoveredRawUrl(null);
      if (dwellTimerRef.current !== null) {
        window.clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
      if (!sandboxRequested) {
        closeTimerRef.current = window.setTimeout(() => {
          setActiveTarget(null);
        }, CLOSE_GRACE_MS);
      }
    },
    onFocus: (e: React.FocusEvent<HTMLAnchorElement>) => {
      setHoveredRawUrl(url);
      clearTimers();
      openForElement(e.currentTarget, url, label, source);
    },
  });

  const handleOverlayMouseEnter = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const handleOverlayMouseLeave = useCallback(() => {
    if (sandboxRequested) return;
    closeTimerRef.current = window.setTimeout(() => {
      setActiveTarget(null);
    }, CLOSE_GRACE_MS);
  }, [sandboxRequested]);

  const handleOpenSandbox = useCallback(
    (scanId: Id<"linkScans">) => {
      clearTimers();
      setSandboxRequested(true);
      void requestSandbox({ scanId });
    },
    [clearTimers, requestSandbox],
  );

  const handleCloseSandbox = useCallback(
    (scanId: Id<"linkScans">) => {
      setSandboxRequested(false);
      void requestCloseSandbox({ scanId });
    },
    [requestCloseSandbox],
  );

  const handleCloseOverlay = useCallback(() => {
    clearTimers();
    if (sandboxRequested && activeScanId) {
      void requestCloseSandbox({ scanId: activeScanId });
    }
    setSandboxRequested(false);
    setActiveTarget(null);
    setHoveredRawUrl(null);
  }, [clearTimers, sandboxRequested, activeScanId, requestCloseSandbox]);

  const handleAddCustomLink = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = cleanPastedUrl(customUrlInput);
    if (!cleaned) return;

    let displayHost = cleaned;
    try {
      displayHost = new URL(cleaned).hostname;
    } catch {
      // Allow hovering invalid/blocked strings so SSRF guard is testable
    }

    setCustomLinks((prev) => [
      {
        id: `custom-${Date.now()}`,
        title: cleaned,
        meta: "custom link · hover to trace",
        url: cleaned,
        displayHost,
      },
      ...prev,
    ]);
    setCustomUrlInput("");
  };

  const inlineLinkClass =
    "font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:bg-blue-50 hover:decoration-blue-700 rounded-sm px-0.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/40";

  return (
    <div
      className="min-h-screen bg-background text-foreground"
      data-detonate-native="true"
    >
      {/* Compact Single-Row App Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-zinc-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="m-0 flex items-center min-w-0 leading-none">
              <DetonateLogo />
            </h1>
            <span className="hidden sm:inline text-xs text-zinc-400">/</span>
            <span className="hidden sm:inline text-xs text-zinc-500 truncate">
              Hover Link Host X-Ray &amp; Cloud Sandbox
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {CHROME_STORE_URL ? (
              <a
                href={CHROME_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="header-extension-cta"
                title="Install Detonate from the Chrome Web Store"
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <Puzzle className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Chrome Extension</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab("extension")}
                data-testid="header-extension-cta"
                title="Install the Detonate Chrome Extension"
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <Puzzle className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Get Extension</span>
              </button>
            )}

            <div
              role="group"
              aria-label="Hover trigger mode"
              className="flex shrink-0 items-center rounded-md border border-zinc-200 bg-zinc-100/80 p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setModifierOnly(false)}
                className={`whitespace-nowrap rounded px-2.5 py-1 font-medium transition-colors ${
                  !modifierOnly
                    ? "bg-white text-zinc-950 shadow-sm"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                Hover
              </button>
              <button
                type="button"
                onClick={() => setModifierOnly(true)}
                className={`whitespace-nowrap rounded px-2.5 py-1 font-medium transition-colors ${
                  modifierOnly
                    ? "bg-white text-zinc-950 shadow-sm"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                ⌥ Hover
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content-First Asymmetric Workspace */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start">
          {/* Left Pane: Simulated Browser Window */}
          <section
            aria-label="Interactive link workspace"
            className="relative flex flex-col rounded-lg border border-zinc-200 bg-white shadow-sm overflow-hidden min-h-[480px]"
          >
            {/* Browser Chrome */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="hidden sm:flex items-center gap-1.5"
                  aria-hidden="true"
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
                </div>

                <nav
                  aria-label="Workspace views"
                  className="flex flex-wrap items-center gap-1 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setActiveTab("inbox")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      activeTab === "inbox"
                        ? "bg-white text-zinc-950 border border-zinc-200 shadow-sm"
                        : "text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    <Inbox className="h-3.5 w-3.5" />
                    Inbox
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("feed")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      activeTab === "feed"
                        ? "bg-white text-zinc-950 border border-zinc-200 shadow-sm"
                        : "text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Web Feed
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("custom")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      activeTab === "custom"
                        ? "bg-white text-zinc-950 border border-zinc-200 shadow-sm"
                        : "text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("history")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      activeTab === "history"
                        ? "bg-white text-zinc-950 border border-zinc-200 shadow-sm"
                        : "text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    History
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("extension")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      activeTab === "extension"
                        ? "bg-white text-zinc-950 border border-zinc-200 shadow-sm"
                        : "text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    <Puzzle className="h-3.5 w-3.5" />
                    Extension
                  </button>
                </nav>
              </div>

              <span className="hidden md:inline font-mono text-[11px] text-zinc-400">
                {activeTab === "inbox"
                  ? "mail.example/inbox/8841"
                  : activeTab === "feed"
                    ? "web.example/links"
                    : activeTab === "history"
                      ? "detonate/live-feed"
                      : activeTab === "extension"
                        ? "chrome://extensions"
                        : "detonate/custom"}
              </span>
            </div>

            {/* Tab 1: Realistic Email Message */}
            {activeTab === "inbox" && (
              <article className="flex-1 p-5 sm:p-6 pb-12">
                <div className="border-b border-zinc-100 pb-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-zinc-950">
                      Delivery notice &amp; December account links
                    </h2>
                    <time className="text-xs text-zinc-400">
                      Today, 10:14 AM
                    </time>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                    <span>
                      From:{" "}
                      <strong className="font-medium text-zinc-800">
                        Dispatch &amp; Billing Desk
                      </strong>
                    </span>
                    <span>To: You</span>
                  </div>
                </div>

                <div className="mt-5 space-y-4 text-sm leading-relaxed text-zinc-700">
                  <p>Hi there,</p>
                  <p>
                    Your parcel #8841 is awaiting address confirmation. Before
                    clicking, hover over{" "}
                    <a
                      {...bindLink(
                        "https://httpbingo.org/redirect/2",
                        "track your delivery window",
                      )}
                      className={inlineLinkClass}
                    >
                      track your delivery window
                    </a>{" "}
                    to see how a 2-hop redirect hides behind an ordinary link,
                    or inspect this{" "}
                    <a
                      {...bindLink(
                        "https://httpbingo.org/redirect-to?url=https%3A%2F%2Fexample.com",
                        "partner shipping voucher",
                      )}
                      className={inlineLinkClass}
                    >
                      partner shipping voucher
                    </a>{" "}
                    that switches destination hosts mid-flight.
                  </p>
                  <p>
                    You can also compare an unencrypted{" "}
                    <a
                      {...bindLink("http://neverssl.com", "legacy billing portal")}
                      className={inlineLinkClass}
                    >
                      legacy billing portal
                    </a>{" "}
                    against an official{" "}
                    <a
                      {...bindLink(
                        "https://stripe.com/payments",
                        "Stripe payout statement",
                      )}
                      className={inlineLinkClass}
                    >
                      Stripe payout statement
                    </a>{" "}
                    or{" "}
                    <a
                      {...bindLink("https://www.usps.com", "USPS tracking page")}
                      className={inlineLinkClass}
                    >
                      USPS tracking page
                    </a>
                    .
                  </p>
                  <p className="text-xs text-zinc-500 pt-2">
                    {modifierOnly
                      ? "Tip: Hold Option / Alt while hovering any link above, then click Open Remote Sandbox to preview it on a remote computer."
                      : "Tip: Hover any blue link above to trace its host, then click Open Remote Sandbox to preview the page on an isolated cloud computer."}
                  </p>
                </div>
              </article>
            )}

            {/* Tab 2: Clean Web Feed List */}
            {activeTab === "feed" && (
              <div className="flex-1 divide-y divide-zinc-100 pb-10">
                {WEB_FEED_LINKS.map((item, index) => (
                  <div
                    key={item.id}
                    className="flex items-baseline gap-3 px-5 py-3.5 hover:bg-zinc-50/70 transition-colors"
                  >
                    <span className="w-5 shrink-0 font-mono text-xs text-zinc-400">
                      {index + 1}.
                    </span>
                    <div className="min-w-0 flex-1">
                      <a
                        {...bindLink(item.url, item.title)}
                        className="text-sm font-medium text-zinc-900 hover:text-blue-700 hover:underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-blue-500/40 rounded-sm"
                      >
                        {item.title}
                      </a>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        <span className="font-mono text-[11px] text-zinc-400">
                          ({item.displayHost})
                        </span>
                        <span>·</span>
                        <span>{item.meta}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tab 3: Custom Link Drop */}
            {activeTab === "custom" && (
              <div className="flex-1 p-5 sm:p-6 pb-12">
                <h2 className="text-sm font-semibold text-zinc-950">
                  Add a link to hover-test
                </h2>
                <p className="mt-1 text-xs text-zinc-600">
                  Drop any URL below to turn it into a hoverable link in this
                  workspace (including private IPs like{" "}
                  <code className="font-mono text-[11px]">http://127.0.0.1</code>{" "}
                  to test our SSRF block).
                </p>

                <form
                  onSubmit={handleAddCustomLink}
                  className="mt-4 flex flex-col gap-2 sm:flex-row"
                >
                  <label htmlFor="custom-url-input" className="sr-only">
                    URL to test
                  </label>
                  <input
                    id="custom-url-input"
                    type="text"
                    value={customUrlInput}
                    onChange={(e) => setCustomUrlInput(e.target.value)}
                    placeholder="https://bit.ly/... or https://example.com"
                    className="flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
                  >
                    Add to list
                  </button>
                </form>

                {customLinks.length === 0 ? (
                  <p className="mt-6 text-xs text-zinc-400">
                    No custom links added yet.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-zinc-100 rounded-md border border-zinc-200">
                    {customLinks.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-2.5"
                      >
                        <a
                          {...bindLink(item.url, item.title, "custom")}
                          className="truncate font-mono text-xs font-medium text-blue-700 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-500/40 rounded-sm"
                        >
                          {item.url}
                        </a>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Tab 4: Live Convex Scan History */}
            {activeTab === "history" && (
              <LiveFeedPanel
                selectedScanId={activeScanId}
                onSelectScan={(scanId, url) => {
                  setClientError(null);
                  setActiveScanId(scanId);
                  setInspectedUrl(url);
                }}
              />
            )}

            {/* Tab 5: Chrome Extension Setup */}
            {activeTab === "extension" && <ExtensionGuidePanel />}

            {/* Simulated Browser Bottom-Left URL Status Bar */}
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 flex items-center justify-between border-t border-zinc-100 bg-zinc-50/90 px-3 py-1.5 text-[11px] text-zinc-400">
              <span className="truncate font-mono">
                {hoveredRawUrl
                  ? `Browser status bar: ${hoveredRawUrl}`
                  : "Browser status bar: hover a link above"}
              </span>
            </div>
          </section>

          {/* Right Pane: Persistent Live Host Inspector */}
          <InspectorPanel
            scanId={activeScanId}
            url={inspectedUrl}
            clientError={clientError}
            onForceRefresh={(url) => void triggerResolve(url, "playground", true)}
            onOpenSandbox={handleOpenSandbox}
            onCloseSandbox={handleCloseSandbox}
          />
        </div>
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-8 pt-2 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
        <span>Detonate · Hover link destination X-Ray &amp; Anchor Browser cloud sandbox</span>
        <div className="flex items-center gap-4">
          {CHROME_STORE_URL ? (
            <a
              href={CHROME_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 transition-colors"
            >
              Chrome Web Store
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab("extension")}
              className="hover:text-zinc-950 transition-colors"
            >
              Chrome Extension
            </button>
          )}
          <a href="/privacy.html" className="hover:text-zinc-950 transition-colors">
            Privacy Policy
          </a>
          <a
            href="https://github.com/Savio09/detonate"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-zinc-950 transition-colors"
          >
            GitHub
          </a>
        </div>
      </footer>

      <HoverDetonateOverlay
        target={activeTarget}
        scanId={activeScanId}
        clientError={clientError}
        sandboxRequested={sandboxRequested}
        onClose={handleCloseOverlay}
        onMouseEnterCard={handleOverlayMouseEnter}
        onMouseLeaveCard={handleOverlayMouseLeave}
        onForceRefresh={(url) => void triggerResolve(url, "playground", true)}
        onOpenSandbox={handleOpenSandbox}
        onCloseSandbox={handleCloseSandbox}
      />
    </div>
  );
}
