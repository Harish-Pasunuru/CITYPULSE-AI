"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, FlaskConical, Lightbulb, Sparkles } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useSimulationBundle } from "@/hooks/useSimulation";
import { Badge, Button, Disclosure, EmptyState, GlassPanel, ProgressBar, SectionHeader, Tabs } from "@/components/ui/Primitives";
import { runSimulation } from "@/lib/simulation/engine";
import { INTERVENTION_LIMITS, ZERO_INTERVENTIONS } from "@/lib/simulation/presets";
import { RECOMMENDATION_RULES, interventionsFromRecommendations, type Recommendation, type RecCategory } from "@/lib/recommendations";
import { fmtDepth, fmtPct } from "@/lib/format";
import { fetchAiHealth } from "@/lib/ai/api";
import type { AiStatusDescriptor } from "@/lib/ai/config";
import { AIChat } from "@/components/ai/AIChat";
import { AIStatus } from "@/components/ai/AIStatus";
import type { CityModel, Interventions, SimulationParams } from "@/lib/types";

const CATEGORY_LABEL: Record<RecCategory, string> = {
  maintenance: "Maintenance",
  drainage: "Drainage capacity",
  storage: "Retention storage",
  permeability: "Permeability",
  harvesting: "Rainwater harvesting",
  greening: "Greening",
};

interface MeasuredEffect {
  id: string;
  peakReductionPct: number | null;
  maxDepthReductionPct: number | null;
  peakAfterM3: number;
}

/**
 * Measures what a single suggestion would do if applied alone, using the real engine.
 * This is a model experiment on synthetic inputs, not a guaranteed outcome.
 */
function measureEffects(city: CityModel, params: SimulationParams, baselinePeak: number, baselineDepth: number, recs: Recommendation[]): MeasuredEffect[] {
  return recs.slice(0, 8).map((r) => {
    try {
      const iv: Interventions = { ...ZERO_INTERVENTIONS, [r.interventionKey]: r.suggestedValue };
      const result = runSimulation(city, params, iv);
      const peak = result.summary.peakTotalVolumeM3;
      const depth = result.summary.maxDepthM;
      return {
        id: r.id,
        peakReductionPct: baselinePeak > 0 ? ((baselinePeak - peak) / baselinePeak) * 100 : null,
        maxDepthReductionPct: baselineDepth > 0 ? ((baselineDepth - depth) / baselineDepth) * 100 : null,
        peakAfterM3: peak,
      };
    } catch {
      return { id: r.id, peakReductionPct: null, maxDepthReductionPct: null, peakAfterM3: baselinePeak };
    }
  });
}

