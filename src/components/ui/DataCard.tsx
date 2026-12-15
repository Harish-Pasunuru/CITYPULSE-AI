"use client";

import type { ReactNode } from "react";
import { RefreshCw, type LucideIcon } from "lucide-react";
import { Button, GlassPanel, StatusPill } from "@/components/ui/Primitives";
import { fmtDateTime } from "@/lib/format";
import type { DataOrigin, DataState } from "@/lib/types";

const ORIGIN_LABEL: Record<DataOrigin, string> = {
  live: "Live response",
  cached: "Cached copy from an earlier successful request",
  bundled: "Bundled offline snapshot (recorded, not live)",
  none: "No data yet",
};

/**
 * Every external data card shows: source, last successful update, refresh action, loading state,
 * error state and whether the content is live, cached or bundled demonstration data.
 */
export function DataCard<T>({
  title,
  icon: Icon,
  state,
  onRefresh,
  children,
  footer,
  emptyText = "No data yet. Use refresh to request it.",
}: {
  title: string;
  icon: LucideIcon;
  state: DataState<T>;
  onRefresh: () => void;
  children: (data: T) => ReactNode;
  footer?: ReactNode;
  emptyText?: string;
}) {
  const loading = state.status === "loading";
  const hasData = state.data !== null;
  return (
    <GlassPanel className="card-lift flex flex-col gap-3 p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-cyan-400/10 text-cyan-300 ring-1 ring-cyan-300/20">
            <Icon className="icon-nudge h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display truncate text-sm font-semibold text-white">{title}</h3>
            <p className="truncate text-[11px] text-slate-400" title={state.source}>
              {state.source || "—"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <StatusPill status={state.status} />
          <Button size="sm" variant="secondary" icon={RefreshCw} loading={loading} onClick={onRefresh} aria-label={`Refresh ${title}`}>
            {loading ? "Refreshing" : "Refresh"}
          </Button>
        </div>
      </header>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
        <div>
          <dt className="inline text-slate-500">Last successful update: </dt>
          <dd className="inline mono text-slate-300">{fmtDateTime(state.lastSuccessAt)}</dd>
        </div>
        <div>
          <dt className="inline text-slate-500">Data: </dt>
          <dd className="inline text-slate-300">{ORIGIN_LABEL[state.origin]}</dd>
        </div>
      </dl>
      {state.error ? (
        <p role="alert" className="rounded-lg border border-amber-300/20 bg-amber-400/5 px-2.5 py-1.5 text-xs text-amber-100/90">
          {state.error}
        </p>
      ) : null}
      {loading && !hasData ? (
        <div className="space-y-2" aria-label="Loading">
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-16" />
        </div>
      ) : hasData ? (
        children(state.data as T)
      ) : (
        <p className="text-sm text-slate-400">{emptyText}</p>
      )}
      {footer}
    </GlassPanel>
  );
}
