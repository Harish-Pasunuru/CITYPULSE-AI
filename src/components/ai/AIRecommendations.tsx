// Recommendations surface.
//
// The deterministic rule engine remains the source of every suggestion; this component renders it
// under a label that makes clear it is *not* model output. An optional AI summary can be attached
// next to it, visually separated, so paid-model text is never mistaken for the rule-based result
// (or vice versa).

import type { Recommendation } from "@/lib/recommendations";

interface AIRecommendationsProps {
  recommendations: Recommendation[];
  aiSummary?: string | null;
  aiModel?: string | null;
  onApply?: (recommendation: Recommendation) => void;
}

const CATEGORY_LABEL: Record<Recommendation["category"], string> = {
  maintenance: "Maintenance",
  drainage: "Drainage capacity",
  storage: "Storage",
  permeability: "Permeability",
  harvesting: "Rainwater harvesting",
  greening: "Green infrastructure",
};

export function AIRecommendations({ recommendations, aiSummary, aiModel, onApply }: AIRecommendationsProps) {
  return (
    <section aria-label="Recommendations" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-sm font-semibold text-white">Suggested measures</h3>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300">
          Rule-based · non-LLM fallback
        </span>
      </div>
      <p className="text-[11px] leading-snug text-slate-400">
        These suggestions come from deterministic rules over the simulated results. They are hypothetical interventions, not verified works, and their modelled effect is
        measured separately in Before / After.
      </p>
      <ul className="space-y-2">
        {recommendations.slice(0, 8).map((recommendation) => (
          <li key={recommendation.id} className="glass rounded-xl p-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <p className="text-[12px] font-medium text-white">{recommendation.title}</p>
              <span className="rounded-full border border-white/10 px-2 py-0.5 text-[9px] uppercase tracking-wide text-slate-400">
                {CATEGORY_LABEL[recommendation.category]}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-slate-400">{recommendation.rationale}</p>
            <p className="mt-1 text-[10px] text-slate-500">{recommendation.provenance}</p>
            {onApply ? (
              <button type="button" onClick={() => onApply(recommendation)} className="mt-2 rounded-lg border border-cyan-300/25 px-2 py-1 text-[10px] text-cyan-100">
                Evaluate in Before / After
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {aiSummary ? (
        <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/[0.06] p-3">
          <p className="text-[10px] uppercase tracking-wide text-cyan-200">AI-generated commentary · {aiModel ?? "model not stated"}</p>
          <p className="mt-1 whitespace-pre-wrap text-[11px] leading-snug text-slate-300">{aiSummary}</p>
          <p className="mt-1 text-[10px] text-slate-500">Not a substitute for the rule-based list above; no verified field data is implied.</p>
        </div>
      ) : null}
    </section>
  );
}