export function AdvisorView() {
  const { city, baseline, scenario, recommendations } = useSimulationBundle();
  const setInterventions = useAppStore((s) => s.setInterventions);
  const setView = useAppStore((s) => s.setView);
  const pushToast = useAppStore((s) => s.pushToast);
  const currentInterventions = useAppStore((s) => s.interventions);
  const activeLocation = useAppStore((s) => s.activeLocation);
  const [category, setCategory] = useState<string>("all");
  const [aiVisible, setAiVisible] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatusDescriptor | null>(null);

  useEffect(() => {
    void Promise.resolve().then(() => fetchAiHealth()).then(setAiStatus);
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    recommendations.forEach((r) => {
      c[r.category] = (c[r.category] ?? 0) + 1;
    });
    return c;
  }, [recommendations]);

  const effects = useMemo(
    () => measureEffects(city, baseline.params, baseline.summary.peakTotalVolumeM3, baseline.summary.maxDepthM, recommendations),
    [city, baseline, recommendations],
  );
  const effectById = useMemo(() => new Map(effects.map((e) => [e.id, e])), [effects]);

  const visible = recommendations.filter((r) => category === "all" || r.category === category);
  const flaggedZones = new Set(recommendations.map((r) => r.zoneIndex)).size;
  const appliedCount = Object.values(currentInterventions).filter((v) => v > 0).length;
  const aiContext = {
    location: {
      city: activeLocation.name,
      region: activeLocation.state || null,
      country: activeLocation.country,
      lat: activeLocation.lat,
      lon: activeLocation.lon,
    },
    scenario: {
      rainfallIntensityMmH: scenario.params.rainfallIntensityMmH,
      rainfallDurationMin: scenario.params.rainfallDurationMin,
      totalRainMm: (scenario.params.rainfallIntensityMmH * scenario.params.rainfallDurationMin) / 60,
      peakDepthM: scenario.summary.maxDepthM,
      meanDepthM: scenario.summary.endMeanDepthM,
      peakVolumeM3: scenario.summary.peakTotalVolumeM3,
      durationMin: scenario.params.horizonMin,
      interventionSummary:
        Object.entries(currentInterventions).filter(([, value]) => value > 0).map(([key, value]) => `${key}=${value}`).join(", ") || "no interventions applied",
    },
    zones: scenario.zones.map((zone) => ({ id: zone.zoneId, depthM: zone.peakDepthM, riskLabel: zone.vulnerability })),
  };

  const applyOne = (key: keyof Interventions, value: number, title: string) => {
    setInterventions({ [key]: value });
    pushToast("success", `Applied as hypothetical intervention: ${title}. The comparison has been recalculated.`);
  };

  const applyAll = () => {
    setInterventions(interventionsFromRecommendations(recommendations));
    pushToast("success", "All suggestions applied as one hypothetical scenario. Open Before / After to see engine-calculated effects.");
  };

  const tabs = [
    { id: "all", label: `All (${recommendations.length})` },
    ...(Object.keys(CATEGORY_LABEL) as RecCategory[]).filter((c) => counts[c]).map((c) => ({ id: c, label: `${CATEGORY_LABEL[c]} (${counts[c]})` })),
  ];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Solution Advisor"
        subtitle="Explainable, rule-based suggestions derived from the baseline simulation. Each card states the problem, the contributing parameters, the recommendation, its explanation, priority, a model-measured effect and the relevant assumptions."
        icon={<Lightbulb className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={
          <div data-tour="advisor-apply">
          <>
            <AIStatus status={aiStatus} />
            <Button variant="secondary" icon={Sparkles} onClick={() => setAiVisible((visible) => !visible)}>
              {aiVisible ? "Close AI chat" : "Ask AI"}
            </Button>
            <Button variant="primary" icon={Sparkles} onClick={applyAll} disabled={recommendations.length === 0}>
              Apply all
            </Button>
            <Button variant="secondary" icon={ArrowRight} onClick={() => setView("comparison")}>
              Open comparison
            </Button>
          </>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <GlassPanel className="p-3.5">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Suggestions</p>
          <p className="font-display mono text-xl text-white">{recommendations.length}</p>
        </GlassPanel>
        <GlassPanel className="p-3.5">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Zones flagged</p>
          <p className="font-display mono text-xl text-white">{flaggedZones} / {city.zones.length}</p>
        </GlassPanel>
        <GlassPanel className="p-3.5">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Applied interventions</p>
          <p className="font-display mono text-xl text-white">{appliedCount} / 6</p>
        </GlassPanel>
        <GlassPanel className="p-3.5">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Method</p>
          <p className="text-[11px] text-slate-300">Rules + engine-measured effect</p>
        </GlassPanel>
      </div>

      {aiVisible ? (
        <AIChat
          key={JSON.stringify(aiContext)}
          context={aiContext}
          disabled={aiStatus?.state !== "ready"}
          placeholder="Ask about these recommendations…"
          onExchange={() => {
            void fetchAiHealth().then(setAiStatus);
          }}
        />
      ) : null}

      <Tabs items={tabs} value={category} onChange={setCategory} label="Filter suggestions by category" />

      {visible.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title="No suggestions for this filter"
          text="Either no zone exceeds the moderate depth threshold for the current baseline, or this rule is not triggered. Try a heavier rainfall preset in the 3D simulator."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-tour="advisor-list">
          {visible.map((r) => {
            const effect = effectById.get(r.id);
            const limits = INTERVENTION_LIMITS[r.interventionKey];
            return (
              <GlassPanel key={r.id} className="card-lift flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="cyan">{CATEGORY_LABEL[r.category]}</Badge>
                  <span className="mono text-[11px] text-slate-400">{r.zoneId}</span>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Identified problem</p>
                  <h2 className="font-display text-sm font-semibold text-white">{r.title}</h2>
                  <p className="text-[11px] text-slate-400">{r.locality} · {r.rationale}</p>
                </div>
                <div>
                  <ProgressBar value={r.priority / 100} label="Implementation priority" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-white/[0.03] p-2">
                    <p className="text-[9px] uppercase tracking-wide text-slate-500">Model-measured peak</p>
                    <p className={`mono text-sm font-semibold ${effect && effect.peakReductionPct !== null && effect.peakReductionPct > 0 ? "text-emerald-300" : "text-slate-200"}`}>
                      {effect?.peakReductionPct === null || effect === undefined ? "—" : `${effect.peakReductionPct.toFixed(1)}% ↓`}
                    </p>
                    <p className="text-[9px] text-slate-500">if applied alone</p>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-2">
                    <p className="text-[9px] uppercase tracking-wide text-slate-500">Max depth change</p>
                    <p className={`mono text-sm font-semibold ${effect && effect.maxDepthReductionPct !== null && effect.maxDepthReductionPct > 0 ? "text-emerald-300" : "text-slate-200"}`}>
                      {effect?.maxDepthReductionPct === null || effect === undefined ? "—" : `${effect.maxDepthReductionPct.toFixed(1)}% ↓`}
                    </p>
                    <p className="text-[9px] text-slate-500">baseline {fmtDepth(baseline.summary.maxDepthM, "m")}</p>
                  </div>
                </div>
                <ul className="space-y-1 rounded-lg bg-white/[0.03] p-2.5">
                  <p className="text-[9px] uppercase tracking-wide text-slate-500">Contributing parameters</p>
                  {r.evidence.map((e) => (
                    <li key={e.label} className="flex justify-between gap-2 text-[11px]">
                      <span className="text-slate-400">{e.label}</span>
                      <span className="mono text-slate-100">{e.value}</span>
                    </li>
                  ))}
                </ul>
                <div>
                  <p className="mb-1 text-[9px] uppercase tracking-wide text-slate-500">Recommended solution & explanation</p>
                  <p className="text-[11px] leading-snug text-slate-300">{r.expectedEffect}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Suggested: {limits.label.toLowerCase()} = {r.suggestedValue} {limits.unit}. Assumes synthetic soil, drainage and terrain parameters; cost, land and maintenance are not modelled.
                  </p>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[9px] text-slate-500">{r.provenance}</span>
                  <Button size="sm" variant="secondary" onClick={() => applyOne(r.interventionKey, r.suggestedValue, r.title)}>
                    Apply to scenario
                  </Button>
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}

      <div data-tour="advisor-limits">
      <Disclosure title="How the advisor decides (rules, thresholds and honesty notes)" icon={<BookOpen className="h-4 w-4 text-cyan-300" aria-hidden="true" />}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Recommendation rules</caption>
            <thead>
              <tr className="text-slate-400">
                <th scope="col" className="pb-2 font-medium">Category</th>
                <th scope="col" className="pb-2 font-medium">Trigger</th>
                <th scope="col" className="pb-2 font-medium">Suggested hypothetical action</th>
              </tr>
            </thead>
            <tbody>
              {RECOMMENDATION_RULES.map((rule) => (
                <tr key={rule.category} className="border-t border-cyan-300/10 align-top">
                  <td className="py-2 pr-3 text-slate-200">{CATEGORY_LABEL[rule.category]}</td>
                  <td className="py-2 pr-3 text-slate-400">{rule.trigger}</td>
                  <td className="py-2 text-slate-400">{rule.suggestion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 space-y-1.5 text-[11px] text-slate-400">
          <p className="flex items-start gap-2"><FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" /> “Model-measured” values are produced by re-running the simulation engine with only that intervention applied. They are not promised outcomes, and they are not validated field results.</p>
          <p>Priority = severity from peak depth (0–60) plus rule weight, capped at 100. Applying all suggestions averages each intervention across the flagged zones. The advisor is rule-based, not a trained machine-learning model.</p>
          <p>Because inputs are synthetic and spatially uniform, conclusions should be read as relative comparisons under identical rainfall, not absolute flood predictions. {recommendations.length > 0 ? `${fmtPct(recommendations[0].priority / 100)} is the highest current priority.` : ""}</p>
        </div>
      </Disclosure>
      </div>
    </div>
  );
}
