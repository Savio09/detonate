import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Globe,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Server,
  ShieldCheck,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

interface InspectorPanelProps {
  scanId: Id<"linkScans"> | null;
  url: string | null;
  clientError: string | null;
  onForceRefresh: (url: string) => void;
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
}: InspectorPanelProps) {
  const scan = useQuery(api.scans.getById, scanId ? { scanId } : "skip");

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
          Notice how the tiny bottom-left URL preview only shows the initial
          link, while Detonate traces redirects, DNS IPs, and domain age live.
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
            <dt className="text-zinc-500">Keyboard support</dt>
            <dd className="font-mono text-zinc-900">Tab + Esc</dd>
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
