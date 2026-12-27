import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import {
  ArrowUpRight,
  Link2,
  Plus,
  Shield,
  Sparkles,
} from "lucide-react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  PLAYGROUND_CARDS,
  cleanPastedUrl,
  type PlaygroundLink,
} from "./data/playgroundLinks";
import {
  HoverDetonateOverlay,
  type HoverTarget,
} from "./components/HoverDetonateOverlay";

const HOVER_DWELL_MS = 220;
const CLOSE_GRACE_MS = 180;

export default function App() {
  const requestResolve = useMutation(api.scans.requestResolve);

  const [modifierOnly, setModifierOnly] = useState(false);
  const [activeTarget, setActiveTarget] = useState<HoverTarget | null>(null);
  const [activeScanId, setActiveScanId] = useState<Id<"linkScans"> | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);

  const [showAddLink, setShowAddLink] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState("");
  const [customLinks, setCustomLinks] = useState<PlaygroundLink[]>([]);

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

  const handleLinkMouseEnter = useCallback(
    (
      event: React.MouseEvent<HTMLAnchorElement>,
      url: string,
      label: string | undefined,
      source: "playground" | "custom",
    ) => {
      if (modifierOnly && !event.altKey) {
        return;
      }

      clearTimers();
      const targetEl = event.currentTarget;
      const delay = modifierOnly ? 0 : HOVER_DWELL_MS;

      dwellTimerRef.current = window.setTimeout(() => {
        openForElement(targetEl, url, label, source);
      }, delay);
    },
    [clearTimers, modifierOnly, openForElement],
  );

  const handleLinkMouseLeave = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    closeTimerRef.current = window.setTimeout(() => {
      setActiveTarget(null);
      setActiveScanId(null);
      setClientError(null);
      activeUrlRef.current = null;
    }, CLOSE_GRACE_MS);
  }, []);

  const handleOverlayMouseEnter = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const handleOverlayMouseLeave = useCallback(() => {
    closeTimerRef.current = window.setTimeout(() => {
      setActiveTarget(null);
      setActiveScanId(null);
      setClientError(null);
      activeUrlRef.current = null;
    }, CLOSE_GRACE_MS);
  }, []);

  const handleCloseOverlay = useCallback(() => {
    clearTimers();
    setActiveTarget(null);
    setActiveScanId(null);
    setClientError(null);
    activeUrlRef.current = null;
  }, [clearTimers]);

  const handleAddCustomLink = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = cleanPastedUrl(customUrlInput);
    if (!cleaned) return;

    let label = cleaned;
    try {
      const parsed = new URL(cleaned);
      label = `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname}`;
    } catch {
      // Keep raw string so the user can still hover and see the validation block
    }

    setCustomLinks((prev) => [
      {
        id: `custom-${Date.now()}`,
        label,
        context: "Custom link — hover to inspect",
        url: cleaned,
        tag: "Custom",
      },
      ...prev,
    ]);
    setCustomUrlInput("");
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-slate-900">
                  Detonate
                </span>
                <span className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-medium text-stone-600">
                  Stage 1 · Hover X-Ray
                </span>
              </div>
            </div>
          </div>

          {/* Hover trigger mode toggle (inspired by Rio's modifier-gated links) */}
          <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setModifierOnly(false)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                !modifierOnly
                  ? "bg-slate-900 text-white"
                  : "text-stone-600 hover:text-slate-900"
              }`}
            >
              Auto-hover
            </button>
            <button
              type="button"
              onClick={() => setModifierOnly(true)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                modifierOnly
                  ? "bg-slate-900 text-white"
                  : "text-stone-600 hover:text-slate-900"
              }`}
            >
              Hold Option/Alt
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {/* Hero */}
        <section className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-600">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            Replaces the tiny bottom-left URL preview
          </p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Hover any link to see where it{" "}
            <span className="underline decoration-amber-400/80 decoration-2 underline-offset-4">
              actually
            </span>{" "}
            resolves.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-stone-600 sm:text-base">
            Shortened URLs and redirect chains hide their real destination until
            you click. Move your cursor over any link below—Detonate traces HTTP
            redirects, checks DNS &amp; domain age on Convex, and scores it as{" "}
            <span className="font-medium text-emerald-700">Safe</span> or{" "}
            <span className="font-medium text-amber-700">Suspicious</span> right
            beside your cursor.
          </p>
          {modifierOnly && (
            <p className="mt-2 text-xs font-medium text-amber-700">
              Modifier mode active: hold <kbd className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[11px]">Option / Alt</kbd> while hovering a link.
            </p>
          )}
        </section>

        {/* Interactive Hover Playground Grid */}
        <section className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PLAYGROUND_CARDS.map((card) => (
            <div
              key={card.id}
              className="flex flex-col rounded-xl border border-stone-200/90 bg-white p-5 shadow-sm"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                {card.eyebrow}
              </p>
              <h2 className="mt-1 text-base font-semibold text-slate-900">
                {card.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                {card.description}
              </p>

              <div className="mt-4 space-y-2.5 flex-1">
                {card.links.map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    onClick={(e) => {
                      e.preventDefault();
                      clearTimers();
                      openForElement(e.currentTarget, item.url, item.label, "playground");
                    }}
                    onMouseEnter={(e) =>
                      handleLinkMouseEnter(e, item.url, item.label, "playground")
                    }
                    onMouseLeave={handleLinkMouseLeave}
                    className="group block rounded-lg border border-stone-200/80 bg-stone-50/60 p-3 transition-all hover:border-slate-400 hover:bg-white hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 group-hover:text-slate-950 underline decoration-stone-300 group-hover:decoration-slate-900 underline-offset-2">
                        {item.label}
                      </span>
                      <span className="shrink-0 rounded-md border border-stone-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-500">
                        {item.tag}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-500">
                      {item.context}
                    </p>
                    <p className="mt-1 truncate font-mono text-[10px] text-stone-400">
                      {item.url}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </section>

        {/* Quiet optional "+ Add a link to hover" section */}
        <section className="mt-8 rounded-xl border border-dashed border-stone-300 bg-white/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-stone-600">
              <Link2 className="h-4 w-4 text-stone-400" />
              <span>Want to hover-test your own link right here?</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAddLink((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-stone-50 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              {showAddLink ? "Hide" : "Add a link to hover"}
            </button>
          </div>

          {showAddLink && (
            <form
              onSubmit={handleAddCustomLink}
              className="mt-3 flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={customUrlInput}
                onChange={(e) => setCustomUrlInput(e.target.value)}
                placeholder="https://example.com or bit.ly/..."
                className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-stone-400 focus:border-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
              >
                Add hoverable link
              </button>
            </form>
          )}

          {customLinks.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {customLinks.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  onClick={(e) => {
                    e.preventDefault();
                    clearTimers();
                    openForElement(e.currentTarget, item.url, item.label, "custom");
                  }}
                  onMouseEnter={(e) =>
                    handleLinkMouseEnter(e, item.url, item.label, "custom")
                  }
                  onMouseLeave={handleLinkMouseLeave}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 hover:border-slate-400 hover:shadow-sm transition-all"
                >
                  <span className="max-w-[260px] truncate">{item.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-stone-400" />
                </a>
              ))}
            </div>
          )}
        </section>
      </main>

      <HoverDetonateOverlay
        target={activeTarget}
        scanId={activeScanId}
        clientError={clientError}
        onClose={handleCloseOverlay}
        onMouseEnterCard={handleOverlayMouseEnter}
        onMouseLeaveCard={handleOverlayMouseLeave}
        onForceRefresh={(url) => void triggerResolve(url, "playground", true)}
      />
    </div>
  );
}
