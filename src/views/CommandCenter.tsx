"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  Box,
  CloudRain,
  Droplets,
  Gauge,
  GitCompare,
  Lightbulb,
  MapPin,
  Presentation,
  ShieldAlert,
  Sparkles,
  ThermometerSun,
  Waves,
  Wind,
} from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useSimulationBundle } from "@/hooks/useSimulation";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { refreshEarthquakes, refreshWeather } from "@/lib/api";
import { CITY_PROFILES } from "@/lib/cities";
import { DEPTH_CLASS_COLORS, VULNERABILITY_MODEL } from "@/lib/risk";
import { fmtDateTime, fmtDepth, fmtInt, fmtPct, fmtRain, fmtSimClock, fmtTemp, fmtVolume } from "@/lib/format";
import { Badge, Button, GlassPanel, SectionHeader } from "@/components/ui/Primitives";
import { DataCard } from "@/components/ui/DataCard";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { BarRows, LineChart } from "@/components/charts/Charts";
import { CityPlanMap, PlanLegend } from "@/components/charts/CityPlanMap";
import { CityPreviewSVG } from "@/components/city3d/CityPreviewSVG";
import { RoadGuardPanel } from "@/components/roadguard/RoadGuardPanel";
import { locationLabel } from "@/lib/location";
import { INDIA_REGION_BOX, inBox } from "@/lib/utils";
import { RAIN_PRESETS } from "@/lib/simulation/presets";
import { requestAnalysis } from "@/lib/ai/api";
import { loadGeographicDataset } from "@/lib/geo/geographic";
import { toAnalysisDataset } from "@/lib/ai/geographic-context";
import { AIAnalysis } from "@/components/ai/AIAnalysis";
import type { AiUsage } from "@/lib/ai/types";
import type { DataState, QuakeFeed, VulnerabilityClass, WeatherSnapshot } from "@/lib/types";

const EMPTY_WEATHER: DataState<WeatherSnapshot> = {
  status: "idle",
  origin: "none",
  data: null,
  source: "Open-Meteo forecast API",
  lastSuccessAt: null,
  error: null,
};

const EMPTY_QUAKES: DataState<QuakeFeed> = {
  status: "idle",
  origin: "none",
  data: null,
  source: "USGS Earthquake Hazards Program",
  lastSuccessAt: null,
  error: null,
};

const VULN_COLORS: Record<VulnerabilityClass, string> = {
  Low: "#34d399",
  Moderate: "#fbbf24",
  High: "#f97316",
  Severe: "#ef4444",
};

