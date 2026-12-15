// Configuration badge for the AI layer. Renders nothing that looks like a working feature when
// the provider is unconfigured: the label itself states the missing configuration.

import type { AiStatusDescriptor } from "@/lib/ai/config";

type AiStatusBadge = { state: string; message: string; configured?: boolean; providerVerified?: boolean };

export function AIStatus({ status }: { status: AiStatusBadge | null }) {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">
        AI status unavailable
      </span>
    );
  }
  const tone =
    status.state === "ready" && status.providerVerified
      ? "border-cyan-300/30 bg-cyan-300/10 text-cyan-100"
      : status.state === "ready" || status.state === "disabled"
        ? "border-white/10 bg-white/[0.03] text-slate-400"
        : "border-amber-300/30 bg-amber-300/10 text-amber-100";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] ${tone}`} title={status.message}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {status.message}
    </span>
  );
}
