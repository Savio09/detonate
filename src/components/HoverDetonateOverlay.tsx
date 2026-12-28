import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ExternalLink,
  Globe,
  Loader2,
  Monitor,
  Power,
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
  sandboxRequested: boolean;
  onClose: () => void;
  onMouseEnterCard: () => void;
  onMouseLeaveCard: () => void;
  onForceRefresh: (url: string) => void;
  onOpenSandbox: (scanId: Id<"linkScans">) => void;
  onCloseSandbox: (scanId: Id<"linkScans">) => void;
}

const COMPACT_CARD_WIDTH = 360;
const SANDBOX_CARD_WIDTH = 520;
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
  sandboxRequested,
  onClose,
  onMouseEnterCard,
  onMouseLeaveCard,
  onForceRefresh,
  onOpenSandbox,
  onCloseSandbox,
}: HoverDetonateOverlayProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<"live" | "screenshot">("live");
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    width: number;
  }>({ left: VIEWPORT_PADDING, top: HEADER_SAFE_TOP, width: COMPACT_CARD_WIDTH });

  const scan = useQuery(api.scans.getById, scanId ? { scanId } : "skip");

  const sandboxStatus = scan?.sandboxStatus ?? "idle";
  const isSandboxLive = sandboxStatus === "live" && Boolean(scan?.liveViewUrl);
  const isSandboxExpanded =
    !clientError &&
    (sandboxRequested ||
      sandboxStatus === "starting" ||
      sandboxStatus === "live" ||
      (sandboxRequested && sandboxStatus === "failed"));

  useEffect(() => {
    setViewMode("live");
  }, [target?.url]);

  const recomputePosition = useCallback(() => {
    if (!target || typeof window === "undefined") return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const desiredWidth = isSandboxExpanded
      ? SANDBOX_CARD_WIDTH
      : COMPACT_CARD_WIDTH;
    const width = Math.min(desiredWidth, vw - VIEWPORT_PADDING * 2);
    const measuredHeight =
      cardRef.current?.offsetHeight || (isSandboxExpanded ? 460 : 260);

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
  }, [target, isSandboxExpanded]);

  useLayoutEffect(() => {
    recomputePosition();
  }, [
    recomputePosition,
    scan?.resolveStatus,
    scan?.sandboxStatus,
    scan?.signals.length,
    clientError,
    viewMode,
  ]);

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
  const originalUrl = scan?.normalizedUrl ?? target.url;
  const finalUrl = scan?.finalUrl ?? originalUrl;
  const hostChanged = Boolean(scan?.finalHost && scan.finalHost !== originalHost);
  const urlChanged = Boolean(scan?.finalUrl && scan.finalUrl !== originalUrl);
  const verdict = scan?.verdict ?? "pending";

  const badgeClass =
    clientError || verdict === "suspicious"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : verdict === "safe"
        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
        : "bg-zinc-100 text-zinc-700 border-zinc-200";

  const activeTraps = scan?.detectedTraps
    ? [
        scan.detectedTraps.hasPasswordInput && "Password form",
        scan.detectedTraps.hasCardInput && "Card fields",
        scan.detectedTraps.hasUrgencyLanguage && "Urgency copy",
        scan.detectedTraps.externalFormAction && "External form target",
      ].filter((t): t is string => Boolean(t))
    : [];

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Detonate link host inspection"
      onMouseEnter={onMouseEnterCard}
      onMouseLeave={isSandboxExpanded ? undefined : onMouseLeaveCard}
      style={{
        position: "fixed",
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        width: `${coords.width}px`,
        zIndex: 60,
      }}
      className="rounded-lg border border-zinc-200 bg-white shadow-xl text-zinc-900 overflow-hidden"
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
            {/* Host & Full Destination Reveal */}
            <div
              className={`rounded border px-2.5 py-2 ${
                hostChanged
                  ? "border-amber-200 bg-amber-50/50"
                  : "border-zinc-200 bg-zinc-50/70"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                <span>
                  {hostChanged
                    ? "Host changed"
                    : urlChanged
                      ? "Destination changed"
                      : "Resolved destination"}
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

              <p
                data-testid="resolved-destination-url"
                title={finalUrl}
                className="mt-1 font-mono text-[11px] leading-snug text-zinc-600 break-all line-clamp-2"
              >
                {finalUrl}
              </p>

              {scan?.pageTitle && (
                <p className="mt-1 text-[11px] text-zinc-500 truncate">
                  {scan.pageTitle}
                </p>
              )}
            </div>

            {/* Expanded Remote Cloud Sandbox Window */}
            {isSandboxExpanded && scan && (
              <div className="rounded-md border border-zinc-200 overflow-hidden bg-zinc-950">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        isSandboxLive
                          ? "bg-emerald-400 animate-pulse"
                          : sandboxStatus === "starting"
                            ? "bg-amber-400 animate-pulse"
                            : "bg-zinc-500"
                      }`}
                    />
                    <span className="truncate font-medium">
                      Remote Cloud Sandbox · Anchor Browser
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isSandboxLive && scan.screenshotUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setViewMode((m) =>
                            m === "live" ? "screenshot" : "live",
                          )
                        }
                        className="inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700"
                      >
                        <Camera className="h-3 w-3" />
                        {viewMode === "live" ? "Snapshot" : "Live"}
                      </button>
                    )}
                    {scanId && (sandboxStatus === "live" || sandboxStatus === "starting") && (
                      <button
                        type="button"
                        onClick={() => onCloseSandbox(scanId)}
                        className="inline-flex items-center gap-1 rounded bg-red-950/80 px-1.5 py-0.5 text-[10px] text-red-200 hover:bg-red-900"
                      >
                        <Power className="h-3 w-3" />
                        End
                      </button>
                    )}
                  </div>
                </div>

                {sandboxStatus === "starting" && (
                  <div className="flex h-[240px] flex-col items-center justify-center gap-2 px-4 text-center text-xs text-zinc-300">
                    <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                    <p className="font-medium">
                      Booting isolated cloud browser…
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Opening {finalHost} on a remote machine so your device
                      never touches it.
                    </p>
                  </div>
                )}

                {isSandboxLive && viewMode === "live" && (
                  <iframe
                    src={scan.liveViewUrl}
                    title="Anchor Browser isolated remote sandbox"
                    className="h-[260px] w-full border-0 bg-zinc-950"
                    allow="clipboard-read; clipboard-write"
                  />
                )}

                {((isSandboxLive && viewMode === "screenshot") ||
                  sandboxStatus === "captured") &&
                  scan.screenshotUrl && (
                    <img
                      src={scan.screenshotUrl}
                      alt={`Cloud sandbox snapshot of ${finalHost}`}
                      className="max-h-[260px] w-full object-cover object-top bg-zinc-900"
                    />
                  )}

                {sandboxStatus === "failed" && (
                  <div className="p-3 text-xs text-amber-200 bg-zinc-900 space-y-1">
                    <p className="font-semibold text-amber-100">
                      Remote sandbox unavailable
                    </p>
                    <p className="text-[11px] text-zinc-300 break-words">
                      {scan.sandboxError ?? "Could not start cloud session."}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Detected DOM trap pills from Anchor Browser */}
            {activeTraps.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeTraps.map((trap) => (
                  <span
                    key={trap}
                    className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-800"
                  >
                    <AlertTriangle className="h-2.5 w-2.5" />
                    {trap}
                  </span>
                ))}
              </div>
            )}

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

            {/* Top 2 signals (shown in compact mode so sandbox stays tight) */}
            {!isResolving && !isSandboxExpanded && scan && scan.signals.length > 0 && (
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
        {!clientError && scanId ? (
          isSandboxExpanded ? (
            <span className="text-zinc-500">
              Auto-closes after 2m · Esc to exit
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSandbox(scanId)}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
            >
              <Monitor className="h-3.5 w-3.5" />
              Open Remote Sandbox
            </button>
          )
        ) : (
          <span className="text-zinc-400">Tracing host…</span>
        )}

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
