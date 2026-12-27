import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

interface LiveFeedPanelProps {
  selectedScanId: Id<"linkScans"> | null;
  onSelectScan: (scanId: Id<"linkScans">, url: string) => void;
}

export function LiveFeedPanel({
  selectedScanId,
  onSelectScan,
}: LiveFeedPanelProps) {
  const scans = useQuery(api.scans.listRecent);

  if (scans === undefined) {
    return (
      <div className="p-5 space-y-2.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-12 rounded bg-zinc-100 animate-pulse" />
        ))}
      </div>
    );
  }

  if (scans.length === 0) {
    return (
      <div className="p-8 text-center">
        <Clock className="mx-auto h-6 w-6 text-zinc-300" />
        <p className="mt-2 text-sm font-medium text-zinc-900">
          No links inspected yet
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          Hover any link in Inbox or Web Feed to populate the live Convex feed.
        </p>
      </div>
    );
  }

  return (
    <ul role="list" className="divide-y divide-zinc-100 pb-10">
      {scans.map((scan) => {
        const finalHost = scan.finalHost ?? scan.originalHost;
        const hostChanged = finalHost !== scan.originalHost;
        const isSelected = scan._id === selectedScanId;

        return (
          <li
            key={scan._id}
            className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
              isSelected ? "bg-zinc-50" : "hover:bg-zinc-50/70"
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                    scan.verdict === "suspicious"
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : scan.verdict === "safe"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-zinc-200 bg-zinc-100 text-zinc-600"
                  }`}
                >
                  {scan.verdict === "suspicious" ? (
                    <AlertTriangle className="h-2.5 w-2.5" />
                  ) : (
                    <ShieldCheck className="h-2.5 w-2.5" />
                  )}
                  {scan.verdict === "suspicious"
                    ? "Suspicious"
                    : scan.verdict === "safe"
                      ? "Safe"
                      : "Tracing"}
                </span>

                <div className="flex items-center gap-1 font-mono text-xs text-zinc-900 min-w-0">
                  {hostChanged && (
                    <>
                      <span className="truncate max-w-[110px] text-zinc-400 line-through">
                        {scan.originalHost}
                      </span>
                      <ArrowRight className="h-3 w-3 shrink-0 text-amber-600" />
                    </>
                  )}
                  <span className="font-semibold truncate">{finalHost}</span>
                </div>

                {scan.hopCount > 0 && (
                  <span className="font-mono text-[10px] text-zinc-400">
                    {scan.hopCount} hop{scan.hopCount === 1 ? "" : "s"}
                  </span>
                )}
              </div>

              <p className="mt-1 truncate font-mono text-[11px] text-zinc-400">
                {scan.submittedUrl}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {scan.screenshotUrl && (
                <span
                  title="Cloud snapshot saved in Convex Storage"
                  className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] text-zinc-600"
                >
                  <Camera className="h-3 w-3 text-zinc-400" />
                  Snapshot
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelectScan(scan._id, scan.submittedUrl)}
                className="rounded border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 transition-colors"
              >
                Inspect
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
