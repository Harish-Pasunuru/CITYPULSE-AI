"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Eye, GitCompare, Maximize, Minimize, Sparkles, Wrench } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useSimulationBundle } from "@/hooks/useSimulation";
import { CityViewport } from "@/components/city3d/CityViewport";
import { Badge, Button, GlassPanel, RangeField, SectionHeader, Tabs, Toggle } from "@/components/ui/Primitives";
import { HeatGrid } from "@/components/charts/Charts";
import { COMPARISON_METRICS } from "@/lib/simulation/engine";
import { DEPTH_CLASS_COLORS, classifyDepth } from "@/lib/risk";
import { fmtDepth, fmtInt, fmtSimClock, fmtVolume } from "@/lib/format";
import { INTERVENTION_LIMITS, ZERO_INTERVENTIONS } from "@/lib/simulation/presets";
import { interventionsFromRecommendations } from "@/lib/recommendations";
import type { ComparisonMode, InterventionKey, VulnerabilityClass } from "@/lib/types";

const VULN_ORDER: VulnerabilityClass[] = ["Low", "Moderate", "High", "Severe"];

export function ComparisonView() {
  const { city, baseline, scenario, recommendations } = useSimulationBundle();
  const interventions = useAppStore((s) => s.interventions);
  const setInterventions = useAppStore((s) => s.setInterventions);
  const resetInterventions = useAppStore((s) => s.resetInterventions);
  const timelineStep = useAppStore((s) => s.timelineStep);
  const setTimelineStep = useAppStore((s) => s.setTimelineStep);
  const prefs = useAppStore((s) => s.prefs);
  const pushToast = useAppStore((s) => s.pushToast);
  const [mode, setMode] = useState<ComparisonMode>("split");
  const [split, setSplit] = useState(50);
  const [showAfter, setShowAfter] = useState(true);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const maxStep = scenario.steps.length - 1;
  const t = Math.min(Math.max(0, timelineStep), maxStep);
  const hasInterventions = Object.values(interventions).some((v) => v > 0);

  const metrics = useMemo(
    () =>
      COMPARISON_METRICS.map((m) => {
        const before = m.read(baseline);
        const after = m.read(scenario);
        return {
          key: m.key,
          label: m.label,
          unit: m.unit,
          before,
          after,
          change: after - before,
          reduction: before > 0 ? ((before - after) / before) * 100 : null,
        };
      }),
    [baseline, scenario],
  );

  const vulnBefore = VULN_ORDER.map((v) => baseline.summary.vulnerabilityCounts[v]);
  const vulnAfter = VULN_ORDER.map((v) => scenario.summary.vulnerabilityCounts[v]);
  const roadOrder = ["low", "moderate", "high", "inaccessible"] as const;

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void el.requestFullscreen?.().catch(() => pushToast("error", "Fullscreen is not available in this browser."));
  };

  const heat = (result: typeof baseline) =>
    result.zones.map((z) => ({
      label: z.zoneId.split("-")[1],
      value: z.peakDepthM.toFixed(2),
      color: DEPTH_CLASS_COLORS[classifyDepth(z.peakDepthM)],
      ariaLabel: `${z.locality}: peak depth ${z.peakDepthM.toFixed(2)} m`,
    }));

  const modeTabs = [
    { id: "split", label: "Two synced views" },
    { id: "slider", label: "Split slider" },
    { id: "toggle", label: "Single view" },
  ];

  return (
    <div className={`space-y-4 ${fullscreen ? "overflow-auto bg-[#040b16] p-3" : ""}`} ref={wrapRef}>
      <SectionHeader
        title="Before / After comparison"
        subtitle="Identical rainfall, terrain and starting state. Only the hypothetical interventions differ. All differences are calculated by the simulation engine."
        icon={<GitCompare className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={
          <>
            <Badge tone="warn">Hypothetical interventions</Badge>
            <Button size="sm" variant="secondary" icon={fullscreen ? Minimize : Maximize} onClick={toggleFullscreen}>
              {fullscreen ? "Exit fullscreen" : "Fullscreen"}
            </Button>
          </>
        }
      />

      <GlassPanel className="flex flex-wrap items-center gap-3 p-2.5" data-tour="compare-modes">
        <Tabs items={modeTabs} value={mode} onChange={(v) => setMode(v as ComparisonMode)} label="Comparison mode" />
        {mode === "slider" ? (
          <div className="min-w-[14rem] flex-1">
            <RangeField label="Before ← → after" value={split} min={0} max={100} step={1} format={(v) => `${v}%`} onChange={setSplit} />
          </div>
        ) : mode === "toggle" ? (
          <div className="flex gap-1 rounded-xl bg-white/5 p-1" role="group" aria-label="Show before or after">
            <button type="button" aria-pressed={!showAfter} onClick={() => setShowAfter(false)} className={`focusable rounded-lg px-3 py-1.5 text-xs font-medium ${!showAfter ? "bg-cyan-400/20 text-cyan-100" : "text-slate-400"}`}>Before</button>
            <button type="button" aria-pressed={showAfter} onClick={() => setShowAfter(true)} className={`focusable rounded-lg px-3 py-1.5 text-xs font-medium ${showAfter ? "bg-cyan-400/20 text-cyan-100" : "text-slate-400"}`}>After</button>
          </div>
        ) : (
          <p className="text-[11px] text-slate-400">Both views share one camera. Orbit, zoom or pan either side; the other follows.</p>
        )}
        <div className="ml-auto flex items-center gap-3">
          <div className="hidden sm:block">
            <Toggle label="Low-performance mode" checked={mode !== "split"} onChange={(v) => setMode(v ? "toggle" : "split")} />
          </div>
          <div className="text-right">
            <p className="text-[9px] uppercase tracking-wider text-slate-500">Timeline</p>
            <p className="mono text-sm text-cyan-200">{fmtSimClock(scenario.steps[t].minute)}</p>
          </div>
        </div>
      </GlassPanel>

      {mode === "split" ? (
        <div className={`grid gap-3 ${fullscreen ? "h-[calc(100vh-12rem)]" : "h-[56vh] min-h-[420px]"} md:grid-cols-2`}>
          <div className="relative min-h-[300px]" data-tour="compare-baseline">
            <CityViewport city={city} result={baseline} step={t} mode="explore" syncId="cmp-before" minimal={false} />
            <div className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2">
              <Badge tone="muted" className="pointer-events-auto">Before · baseline</Badge>
            </div>
          </div>
          <div className="relative min-h-[300px]" data-tour="compare-intervention">
            <CityViewport city={city} result={scenario} step={t} mode="explore" syncId="cmp-after" minimal={false} />
            <div className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2">
              <Badge tone="cyan" className="pointer-events-auto">After · hypothetical</Badge>
            </div>
          </div>
        </div>
      ) : mode === "slider" ? (
        <div className={`${fullscreen ? "h-[calc(100vh-12rem)]" : "h-[58vh] min-h-[440px]"}`}>
          <CityViewport city={city} result={scenario} baseline={baseline} step={t} split={split / 100} mode="compare" />
        </div>
      ) : (
        <div className={`${fullscreen ? "h-[calc(100vh-12rem)]" : "h-[58vh] min-h-[440px]"}`}>
          <CityViewport city={city} result={showAfter ? scenario : baseline} step={t} mode="explore" />
        </div>
      )}

      <GlassPanel className="flex flex-wrap items-center gap-3 p-2.5">
        <span className="text-[11px] text-slate-400">Time position</span>
        <input
          type="range"
          className="cp-range min-w-[12rem] flex-1"
          min={0}
          max={maxStep}
          value={t}
          aria-label="Comparison timeline position"
          aria-valuetext={fmtSimClock(scenario.steps[t].minute)}
          style={{ ["--pct" as string]: `${(t / Math.max(1, maxStep)) * 100}%` }}
          onChange={(e) => setTimelineStep(Number(e.target.value))}
        />
        <Button size="sm" variant="ghost" onClick={() => setTimelineStep(maxStep)}>Jump to horizon</Button>
      </GlassPanel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-3">
          <GlassPanel className="space-y-2 p-3.5" data-tour="compare-metrics">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-white">Calculated comparison</h2>
              <Badge tone="violet" className="ml-auto">Engine output</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[30rem] text-left text-[11px]">
                <caption className="sr-only">Baseline and hypothetical scenario metrics, calculated by the simulation engine</caption>
                <thead>
                  <tr className="text-slate-400">
                    <th scope="col" className="pb-1.5 font-medium">Metric</th>
                    <th scope="col" className="pb-1.5 text-right font-medium">Before</th>
                    <th scope="col" className="pb-1.5 text-right font-medium">After</th>
                    <th scope="col" className="pb-1.5 text-right font-medium">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.map((m) => {
                    const fmt = (v: number) => (m.unit === "m³" ? fmtVolume(v, prefs.volumeUnit) : m.unit === "m" ? fmtDepth(v, prefs.depthUnit) : fmtInt(v));
                    const good = m.reduction !== null && m.reduction > 0;
                    return (
                      <tr key={m.key} className="border-t border-cyan-300/10 align-top">
                        <th scope="row" className="py-1.5 pr-2 font-normal text-slate-300">{m.label}</th>
                        <td className="mono py-1.5 text-right text-slate-200">{fmt(m.before)}</td>
                        <td className="mono py-1.5 text-right text-slate-200">{fmt(m.after)}</td>
                        <td className={`mono py-1.5 text-right ${good ? "text-emerald-300" : m.change > 0 ? "text-red-300" : "text-slate-400"}`}>
                          <span className="inline-flex items-center gap-0.5">
                            {m.change === 0 ? null : m.change < 0 ? <ArrowDownRight className="h-3 w-3" aria-hidden="true" /> : <ArrowUpRight className="h-3 w-3" aria-hidden="true" />}
                            {m.reduction === null ? "—" : `${m.reduction.toFixed(1)}%`}
                          </span>
                          <span className="sr-only"> change {m.change.toFixed(2)} {m.unit}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!hasInterventions ? (
              <p className="rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11px] text-slate-400">
                No hypothetical intervention is set, so before and after are identical. Apply advisor suggestions or move the sliders.
              </p>
            ) : null}
          </GlassPanel>

          <div className="grid gap-3 lg:grid-cols-2">
            <GlassPanel className="space-y-2 p-3">
              <h2 className="font-display text-xs font-semibold text-white">Before · peak depth</h2>
              <HeatGrid items={heat(baseline)} />
            </GlassPanel>
            <GlassPanel className="space-y-2 p-3">
              <h2 className="font-display text-xs font-semibold text-white">After · peak depth</h2>
              <HeatGrid items={heat(scenario)} />
            </GlassPanel>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <GlassPanel className="space-y-2 p-3.5">
              <h2 className="font-display text-sm font-semibold text-white">Vulnerability change</h2>
              <table className="w-full text-left text-[11px]">
                <caption className="sr-only">Zone counts by vulnerability class, before and after</caption>
                <tbody>
                  {VULN_ORDER.map((v, i) => (
                    <tr key={v} className="border-t border-cyan-300/10">
                      <th scope="row" className="py-1 font-normal text-slate-300">{v}</th>
                      <td className="mono py-1 text-right text-slate-300">{vulnBefore[i]}</td>
                      <td className="py-1 text-center text-slate-500">→</td>
                      <td className="mono py-1 text-right text-slate-100">{vulnAfter[i]}</td>
                      <td className="mono py-1 text-right text-[10px] text-slate-400">{vulnAfter[i] - vulnBefore[i] > 0 ? "+" : ""}{vulnAfter[i] - vulnBefore[i]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </GlassPanel>
            <GlassPanel className="space-y-2 p-3.5">
              <h2 className="font-display text-sm font-semibold text-white">Road accessibility (model)</h2>
              <table className="w-full text-left text-[11px]">
                <caption className="sr-only">Road access counts before and after</caption>
                <tbody>
                  {roadOrder.map((r) => (
                    <tr key={r} className="border-t border-cyan-300/10">
                      <th scope="row" className="py-1 font-normal text-slate-300">{r === "inaccessible" ? "Potentially inaccessible" : r}</th>
                      <td className="mono py-1 text-right text-slate-300">{baseline.summary.roadCounts[r]}</td>
                      <td className="py-1 text-center text-slate-500">→</td>
                      <td className="mono py-1 text-right text-slate-100">{scenario.summary.roadCounts[r]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[10px] text-slate-500">Illustrative depth thresholds, not verified safety information or evacuation guidance.</p>
            </GlassPanel>
          </div>
        </div>

        <aside className="space-y-3">
          <GlassPanel className="space-y-3 p-3.5">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-white">Virtual interventions</h2>
            </div>
            <p className="text-[11px] text-amber-100/80">Hypothetical improvements only, not built projects.</p>
            {(Object.keys(INTERVENTION_LIMITS) as InterventionKey[]).map((key) => {
              const lim = INTERVENTION_LIMITS[key];
              return (
                <RangeField
                  key={key}
                  label={lim.label}
                  value={interventions[key]}
                  min={lim.min}
                  max={lim.max}
                  step={lim.step}
                  format={(v) => (key.includes("M3") ? `${fmtInt(v)} ${lim.unit}` : `${v} ${lim.unit.includes("%") ? "%" : "pts"}`)}
                  onChange={(v) => setInterventions({ [key]: v })}
                />
              );
            })}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" icon={Sparkles} onClick={() => setInterventions(interventionsFromRecommendations(recommendations))} disabled={recommendations.length === 0}>
                Apply advisor suggestions
              </Button>
              <Button size="sm" variant="ghost" onClick={resetInterventions} disabled={!hasInterventions}>Reset</Button>
            </div>
          </GlassPanel>

          <GlassPanel className="space-y-2 p-3.5 text-[11px] leading-relaxed text-slate-400">
            <h2 className="font-display text-sm font-semibold text-white">Assumptions & limitations</h2>
            <ul className="list-disc space-y-1 pl-4">
              <li>Both runs share rainfall, duration, terrain and initial conditions; only interventions differ.</li>
              <li>Interventions are virtual. Cost, land and maintenance are not modelled.</li>
              <li>Zones are 1 km² synthetic cells; sub-zone flow paths are not represented.</li>
              <li>Results are illustrative, not forecasts, and are not validated against flood records.</li>
              <li>Baseline definition: drainage capacity change {ZERO_INTERVENTIONS.drainageCapacityIncreasePct}%, no added storage.</li>
            </ul>
            <p className="mono text-[10px] text-slate-500">Scenario peak {fmtVolume(scenario.summary.peakTotalVolumeM3, prefs.volumeUnit)} · baseline {fmtVolume(baseline.summary.peakTotalVolumeM3, prefs.volumeUnit)}</p>
          </GlassPanel>
        </aside>
      </div>
    </div>
  );
}