function StatCard({
  label,
  value,
  format,
  sub,
  icon: Icon,
  tone,
  reduce,
}: {
  label: string;
  value: number;
  format: (v: number) => string;
  sub: string;
  icon: typeof Waves;
  tone: "cyan" | "warn" | "bad" | "ok" | "violet";
  reduce: boolean;
}) {
  const toneCls = {
    cyan: "text-cyan-300 bg-cyan-400/10 ring-cyan-300/20",
    warn: "text-amber-300 bg-amber-400/10 ring-amber-300/20",
    bad: "text-red-300 bg-red-500/10 ring-red-300/20",
    ok: "text-emerald-300 bg-emerald-400/10 ring-emerald-300/20",
    violet: "text-violet-300 bg-violet-400/10 ring-violet-300/20",
  }[tone];
  return (
    <GlassPanel className="card-lift flex min-w-0 flex-col gap-1.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[10px] font-medium uppercase tracking-[0.09em] text-slate-400">{label}</p>
        <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg ring-1 ${toneCls}`}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
      <p className="font-display mono truncate text-[1.35rem] font-semibold leading-none text-white">
        <AnimatedNumber value={value} format={format} reduce={reduce} />
      </p>
      <p className="truncate text-[10px] text-slate-400" title={sub}>{sub}</p>
    </GlassPanel>
  );
}

function Donut({ segments, total, centerLabel, centerValue }: { segments: Array<{ label: string; value: number; color: string }>; total: number; centerLabel: string; centerValue: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const arcs = segments.reduce<{ items: Array<{ label: string; value: number; color: string; dash: number; offset: number }>; offset: number }>(
    (acc, sg) => {
      const dash = (total > 0 ? sg.value / total : 0) * c;
      return { items: [...acc.items, { ...sg, dash, offset: acc.offset }], offset: acc.offset + dash };
    },
    { items: [], offset: 0 },
  ).items;
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 110 110" className="h-[104px] w-[104px] shrink-0" role="img" aria-label={`${centerLabel}: ${centerValue}`}>
        <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(125,211,252,0.12)" strokeWidth="12" />
        {arcs.map((s) => (
          <circle
            key={s.label}
            cx="55"
            cy="55"
            r={r}
            fill="none"
            stroke={s.color}
            strokeWidth="12"
            strokeLinecap="butt"
            strokeDasharray={`${s.dash} ${c - s.dash}`}
            strokeDashoffset={-s.offset}
            transform="rotate(-90 55 55)"
          />
        ))}
        <text x="55" y="51" textAnchor="middle" fontSize="16" fontWeight="600" fill="#e6f0fb" className="mono">{centerValue}</text>
        <text x="55" y="66" textAnchor="middle" fontSize="8" fill="#94a3b8">{centerLabel}</text>
      </svg>
      <ul className="min-w-0 space-y-1 text-[10px]">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5 text-slate-300">
            <span className="legend-swatch shrink-0" style={{ background: s.color }} aria-hidden="true" />
            <span className="truncate">{s.label}</span>
            <span className="mono ml-auto text-slate-100">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CommandCenterView() {
  const cityId = useAppStore((s) => s.cityId);
  const activeLocation = useAppStore((s) => s.activeLocation);
  const view = useAppStore((s) => s.view);
  void view;
  const prefs = useAppStore((s) => s.prefs);
  const weatherState = useAppStore((s) => s.weather[activeLocation.id]) ?? EMPTY_WEATHER;
  const quakeState = useAppStore((s) => s.quakes) ?? EMPTY_QUAKES;
  const notifications = useAppStore((s) => s.notifications);
  const setView = useAppStore((s) => s.setView);
  const startPresentation = useAppStore((s) => s.startPresentation);
  const params = useAppStore((s) => s.params);
  const interventions = useAppStore((s) => s.interventions);
  const selectZone = useAppStore((s) => s.selectZone);
  const { city, baseline, scenario, recommendations } = useSimulationBundle();
  const weather = weatherState.data;
  const s = scenario.summary;
  const reduce = useReducedMotion(prefs.reducedMotion);
  const presetLabel = RAIN_PRESETS.find((p) => p.id === params.presetId)?.label ?? "Custom scenario";
  const hasInterventions = Object.values(interventions).some((v) => v > 0);
  const [analysis, setAnalysis] = useState<{
    analysis: string;
    model: string;
    dataStatus: "real-geographic" | "procedural-representative" | "unavailable";
    usage: AiUsage | null;
    generatedAt: string;
    contextKey: string;
  } | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<{ message: string; contextKey: string } | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const analysisContextKey = JSON.stringify({ activeLocation, params, interventions, weather });
  const analysisContextKeyRef = useRef(analysisContextKey);

  useEffect(() => {
    analysisContextKeyRef.current = analysisContextKey;
    analysisAbortRef.current?.abort();
    return () => analysisAbortRef.current?.abort();
  }, [analysisContextKey]);
  const currentAnalysis = analysis?.contextKey === analysisContextKey ? analysis : null;
  const currentAnalysisError = analysisError?.contextKey === analysisContextKey ? analysisError.message : null;

  const rainBars = useMemo(() => {
    const series = scenario.steps.slice(1).map((st, i) => {
      const prev = scenario.steps[i].cumRainfallM3;
      return { minute: st.minute, mm: ((st.cumRainfallM3 - prev) / (city.zones.length * 1_000_000)) * 1000 };
    });
    const max = Math.max(0.5, ...series.map((x) => x.mm));
    return { series, max };
  }, [scenario, city.zones.length]);

  const accumulation = scenario.steps.map((st) => st.totalVolumeM3);
  const drained = scenario.steps.map((st) => st.cumDrainedM3);
  const xTicks = scenario.steps.map((st, i) => ({ index: i, label: fmtSimClock(st.minute) })).filter((t) => t.index % 12 === 0 && t.index > 0);

  const vulnSegments = (Object.keys(VULN_COLORS) as VulnerabilityClass[]).map((v) => ({
    label: v,
    value: s.vulnerabilityCounts[v],
    color: VULN_COLORS[v],
  }));

  const depthRows = (["Low", "Moderate", "High", "Severe"] as const).map((cls) => {
    const count = scenario.zones.filter((z) => z.peakDepthM > 0 && z.depthClass === cls).length;
    return { label: `${cls} (${count})`, value: count, max: Math.max(1, s.zoneCount), color: DEPTH_CLASS_COLORS[cls], display: `${count} zones` };
  });

  const today = weather?.daily?.[0];

  const openZone = (index: number) => {
    selectZone(index);
    setView("simulator");
  };

  const generateAnalysis = async (): Promise<void> => {
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;
    const requestedContextKey = analysisContextKey;
    setAnalysisLoading(true);
    setAnalysis(null);
    setAnalysisError(null);
    try {
      const geographic = await loadGeographicDataset(activeLocation, { radiusM: 500, signal: controller.signal });
      if (analysisContextKeyRef.current !== requestedContextKey) return;
      const result = await requestAnalysis({
        location: {
          city: activeLocation.name,
          region: activeLocation.state || null,
          country: activeLocation.country,
          lat: activeLocation.lat,
          lon: activeLocation.lon,
        },
        weather: weather
          ? {
              temperatureC: weather.temperatureC,
              relativeHumidityPct: weather.relativeHumidityPct,
              precipitationMm: weather.precipitationMm,
              windSpeedKmh: weather.windSpeedKmh,
              source: weather.source,
              observedAt: weather.observedAt,
            }
          : null,
        scenario: {
          rainfallIntensityMmH: params.rainfallIntensityMmH,
          rainfallDurationMin: params.rainfallDurationMin,
          totalRainMm: (params.rainfallIntensityMmH * params.rainfallDurationMin) / 60,
          peakDepthM: scenario.summary.maxDepthM,
          meanDepthM: scenario.summary.endMeanDepthM,
          peakVolumeM3: scenario.summary.peakTotalVolumeM3,
          durationMin: params.horizonMin,
          interventionSummary:
            Object.entries(interventions).filter(([, value]) => value > 0).map(([key, value]) => `${key}=${value}`).join(", ") || "no interventions applied",
        },
        dataset: toAnalysisDataset(geographic),
        zones: scenario.zones.map((zone) => ({ id: zone.zoneId, depthM: zone.peakDepthM, riskLabel: zone.vulnerability })),
      }, controller.signal);
      if (analysisContextKeyRef.current === requestedContextKey) {
        setAnalysis({ ...result, generatedAt: new Date().toISOString(), contextKey: requestedContextKey });
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        if (analysisContextKeyRef.current === requestedContextKey) {
          setAnalysisError({
            message: error instanceof Error ? error.message : "The AI analysis could not be generated.",
            contextKey: requestedContextKey,
          });
        }
      }
    } finally {
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null;
        setAnalysisLoading(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Command Center"
        subtitle={`${locationLabel(activeLocation)}. Simulation grid: ${city.name}${city.syntheticLocation ? " (representative zones, assumed parameters)" : ""}. Results are illustrative and labelled; live weather and recorded earthquakes show their source and last successful update.`}
        actions={
          <div data-tour="command-actions">
          <>
            <Button variant="secondary" icon={Sparkles} onClick={() => void generateAnalysis()} disabled={analysisLoading}>
              {analysisLoading ? "Generating…" : "Explain with AI"}
            </Button>
            <Button variant="primary" icon={Box} iconRight={ArrowUpRight} onClick={() => setView("simulator")}>
              Open 3D simulator
            </Button>
            <Button variant="secondary" icon={GitCompare} className="hidden sm:inline-flex" onClick={() => setView("comparison")}>
              Compare
            </Button>
            <Button variant="secondary" icon={Presentation} onClick={startPresentation}>
              <span className="hidden sm:inline">Guided presentation</span>
              <span className="sm:hidden">Demo</span>
            </Button>
          </>
          </div>
        }
      />

      {currentAnalysisError ? (
        <p role="alert" className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-[11px] text-amber-100">
          {currentAnalysisError}
        </p>
      ) : null}
      {currentAnalysis ? (
        <AIAnalysis
          analysis={currentAnalysis.analysis}
          model={currentAnalysis.model}
          dataStatus={currentAnalysis.dataStatus}
          generatedAt={currentAnalysis.generatedAt}
          usage={currentAnalysis.usage}
          onClose={() => setAnalysis(null)}
        />
      ) : null}

      {/* Compact 5-column statistics on large screens */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5" data-tour="command-stats">
        <StatCard label="Rainfall scenario" value={params.rainfallIntensityMmH} format={(v) => `${v.toFixed(0)} mm/h`} sub={`${params.rainfallDurationMin} min · ${presetLabel}`} icon={CloudRain} tone="cyan" reduce={reduce} />
        <StatCard label="Peak water" value={s.peakTotalVolumeM3} format={(v) => fmtVolume(v, prefs.volumeUnit)} sub={hasInterventions ? "With hypothetical fixes" : "Baseline, no interventions"} icon={Waves} tone="violet" reduce={reduce} />
        <StatCard label="Max depth" value={s.maxDepthM} format={(v) => fmtDepth(v, prefs.depthUnit)} sub={`Zone ${s.maxDepthZoneId}`} icon={Gauge} tone="warn" reduce={reduce} />
        <StatCard label="Affected zones" value={s.affectedZones} format={(v) => `${Math.round(v)} / ${s.zoneCount}`} sub={`${s.highVulnerabilityZones} high or severe vulnerability`} icon={ShieldAlert} tone="bad" reduce={reduce} />
        <StatCard label="Drainage use" value={s.drainageUtilisation * 100} format={(v) => `${v.toFixed(0)}%`} sub="Share of outlet capacity used" icon={Droplets} tone="ok" reduce={reduce} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {/* 3D city preview */}
          <GlassPanel className="overflow-hidden">
            <div className="relative">
              <CityPreviewSVG city={city} result={scenario} height={268} night={prefs.sceneTimeOfDay === "night"} />
              <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
                <div className="glass pointer-events-auto max-w-[min(24rem,70%)] px-3 py-2">
                  <p className="font-display flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Box className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Representative 3D city
                  </p>
                  <p className="text-[10px] leading-snug text-slate-300">
                    Procedural buildings, roads, flyovers, parks and water bodies. Not an exact reconstruction of actual infrastructure.
                  </p>
                </div>
                <div className="pointer-events-auto flex flex-wrap gap-1.5">
                  <Badge tone="violet">Simulated · peak depth</Badge>
                  <Badge tone="muted">Intro plays once</Badge>
                </div>
              </div>
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="cyan" className="mono">{fmtSimClock(params.horizonMin)}</Badge>
                  <Badge tone="muted">{city.zones.length} zones</Badge>
                  <Badge tone="muted">Water drawn ×10</Badge>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="secondary" icon={GitCompare} onClick={() => setView("comparison")}>
                    Compare
                  </Button>
                  <Button size="sm" variant="primary" icon={Box} iconRight={ArrowUpRight} onClick={() => setView("simulator")}>
                    Open simulator
                  </Button>
                </div>
              </div>
            </div>
          </GlassPanel>
          <p className="text-[10px] leading-snug text-slate-500">
            Preview uses the {city.name} zone model{city.syntheticLocation ? " (representative zones, assumed parameters)" : ""}. Real building footprints, roads and terrain load in the 3D Simulator&apos;s <span className="text-slate-400">Real geographic data</span> mode.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <GlassPanel className="space-y-2 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">Rainfall profile</h2>
                  <p className="text-[10px] text-slate-400">{params.rainfallIntensityMmH} mm/h for {params.rainfallDurationMin} min · per 5-minute step</p>
                </div>
                <Badge tone="cyan" className="mono">{fmtRain((params.rainfallIntensityMmH * params.rainfallDurationMin) / 60, prefs.rainfallUnit)}</Badge>
              </div>
              <div className="flex h-[86px] items-end gap-[3px]" role="img" aria-label={`Rainfall per five-minute step, peak ${rainBars.max.toFixed(1)} millimetres`}>
                {rainBars.series.map((b) => (
                  <div
                    key={b.minute}
                    className="flex-1 rounded-t bg-gradient-to-t from-blue-600/80 to-cyan-300"
                    style={{ height: `${Math.max(2, (b.mm / rainBars.max) * 100)}%` }}
                    title={`${fmtSimClock(b.minute)}: ${b.mm.toFixed(2)} mm`}
                  />
                ))}
              </div>
              <p className="text-[10px] text-slate-500">Constant-intensity illustrative storm. Not an IMD classification or a forecast.</p>
            </GlassPanel>

            <GlassPanel className="space-y-2 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">Risk distribution</h2>
                  <p className="text-[10px] text-slate-400">Zones by illustrative vulnerability class</p>
                </div>
                <Badge tone="violet">{s.highVulnerabilityZones} high+</Badge>
              </div>
              <Donut segments={vulnSegments} total={s.zoneCount} centerLabel="zones" centerValue={String(s.zoneCount)} />
              <div className="space-y-1.5 pt-1">
                <BarRows rows={depthRows} />
              </div>
            </GlassPanel>
          </div>
        </div>

        <div className="grid min-w-0 gap-4">
          <div data-tour="command-weather">
          <DataCard
            title={`Weather · ${weather?.locationName ?? locationLabel(activeLocation)}`}
            icon={CloudRain}
            state={weatherState}
            onRefresh={() => void refreshWeather()}
            emptyText="Weather has not been requested yet."
          >
            {(w) => {
              const next = w.hourly.slice(0, 12);
              const maxP = Math.max(0.2, ...next.map((h) => h.precipitationMm));
              return (
                <div className="space-y-2.5">
                  <div className="flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-2xl font-semibold leading-none text-white">{fmtTemp(w.temperatureC, prefs.temperatureUnit)}</p>
                      <p className="mt-1 truncate text-[10px] text-slate-400">
                        {today ? `${fmtInt(today.minTempC)}–${fmtInt(today.maxTempC)}° · rain ${fmtRain(today.precipitationMm, prefs.rainfallUnit)}` : `Observed ${w.observedAt.replace("T", " ")}`}
                      </p>
                    </div>
                    <dl className="grid grid-cols-3 gap-1.5 text-center text-[10px] text-slate-300">
                      <div><dt className="sr-only">Humidity</dt><dd className="mono"><Droplets className="mx-auto mb-0.5 h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />{w.relativeHumidityPct}%</dd></div>
                      <div><dt className="sr-only">Precipitation</dt><dd className="mono"><CloudRain className="mx-auto mb-0.5 h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />{fmtRain(w.precipitationMm, prefs.rainfallUnit)}</dd></div>
                      <div><dt className="sr-only">Wind</dt><dd className="mono"><Wind className="mx-auto mb-0.5 h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />{Math.round(w.windSpeedKmh)}</dd></div>
                    </dl>
                  </div>
                  <div className="flex h-11 items-end gap-1" role="img" aria-label="Next 12 hours precipitation">
                    {next.map((h) => (
                      <div
                        key={h.time}
                        className="flex-1 rounded-t bg-gradient-to-t from-blue-600 to-cyan-300/80 transition-[height] duration-500"
                        style={{ height: `${Math.max(6, (h.precipitationMm / maxP) * 100)}%` }}
                        title={`${h.time.slice(11, 16)}: ${h.precipitationMm} mm, ${h.probabilityPct}% probability`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {w.daily.slice(0, 4).map((d) => (
                      <div key={d.date} className="rounded-lg border border-cyan-300/10 bg-white/[0.02] px-1 py-1 text-center" title={`${d.date}: max ${d.maxTempC}°C, rain ${d.precipitationMm} mm`}>
                        <p className="text-[9px] uppercase text-slate-500">{new Date(d.date).toLocaleDateString("en-IN", { weekday: "short" })}</p>
                        <p className="mono text-[11px] text-slate-100">{fmtInt(d.maxTempC)}°</p>
                        <p className="mono text-[9px] text-cyan-300">{d.precipitationMm.toFixed(1)}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[9px] text-slate-500">Source: {w.source}. Hourly + 7-day forecast.</p>
                </div>
              );
            }}
          </DataCard>
          </div>

          <GlassPanel className="space-y-2 p-3.5" data-tour="command-plan">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-1.5 text-sm font-semibold text-white">
                <MapPin className="h-4 w-4 text-cyan-300" aria-hidden="true" /> City plan preview
              </h2>
              <Button size="sm" variant="ghost" onClick={() => setView("cities")}>Open map</Button>
            </div>
            <CityPlanMap city={city} depthByZone={scenario.zones.map((z) => z.peakDepthM)} height={260} showLabels={false} onSelectZone={openZone} />
            <PlanLegend />
            <p className="text-[9px] text-slate-500">Select a zone to open it in the simulator.</p>
          </GlassPanel>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <GlassPanel className="space-y-2 p-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Top recommendations</h2>
            <Button size="sm" variant="ghost" icon={Lightbulb} onClick={() => setView("advisor")}>Advisor</Button>
          </div>
          {recommendations.length === 0 ? (
            <p className="text-[11px] text-slate-400">No zone exceeds the moderate depth threshold for this scenario.</p>
          ) : (
            <ol className="space-y-1.5">
              {recommendations.slice(0, 3).map((r) => (
                <li key={r.id} className="rounded-lg border border-cyan-300/10 bg-white/[0.02] p-2">
                  <p className="truncate text-[11px] font-semibold text-slate-100">{r.title}</p>
                  <p className="text-[10px] text-slate-400">{r.locality} · priority {r.priority}/100</p>
                </li>
              ))}
            </ol>
          )}
        </GlassPanel>

        <div data-tour="roadguard">
          <RoadGuardPanel compact />
        </div>

        <div data-tour="command-seismic">
        <GlassPanel className="space-y-2 p-3.5">
          <h2 className="font-display flex items-center gap-1.5 text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Recorded earthquakes
          </h2>
          <p className="text-[11px] text-slate-300">
            <span className="mono text-white">{quakeState.data?.events.filter((e) => inBox(e.lat, e.lon, INDIA_REGION_BOX)).length ?? "—"}</span> M4.5+ events in India and surroundings (7 days)
          </p>
          <p className="text-[10px] text-slate-500">Recorded USGS catalogue data. Not an early warning.</p>
          <Button size="sm" variant="ghost" onClick={() => { void refreshEarthquakes(); setView("earthquakes"); }}>Open monitor</Button>
        </GlassPanel>
        </div>

        <GlassPanel className="space-y-2 p-3.5">
          <h2 className="font-display text-sm font-semibold text-white">Water balance</h2>
          <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
            <dt className="text-slate-400">Rain fallen</dt>
            <dd className="mono text-right text-slate-100">{fmtInt(s.totalRainfallM3)} m³</dd>
            <dt className="text-slate-400">Infiltrated</dt>
            <dd className="mono text-right text-slate-100">{fmtInt(s.totalInfiltratedM3)} m³</dd>
            <dt className="text-slate-400">Drained</dt>
            <dd className="mono text-right text-slate-100">{fmtInt(s.totalDrainedM3)} m³</dd>
            <dt className="text-slate-400">Harvested</dt>
            <dd className="mono text-right text-slate-100">{fmtInt(s.totalHarvestedM3)} m³</dd>
          </dl>
          <Badge tone={scenario.conservation.passed ? "ok" : "bad"}>
            Conservation {scenario.conservation.passed ? "passed" : "failed"} · ε {scenario.conservation.relativeResidual.toExponential(1)}
          </Badge>
        </GlassPanel>

        <GlassPanel className="space-y-2 p-3.5">
          <h2 className="font-display text-sm font-semibold text-white">Recent notifications</h2>
          {notifications.length === 0 ? (
            <p className="text-[11px] text-slate-400">No notifications yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {notifications.slice(0, 3).map((n) => (
                <li key={n.id} className="text-[11px]">
                  <p className={n.read ? "text-slate-400" : "font-medium text-slate-100"}>{n.title}</p>
                  <p className="text-[9px] text-slate-500">{n.source} · {fmtDateTime(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="ghost" onClick={() => useAppStore.getState().setNotificationsOpen(true)}>Open notifications</Button>
        </GlassPanel>
      </div>

      <GlassPanel className="flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] text-slate-400">
          <span className="flex items-center gap-1.5"><ThermometerSun className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" /> {activeLocation.name} centre {activeLocation.lat.toFixed(3)}°N, {activeLocation.lon.toFixed(3)}°E</span>
          <span>{activeLocation.elevationM !== null ? `DEM elevation ${Math.round(activeLocation.elevationM)} m (Open-Meteo)` : "DEM elevation not sampled for this location"}</span>
          <span>{city.zones.length} synthetic 1 km² zones</span>
          <span>Vulnerability weights: depth {VULNERABILITY_MODEL.depthWeight} · density {VULNERABILITY_MODEL.densityWeight}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="cyan">{scenario.summary.roadCounts.inaccessible} roads potentially inaccessible (model)</Badge>
          <Badge tone="muted">{fmtPct(scenario.summary.peakMeanDepthM > 0 ? scenario.summary.affectedZones / scenario.summary.zoneCount : 0)} zones affected at peak</Badge>
        </div>
      </GlassPanel>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduce ? 0 : 0.4 }} className="text-center text-[10px] text-slate-600">
        Forecast: {weather ? fmtDateTime(weatherState.lastSuccessAt) : "not loaded"} · Earthquake feed: {fmtDateTime(quakeState.lastSuccessAt)}
      </motion.div>
    </div>
  );
}
