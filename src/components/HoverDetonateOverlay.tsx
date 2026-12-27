import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Loader2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

export interface HoverTarget {
  url: string;
  label?: string;
  rect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
}

interface HoverDetonateOverlayProps {
  target: HoverTarget | null;
  scanId: Id<"linkScans"> | null;
  clientError: string | null;
  onClose: () => void;
  onMouseEnterCard: () => void;
  onMouseLeaveCard: () => void;
  onForceRefresh: (url: string) => void;
}

const CARD_WIDTH = 392;
const ESTIMATED_HEIGHT = 360;
const VIEWPORT_PADDING = 16;

function formatDomainAge(days?: number): string {
  if (typeof days !== "number") return "Age unavailable";
  if (days >= 365) {
    const years = Math.floor(days / 365);
    return `${years}+ yr${years === 1 ? "" : "s"} old`;
  }
  return `${days}d old`;
}

function getSafeHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return url;
  }
}

export function HoverDetonateOverlay({
  target,
  scanId,
  clientError,
  onClose,
  onMouseEnterCard,
  onMouseLeaveCard,
  onForceRefresh,
}: HoverDetonateOverlayProps) {
  const [showChain, setShowChain] = useState(false);

  const scan = useQuery(api.scans.getById, scanId ? { scanId } : "skip");

  useEffect(() => {
    setShowChain(false);
  }, [target?.url]);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, onClose]);

  const position = useMemo(() => {
    if (!target || typeof window === "undefined") {
      return { left: VIEWPORT_PADDING, top: VIEWPORT_PADDING };
    }

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(CARD_WIDTH, viewportWidth - VIEWPORT_PADDING * 2);

    let left = target.rect.left;
    if (left + width > viewportWidth - VIEWPORT_PADDING) {
      left = viewportWidth - width - VIEWPORT_PADDING;
    }
    left = Math.max(VIEWPORT_PADDING, left);

    const spaceBelow = viewportHeight - target.rect.bottom;
    const shouldFlipUp =
      spaceBelow < ESTIMATED_HEIGHT && target.rect.top > spaceBelow;

    let top = shouldFlipUp
      ? target.rect.top - ESTIMATED_HEIGHT - 10
      : target.rect.bottom + 10;

    top = Math.max(
      VIEWPORT_PADDING,
      Math.min(top, viewportHeight - Math.min(ESTIMATED_HEIGHT, viewportHeight - VIEWPORT_PADDING * 2) - VIEWPORT_PADDING),
    );

    return { left, top, width };
  }, [target]);

  if (!target) return null;

  const isResolving =
    !clientError && (!scan || scan.resolveStatus === "resolving");
  const originalHost = scan?.originalHost ?? getSafeHost(target.url);
  const finalHost = scan?.finalHost ?? originalHost;
  const hostChanged = Boolean(scan?.finalHost && scan.finalHost !== originalHost);
  const verdict = scan?.verdict ?? "pending";

  const badgeStyle =
    clientError || verdict === "suspicious"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : verdict === "safe"
        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
        : "bg-stone-100 text-stone-700 border-stone-200";

  return (
    <div
      role="dialog"
      aria-label="Detonate link host inspection"
      onMouseEnter={onMouseEnterCard}
      onMouseLeave={onMouseLeaveCard}
      style={{
        position: "fixed",
        left: `${position.left}px`,
        top: `${position.top}px`,
        width: `${position.width ?? CARD_WIDTH}px`,
        zIndex: 60,
      }}
      className="rounded-xl border border-stone-200/90 bg-white shadow-[0_18px_48px_-12px_rgba(15,23,42,0.22)] text-slate-900 overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight ${badgeStyle}`}
          >
            {isResolving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Tracing host...
              </>
            ) : clientError || verdict === "suspicious" ? (
              <>
                <AlertTriangle className="h-3.5 w-3.5" />
                Suspicious
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5" />
                Safe
              </>
            )}
          </span>
          {!isResolving && !clientError && scan && (
            <span className="text-[11px] font-mono text-stone-500">
              score {scan.riskScore}/100
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!clientError && (
            <button
              type="button"
              onClick={() => onForceRefresh(target.url)}
              title="Re-resolve link"
              className="rounded-md p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            className="rounded-md p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3.5 space-y-3">
        {clientError ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            <p className="font-semibold">Blocked before network request</p>
            <p className="mt-1 text-amber-800">{clientError}</p>
          </div>
        ) : (
          <>
            {/* Host reveal — upgrades the bottom-left browser URL clip */}
            <div
              className={`rounded-lg border p-2.5 ${
                hostChanged
                  ? "border-amber-200 bg-amber-50/50"
                  : "border-stone-200 bg-stone-50/70"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-stone-500">
                <span>{hostChanged ? "Destination host changed" : "Resolves to host"}</span>
                {scan && (
                  <span>
                    {scan.hopCount === 0
                      ? "Direct"
                      : `${scan.hopCount} hop${scan.hopCount === 1 ? "" : "s"}`}
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                {hostChanged && (
                  <>
                    <span className="truncate max-w-[140px] text-stone-400 line-through">
                      {originalHost}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  </>
                )}
                <span className="font-semibold text-slate-900 break-all">
                  {finalHost}
                </span>
              </div>

              {scan?.pageTitle && (
                <p className="mt-1 truncate text-[11px] text-stone-500">
                  Page title: {scan.pageTitle}
                </p>
              )}
            </div>

            {/* Technical metadata chips */}
            {!isResolving && scan && (
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-stone-600">
                  <Globe className="h-3 w-3 text-stone-400" />
                  {formatDomainAge(scan.domainAgeDays)}
                </span>
                {scan.httpStatus && (
                  <span className="rounded-md border border-stone-200 bg-white px-2 py-0.5 font-mono text-stone-600">
                    HTTP {scan.httpStatus}
                  </span>
                )}
                {scan.resolvedIps && scan.resolvedIps.length > 0 && (
                  <span className="rounded-md border border-stone-200 bg-white px-2 py-0.5 font-mono text-stone-600">
                    IP {scan.resolvedIps[0]}
                  </span>
                )}
                {!scan.isHttps && (
                  <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                    Unencrypted HTTP
                  </span>
                )}
              </div>
            )}

            {/* Plain-English summary */}
            {isResolving ? (
              <div className="space-y-1.5 py-1">
                <div className="h-3 w-4/5 rounded bg-stone-100 animate-pulse" />
                <div className="h-3 w-3/5 rounded bg-stone-100 animate-pulse" />
              </div>
            ) : (
              scan?.summary && (
                <p className="text-xs leading-relaxed text-slate-700">
                  {scan.summary}
                </p>
              )
            )}

            {/* Key forensic signals */}
            {!isResolving && scan && scan.signals.length > 0 && (
              <ul className="space-y-1">
                {scan.signals.slice(0, 3).map((signal, idx) => (
                  <li
                    key={`${signal.label}-${idx}`}
                    className="flex items-start gap-2 text-[11px] text-stone-600"
                  >
                    <span
                      className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                        signal.severity === "high"
                          ? "bg-red-500"
                          : signal.severity === "medium"
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                      }`}
                    />
                    <span>
                      <strong className="font-medium text-slate-800">
                        {signal.label}:
                      </strong>{" "}
                      {signal.detail}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {/* Expandable redirect chain */}
            {!isResolving && scan && scan.redirectChain.length > 1 && (
              <div className="border-t border-stone-100 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChain((prev) => !prev)}
                  className="flex w-full items-center justify-between text-[11px] font-medium text-stone-600 hover:text-slate-900"
                >
                  <span>Redirect chain ({scan.redirectChain.length} steps)</span>
                  {showChain ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                {showChain && (
                  <ol className="mt-1.5 space-y-1 rounded-md bg-stone-50 p-2 font-mono text-[10px] text-stone-600 max-h-28 overflow-y-auto">
                    {scan.redirectChain.map((hopUrl, idx) => (
                      <li key={`${hopUrl}-${idx}`} className="truncate">
                        <span className="text-stone-400 mr-1.5">{idx + 1}.</span>
                        {hopUrl}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer actions */}
      <div className="flex items-center justify-between gap-2 border-t border-stone-100 bg-stone-50/70 px-3.5 py-2.5">
        <button
          type="button"
          disabled
          title="Anchor Browser remote sandbox launches in Slice 5"
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-400 cursor-not-allowed"
        >
          <Monitor className="h-3.5 w-3.5" />
          Remote Sandbox · Slice 5
        </button>

        {!clientError && (
          <a
            href={scan?.finalUrl ?? target.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-slate-900 transition-colors"
          >
            Open raw
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}
