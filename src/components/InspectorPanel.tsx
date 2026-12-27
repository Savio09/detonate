import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Globe,
  Loader2,
  Maximize2,
  Monitor,
  MousePointerClick,
  Power,
  RefreshCw,
  Server,
  ShieldCheck,
  X,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

interface InspectorPanelProps {
  scanId: Id<"linkScans"> | null;
  url: string | null;
  clientError: string | null;
  onForceRefresh: (url: string) => void;
  onOpenSandbox: (scanId: Id<"linkScans">) => void;
  onCloseSandbox: (scanId: Id<"linkScans">) => void;
}

function formatAge(days?: number): string {
  if (typeof days !== "number") return "Unavailable";
  if (days >= 365) {
    const years = Math.floor(days / 365);
    return `${years}+ yr${years === 1 ? "" : "s"} (${days.toLocaleString()}d)`;
  }
  return `${days} day${days === 1 ? "" : "s"}`;
}

export function InspectorPanel({
  scanId,
  url,
  clientError,
  onForceRefresh,
  onOpenSandbox,
  onCloseSandbox,
}: InspectorPanelProps) {
  const scan = useQuery(api.scans.getById, scanId ? { scanId } : "skip");
  const [isSnapshotExpanded, setIsSnapshotExpanded] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setIsSnapshotExpanded(false);
  }, [scanId]);

  useEffect(() => {
    if (!isSnapshotExpanded) return;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsSnapshotExpanded(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isSnapshotExpanded]);

  if (!url && !scanId) {
    return (
      <aside className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
          <MousePointerClick className="h-3.5 w-3.5" />
          Host Inspector
        </div>
        <h2 className="mt-3 text-sm font-semibold text-zinc-900">
          Hover any link to trace its true host
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
          Move your cursor over any highlighted link in the inbox or web feed.
          Inspect redirects, DNS IPs, and domain age instantly—or open the page
          on a remote Anchor Browser cloud computer so your device never touches
          it.
        </p>
        <dl className="mt-4 space-y-2 border-t border-zinc-100 pt-3 text-xs text-zinc-600">
          <div className="flex items-center justify-between">
            <dt className="text-zinc-500">Max redirect hops</dt>
            <dd className="font-mono text-zinc-900">6 hops</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-zinc-500">Risk labels</dt>
            <dd className="font-mono text-zinc-900">Safe · Suspicious</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-zinc-500">Remote sandbox</dt>
            <dd className="font-mono text-zinc-900">Anchor Browser</dd>
          </div>
        </dl>
      </aside>
    );
  }

  const isResolving =
    !clientError && (!scan || scan.resolveStatus === "resolving");
  const originalHost = scan?.originalHost ?? "";
  const finalHost = scan?.finalHost ?? originalHost;
  const hostChanged = Boolean(scan?.finalHost && scan.finalHost !== originalHost);
  const sandboxActive =
    scan?.sandboxStatus === "live" || scan?.sandboxStatus === "starting";

  const activeTraps = scan?.detectedTraps
    ? [
        scan.detectedTraps.hasPasswordInput && "Password form",
        scan.detectedTraps.hasCardInput && "Card fields",
        scan.detectedTraps.hasUrgencyLanguage && "Urgency copy",
        scan.detectedTraps.externalFormAction && "External form target",
      ].filter((t): t is string => Boolean(t))
    : [];

  return (
    <aside className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50 px-4 py-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Host Inspector
        </span>
        {url && !clientError && (
          <button
            type="button"
            onClick={() => onForceRefresh(url)}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-950 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            Re-trace
          </button>
        )}
      </div>

      <div className="p-4 space-y-4">
        {clientError ? (
          <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">Blocked by SSRF / URL guard</p>
            <p className="mt-1 text-amber-800">{clientError}</p>
          </div>
        ) : isResolving ? (
          <div className="flex items-center gap-2 text-xs text-zinc-600 py-4">
            <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
            <span>Walking redirects and checking DNS &amp; RDAP…</span>
          </div>
        ) : scan ? (
          <>
            {/* Verdict row */}
            <div className="flex items-center justify-between">
              <span
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold ${
                  scan.verdict === "suspicious"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                {scan.verdict === "suspicious" ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {scan.verdict === "suspicious" ? "Suspicious" : "Safe"}
              </span>
              <span className="font-mono text-xs text-zinc-500">
                risk {scan.riskScore}/100
              </span>
            </div>

            {/* Host transition */}
            <div className="rounded border border-zinc-200 bg-zinc-50/70 p-3">
              <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                {hostChanged ? "Original → Resolved Host" : "Final Destination Host"}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                {hostChanged && (
                  <>
                    <span className="text-zinc-400 line-through">
                      {originalHost}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-amber-600" />
                  </>
                )}
                <span className="font-semibold text-zinc-950 break-all">
                  {finalHost}
                </span>
              </div>
              {scan.pageTitle && (
                <p className="mt-1.5 text-[11px] text-zinc-500 truncate">
                  {scan.pageTitle}
                </p>
              )}
            </div>

            {/* Sandbox CTA */}
            <div className="flex items-center gap-2">
              {sandboxActive ? (
                <button
                  type="button"
                  onClick={() => onCloseSandbox(scan._id)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 hover:bg-red-100 transition-colors"
                >
                  <Power className="h-3.5 w-3.5" />
                  End Remote Sandbox
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenSandbox(scan._id)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-zinc-950 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  Open Remote Sandbox
                </button>
              )}
            </div>

            {/* Sandbox error if any */}
            {scan.sandboxStatus === "failed" && scan.sandboxError && (
              <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                {scan.sandboxError}
              </div>
            )}

            {/* Stored Cloud Screenshot with Expand Modal */}
            {scan.screenshotUrl && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Cloud Sandbox Snapshot
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsSnapshotExpanded(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950 transition-colors"
                  >
                    <Maximize2 className="h-3 w-3" />
                    Expand
                  </button>
                </div>
                <div className="group relative overflow-hidden rounded border border-zinc-200 bg-zinc-950">
                  <button
                    type="button"
                    onClick={() => setIsSnapshotExpanded(true)}
                    aria-label={`Expand cloud sandbox snapshot of ${finalHost}`}
                    className="block w-full text-left focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  >
                    <img
                      src={scan.screenshotUrl}
                      alt={`Cloud snapshot of ${finalHost}`}
                      className="w-full object-cover object-top max-h-44 transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSnapshotExpanded(true)}
                    aria-label="Expand cloud sandbox snapshot"
                    title="Expand snapshot"
                    className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950/80 text-white shadow-sm backdrop-blur-sm hover:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-white/80 transition-colors"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {isSnapshotExpanded && scan.screenshotUrl && (
              <div
                onClick={() => setIsSnapshotExpanded(false)}
                className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/75 p-4 sm:p-8 backdrop-blur-sm animate-in fade-in-0 duration-150"
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Expanded cloud sandbox snapshot"
                  onClick={(e) => e.stopPropagation()}
                  className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-zinc-700/70 bg-zinc-950 shadow-2xl animate-in zoom-in-95 duration-150"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2.5 text-xs text-zinc-200">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-zinc-100">
                        Cloud Sandbox Snapshot
                      </span>
                      <span className="text-zinc-500">·</span>
                      <span className="truncate font-mono text-zinc-400">
                        {finalHost}
                      </span>
                    </div>
                    <button
                      ref={closeButtonRef}
                      type="button"
                      onClick={() => setIsSnapshotExpanded(false)}
                      aria-label="Close expanded snapshot"
                      title="Close (Esc)"
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/60 transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-auto bg-zinc-950 p-2 sm:p-3">
                    <img
                      src={scan.screenshotUrl}
                      alt={`Full cloud sandbox snapshot of ${finalHost}`}
                      className="mx-auto max-h-[calc(90vh-64px)] w-auto max-w-full rounded object-contain"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Detected DOM traps */}
            {activeTraps.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeTraps.map((trap) => (
                  <span
                    key={trap}
                    className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {trap}
                  </span>
                ))}
              </div>
            )}

            {/* Plain-English summary */}
            {scan.summary && (
              <p className="text-xs leading-relaxed text-zinc-700">
                {scan.summary}
              </p>
            )}

            {/* Structured network telemetry */}
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-zinc-100 bg-zinc-50/60 p-2">
                <dt className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-500">
                  <Globe className="h-3 w-3" /> Domain Age
                </dt>
                <dd className="mt-0.5 font-mono text-zinc-900">
                  {formatAge(scan.domainAgeDays)}
                </dd>
              </div>
              <div className="rounded border border-zinc-100 bg-zinc-50/60 p-2">
                <dt className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-500">
                  <Server className="h-3 w-3" /> DNS IP
                </dt>
                <dd className="mt-0.5 font-mono text-zinc-900 truncate">
                  {scan.resolvedIps?.[0] ?? "N/A"}
                </dd>
              </div>
            </dl>

            {/* Redirect Waterfall */}
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Redirect Chain ({scan.redirectChain.length} step
                {scan.redirectChain.length === 1 ? "" : "s"})
              </h3>
              <ol className="mt-2 space-y-1.5">
                {scan.redirectChain.map((hopUrl, idx) => (
                  <li
                    key={`${hopUrl}-${idx}`}
                    className="flex items-start gap-2 font-mono text-[11px] text-zinc-700"
                  >
                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-zinc-100 text-[10px] text-zinc-600">
                      {idx + 1}
                    </span>
                    <span className="break-all leading-snug">{hopUrl}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Signals */}
            {scan.signals.length > 0 && (
              <div className="border-t border-zinc-100 pt-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Observed Signals
                </h3>
                <ul className="mt-2 space-y-1.5">
                  {scan.signals.map((sig, idx) => (
                    <li
                      key={`${sig.label}-${idx}`}
                      className="flex items-start gap-2 text-xs text-zinc-600"
                    >
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                          sig.severity === "high"
                            ? "bg-red-500"
                            : sig.severity === "medium"
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                        }`}
                      />
                      <span>
                        <strong className="font-medium text-zinc-900">
                          {sig.label}:
                        </strong>{" "}
                        {sig.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* External open */}
            <div className="border-t border-zinc-100 pt-3">
              <a
                href={scan.finalUrl ?? scan.submittedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 transition-colors"
              >
                Open destination in new tab
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
}
