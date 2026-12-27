import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Globe,
  Loader2,
  Pin,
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

const MAX_CARD_WIDTH = 360;
const VIEWPORT_PADDING = 12;
const HEADER_SAFE_TOP = 64;

function formatDomainAge(days?: number): string {
  if (typeof days !== "number") return "RDAP N/A";
  if (days >= 365) {
    const years = Math.floor(days / 365);
    return `${years}+ yr${years === 1 ? "" : "s"}`;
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
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    width: number;
  }>({ left: VIEWPORT_PADDING, top: HEADER_SAFE_TOP, width: MAX_CARD_WIDTH });

  const scan = useQuery(api.scans.getById, scanId ? { scanId } : "skip");

  const recomputePosition = useCallback(() => {
    if (!target || typeof window === "undefined") return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(MAX_CARD_WIDTH, vw - VIEWPORT_PADDING * 2);
    const measuredHeight = cardRef.current?.offsetHeight || 260;

    let left = target.rect.left;
    if (left + width > vw - VIEWPORT_PADDING) {
      left = vw - width - VIEWPORT_PADDING;
    }
    left = Math.max(VIEWPORT_PADDING, left);

    const spaceBelow = vh - target.rect.bottom - VIEWPORT_PADDING;
    const spaceAbove = target.rect.top - HEADER_SAFE_TOP;

    let top: number;
    if (spaceBelow >= measuredHeight + 8 || spaceBelow >= spaceAbove) {
      top = target.rect.bottom + 8;
    } else {
      top = target.rect.top - measuredHeight - 8;
    }

    const maxTop = Math.max(
      HEADER_SAFE_TOP,
      vh - measuredHeight - VIEWPORT_PADDING,
    );
    top = Math.max(HEADER_SAFE_TOP, Math.min(top, maxTop));

    setCoords({ left, top, width });
  }, [target]);

  useLayoutEffect(() => {
    recomputePosition();
  }, [recomputePosition, scan?.resolveStatus, scan?.signals.length, clientError]);

  useEffect(() => {
    if (!target) return;

    const handleResize = () => recomputePosition();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleResize, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleResize, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [target, recomputePosition, onClose]);

  if (!target) return null;

  const isResolving =
    !clientError && (!scan || scan.resolveStatus === "resolving");
  const originalHost = scan?.originalHost ?? getSafeHost(target.url);
  const finalHost = scan?.finalHost ?? originalHost;
  const hostChanged = Boolean(scan?.finalHost && scan.finalHost !== originalHost);
  const verdict = scan?.verdict ?? "pending";

  const badgeClass =
    clientError || verdict === "suspicious"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : verdict === "safe"
        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
        : "bg-zinc-100 text-zinc-700 border-zinc-200";

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Detonate link host inspection"
      onMouseEnter={onMouseEnterCard}
      onMouseLeave={onMouseLeaveCard}
      style={{
        position: "fixed",
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        width: `${coords.width}px`,
        zIndex: 60,
      }}
      className="rounded-lg border border-zinc-200 bg-white shadow-lg text-zinc-900 overflow-hidden"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-100 bg-zinc-50/90 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${badgeClass}`}
          >
            {isResolving ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Tracing
              </>
            ) : clientError || verdict === "suspicious" ? (
              <>
                <AlertTriangle className="h-3 w-3" />
                Suspicious
              </>
            ) : (
              <>
                <ShieldCheck className="h-3 w-3" />
                Safe
              </>
            )}
          </span>
          {!isResolving && !clientError && scan && (
            <span className="font-mono text-[11px] text-zinc-500">
              {scan.riskScore}/100
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {!clientError && (
            <button
              type="button"
              onClick={() => onForceRefresh(target.url)}
              aria-label="Re-resolve link"
              title="Re-resolve link"
              className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspection popover"
            title="Close (Esc)"
            className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3 space-y-2.5">
        {clientError ? (
          <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
            <p className="font-medium">Blocked before network request</p>
            <p className="mt-0.5 text-amber-800">{clientError}</p>
          </div>
        ) : (
          <>
            {/* Host Reveal */}
            <div
              className={`rounded border px-2.5 py-2 ${
                hostChanged
                  ? "border-amber-200 bg-amber-50/50"
                  : "border-zinc-200 bg-zinc-50/70"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                <span>
                  {hostChanged ? "Destination changed" : "Resolved host"}
                </span>
                {scan && (
                  <span className="font-mono">
                    {scan.hopCount === 0
                      ? "direct"
                      : `${scan.hopCount} hop${scan.hopCount === 1 ? "" : "s"}`}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                {hostChanged && (
                  <>
                    <span className="max-w-[130px] truncate text-zinc-400 line-through">
                      {originalHost}
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-amber-600" />
                  </>
                )}
                <span className="font-semibold text-zinc-950 break-all">
                  {finalHost}
                </span>
              </div>
            </div>

            {/* Technical metadata row */}
            {!isResolving && scan && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600">
                <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-1.5 py-0.5">
                  <Globe className="h-3 w-3 text-zinc-400" />
                  {formatDomainAge(scan.domainAgeDays)}
                </span>
                {scan.httpStatus && (
                  <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono">
                    HTTP {scan.httpStatus}
                  </span>
                )}
                {scan.resolvedIps && scan.resolvedIps.length > 0 && (
                  <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono">
                    {scan.resolvedIps[0]}
                  </span>
                )}
              </div>
            )}

            {/* Plain-English summary */}
            {isResolving ? (
              <div className="space-y-1.5 py-0.5">
                <div className="h-3 w-4/5 rounded bg-zinc-100 animate-pulse" />
                <div className="h-3 w-2/3 rounded bg-zinc-100 animate-pulse" />
              </div>
            ) : (
              scan?.summary && (
                <p className="text-xs leading-relaxed text-zinc-700">
                  {scan.summary}
                </p>
              )
            )}

            {/* Top 2 signals */}
            {!isResolving && scan && scan.signals.length > 0 && (
              <ul className="space-y-1 border-t border-zinc-100 pt-2">
                {scan.signals.slice(0, 2).map((signal, idx) => (
                  <li
                    key={`${signal.label}-${idx}`}
                    className="flex items-start gap-2 text-[11px] text-zinc-600"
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
                    <span className="min-w-0">
                      <strong className="font-medium text-zinc-900">
                        {signal.label}
                      </strong>{" "}
                      — {signal.detail}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/70 px-3 py-2 text-[11px]">
        <span className="inline-flex items-center gap-1 text-zinc-500">
          <Pin className="h-3 w-3" />
          Synced to inspector
        </span>
        {!clientError && (
          <a
            href={scan?.finalUrl ?? target.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950 transition-colors"
          >
            Open raw
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}
