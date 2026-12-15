"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Box,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Gauge,
  Info,
  MapPin,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trees,
  Waves,
  Wrench,
  X,
  Activity,
  Route,
} from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useSimulationBundle } from "@/hooks/useSimulation";
import { CityViewport } from "@/components/city3d/CityViewport";
import { getCityGeometry } from "@/components/city3d/buildCity";
import { Badge, Button, Disclosure, Dropdown, GlassPanel, Kpi, RangeField, SectionHeader, Toggle, Tooltip } from "@/components/ui/Primitives";
import { HeatGrid, LineChart } from "@/components/charts/Charts";
import { DEPTH_CLASS_COLORS, DEPTH_CLASS_DESCRIPTIONS, ROAD_ACCESS_LABELS, classifyDepth, classifyRoadAccess, vulnerabilityClass } from "@/lib/risk";
import { fmtDepth, fmtInt, fmtPct, fmtRain, fmtSimClock, fmtVolume } from "@/lib/format";
import { HORIZON_OPTIONS, INTERVENTION_LIMITS, PARAM_LIMITS, RAIN_PRESETS, SPEED_OPTIONS } from "@/lib/simulation/presets";
import { interventionsFromRecommendations } from "@/lib/recommendations";
import { loadGeographicDataset } from "@/lib/geo/geographic";
import type { GeographicDataset } from "@/lib/types";
import type { HorizonMin, InterventionKey, PlaybackSpeed, RainPresetId } from "@/lib/types";

const PLAY_INTERVAL_MS = 400;

function zoneLabel(zoneId: string): string {
  return zoneId.split("-")[1] ?? zoneId;
}

const GEOGRAPHIC_STATUS: Record<string, string> = {
  loading: "Loading geographic data…",
  ready: "Real geographic data available",
  partial: "Partial geographic coverage",
  error: "Geographic data unavailable",
  idle: "Representative simulation mode",
};

export function SimulatorView() {
  const { city, baseline, scenario, recommendations } = useSimulationBundle();
  const activeLocation = useAppStore((state) => state.activeLocation);
  const params = useAppStore((s) => s.params);
  const setParams = useAppStore((s) => s.setParams);
  const applyPreset = useAppStore((s) => s.applyPreset);
  const interventions = useAppStore((s) => s.interventions);
  const setInterventions = useAppStore((s) => s.setInterventions);
  const resetInterventions = useAppStore((s) => s.resetInterventions);
  const timelineStep = useAppStore((s) => s.timelineStep);
  const setTimelineStep = useAppStore((s) => s.setTimelineStep);
  const playing = useAppStore((s) => s.playing);
  const setPlaying = useAppStore((s) => s.setPlaying);
  const speed = useAppStore((s) => s.playbackSpeed);
  const setSpeed = useAppStore((s) => s.setPlaybackSpeed);
  const resetTimeline = useAppStore((s) => s.resetTimeline);
  const selectedZoneIndex = useAppStore((s) => s.selectedZoneIndex);
  const selectZone = useAppStore((s) => s.selectZone);
  const selection = useAppStore((s) => s.selectedObject);
  const setSelection = useAppStore((s) => s.setSelectedObject);
  const prefs = useAppStore((s) => s.prefs);
  const saveScenario = useAppStore((s) => s.saveScenario);
  const setView = useAppStore((s) => s.setView);
  const [scenarioName, setScenarioName] = useState("");
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<"controls" | "stats" | null>(null);
  const [geographicPreference, setGeographicPreference] = useState<boolean | null>(null);
  const [geographicDataset, setGeographicDataset] = useState<GeographicDataset | null>(null);
  const [geographicKey, setGeographicKey] = useState<string | null>(null);
  const [geographicAttempt, setGeographicAttempt] = useState(0);
  const [geographicStatus, setGeographicStatus] = useState<"idle" | "ready" | "partial" | "error">("idle");

  const geo = useMemo(() => getCityGeometry(city), [city]);
  const geographicKeyCurrent =
    geographicDataset !== null && geographicKey === `${activeLocation.lat.toFixed(4)},${activeLocation.lon.toFixed(4)}`;
  // A newly chosen worldwide location starts in real-geographic mode; bundled presets
  // keep the user's current preference. `null` means "follow the default".
  const worldwideLocation = activeLocation.source === "search" || activeLocation.source === "gps";
  const geographicActive = geographicPreference ?? worldwideLocation;
  const geographicDisplayStatus =
    geographicActive && !geographicKeyCurrent && geographicStatus === "idle" ? "loading" : geographicStatus;
  const sceneDataset = geographicKeyCurrent ? geographicDataset : null;

  // Real-geography mode: fetch a bounded footprint dataset for the active location.
  // Cancellation is mandatory — a slow previous city must never render under the new one.
  useEffect(() => {
    if (!geographicActive) return;
    const controller = new AbortController();
    void loadGeographicDataset(activeLocation, { radiusM: 500, signal: controller.signal })
      .then((dataset) => {
        if (controller.signal.aborted) return;
        setGeographicDataset(dataset);
        setGeographicKey(`${activeLocation.lat.toFixed(4)},${activeLocation.lon.toFixed(4)}`);
        setGeographicStatus(dataset.partial ? "partial" : "ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setGeographicStatus("error");
        console.warn("Geographic dataset unavailable:", error instanceof Error ? error.message : error);
      });
    return () => controller.abort();
  }, [geographicActive, activeLocation, geographicAttempt]);
  const maxStep = scenario.steps.length - 1;
  const t = Math.min(Math.max(0, timelineStep), maxStep);
  const snap = scenario.steps[t];
  const meanDepthNow = snap.zoneDepthM.reduce((a, b) => a + b, 0) / snap.zoneDepthM.length;
  const maxDepthNow = Math.max(...snap.zoneDepthM);
  const raining = params.rainfallIntensityMmH > 0 && snap.minute < params.rainfallDurationMin;
  const status = playing ? "Running" : t === maxStep && t > 0 ? "Complete" : t === 0 ? "Ready" : "Paused";
  const statusTone = playing ? "cyan" : t === maxStep && t > 0 ? "ok" : "muted";

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const st = useAppStore.getState();
      const max = st.params.horizonMin / 5;
      const next = st.timelineStep + st.playbackSpeed;
      if (next >= max) {
        st.setTimelineStep(max);
        st.setPlaying(false);
      } else {
        st.setTimelineStep(next);
      }
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [playing]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (t >= maxStep) setTimelineStep(0);
    setPlaying(true);
  };

  const zoneHeat = scenario.zones.map((z, i) => {
    const depth = snap.zoneDepthM[i];
    return {
      label: zoneLabel(z.zoneId),
      value: depth.toFixed(2),
      color: DEPTH_CLASS_COLORS[classifyDepth(depth)],
      ariaLabel: `${z.locality}: simulated depth ${depth.toFixed(2)} m at ${fmtSimClock(snap.minute)}, class ${classifyDepth(depth)}`,
    };
  });

  const selectedZone = selectedZoneIndex !== null ? city.zones[selectedZoneIndex] : null;
  const zoneOutcome = selectedZoneIndex !== null ? scenario.zones[selectedZoneIndex] : null;
  const zoneDepthNow = selectedZoneIndex !== null ? snap.zoneDepthM[selectedZoneIndex] : 0;
  const zoneVolumeNow = selectedZoneIndex !== null ? snap.zoneVolumeM3[selectedZoneIndex] : 0;
  const zoneRecs = selectedZoneIndex !== null ? recommendations.filter((r) => r.zoneIndex === selectedZoneIndex) : [];
  const zoneVuln = selectedZone ? vulnerabilityClass(snap.zoneDepthM[selectedZoneIndex!], selectedZone.buildingDensity) : null;
  const zoneRoad = selectedZone ? classifyRoadAccess(Math.max(0, zoneDepthNow + selectedZone.roadOffsetM)) : null;

  const inspected = useMemo(() => {
    if (!selection) return null;
    if (selection.kind === "building") {
      const b = geo.buildings[selection.index];
      if (!b) return null;
      const label = b.kind === "house" ? "Residential house" : b.kind.charAt(0).toUpperCase() + b.kind.slice(1);
      return {
        title: `Building · ${label}`,
        rows: [
          ["Zone", city.zones[b.zoneIndex].id],
          ["Floors / height", `${b.floors} floors · ${(b.h * 20).toFixed(0)} m`],
          ["Footprint", `${(b.w * 20).toFixed(0)} × ${(b.d * 20).toFixed(0)} m`],
          ["Roof", b.roof],
          ["Rooftop", [b.hasTank && "water tank", b.hasSolar && "solar", b.hasAC && "AC units", b.hasBalcony && "balconies"].filter(Boolean).join(", ") || "none"],
        ] as Array<[string, string]>,
        zoneIndex: b.zoneIndex,
      };
    }
    const seg = geo.roads[selection.index];
    if (!seg) return null;
    return {
      title: `Road · ${seg.cls === "main" ? "Main arterial" : seg.cls === "secondary" ? "Secondary road" : "Residential street"}`,
      rows: [
        ["Zone", city.zones[seg.zoneIndex].id],
        ["Carriageway", `${(seg.width * 20).toFixed(0)} m (representative)`],
        ["Segment", `${(seg.len * 20).toFixed(0)} m · ${seg.horizontal ? "E–W" : "N–S"}`],
        ["Depth basis", `zone depth + road offset (${city.zones[seg.zoneIndex].roadOffsetM.toFixed(2)} m)`],
        ["Assumption", "Thresholds are illustrative; not verified safety or evacuation guidance"],
      ] as Array<[string, string]>,
      zoneIndex: seg.zoneIndex,
    };
  }, [selection, geo, city]);

  const inspectedZone = inspected ? city.zones[inspected.zoneIndex] : null;
  const inspectedDepth = inspected ? snap.zoneDepthM[inspected.zoneIndex] : 0;
  const inspectedRecs = inspected ? recommendations.filter((r) => r.zoneIndex === inspected.zoneIndex) : [];

  const series = [
    { label: "Scenario", color: "#22d3ee", values: scenario.steps.map((st) => st.totalVolumeM3) },
    ...(Object.values(interventions).some((v) => v > 0)
      ? [{ label: "Baseline", color: "#fbbf24", values: baseline.steps.map((st) => st.totalVolumeM3) }]
      : []),
  ];
  const xTicks = scenario.steps.map((st, i) => ({ index: i, label: fmtSimClock(st.minute) })).filter((x) => x.index % 12 === 0 && x.index > 0);

  const presetItems = RAIN_PRESETS.map((p) => ({ id: p.id, label: p.label, assumption: p.assumptions[0], active: params.presetId === p.id }));

  const controls = (
    <div className="space-y-2">
      <div className="rounded-xl border border-cyan-300/15 bg-white/[0.02] p-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-100">Real geographic data</p>
            <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
              Use actual buildings, roads and terrain where available.
            </p>
            <p className="mt-1 text-[10px]" aria-live="polite" data-tour-status="geographic">
              {GEOGRAPHIC_STATUS[geographicDisplayStatus] ?? GEOGRAPHIC_STATUS.idle}
            </p>
          </div>
          <Toggle
            label="Real geographic data"
            checked={geographicActive}
            onChange={(next) => {
              setGeographicPreference(next);
              if (!next) {
                setGeographicDataset(null);
                setGeographicKey(null);
                setGeographicStatus("idle");
              }
            }}
          />
        </div>
        {geographicDisplayStatus === "error" ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <p className="min-w-0 flex-1 text-[10px] leading-snug text-amber-200/90">
              {geographicDataset?.notes ?? "The geographic service did not return data for this area."}
            </p>
            <Button size="sm" variant="secondary" onClick={() => setGeographicAttempt((n) => n + 1)}>Retry</Button>
            <Button size="sm" variant="ghost" onClick={() => setGeographicPreference(false)}>Representative simulation mode</Button>
          </div>
        ) : null}
        {geographicDisplayStatus === "partial" ? (
          <p className="mt-1 text-[10px] leading-snug text-amber-200/90">
            Partial coverage: {geographicDataset?.notes ?? "some feature classes were unavailable."} The procedural city remains the simulation reference.
          </p>
        ) : null}
      </div>
      <Disclosure title="Simulation presets" defaultOpen icon={<Droplets className="h-4 w-4 text-cyan-300" aria-hidden="true" />}>
        <div className="grid grid-cols-1 gap-1.5" role="group" aria-label="Rainfall presets">
          {presetItems.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.active}
              onClick={() => applyPreset(p.id as RainPresetId)}
              className={`focusable card-lift rounded-xl border px-3 py-2 text-left transition ${p.active ? "border-cyan-300/60 bg-cyan-400/10" : "border-cyan-300/10 bg-white/[0.02] hover:border-cyan-300/30"}`}
            >
              <span className="block text-xs font-semibold text-slate-100">{p.label}</span>
              <span className="block text-[10px] leading-snug text-slate-400">{p.assumption}</span>
            </button>
          ))}
          <p className="text-[10px] text-slate-500">Presets set intensity and duration only. Editing them switches to Custom.</p>
        </div>
      </Disclosure>

      <Disclosure title="Rainfall controls" defaultOpen icon={<Waves className="h-4 w-4 text-cyan-300" aria-hidden="true" />}>
        <div className="space-y-4">
          <RangeField label={PARAM_LIMITS.rainfallIntensityMmH.label} value={params.rainfallIntensityMmH} min={0} max={PARAM_LIMITS.rainfallIntensityMmH.max} step={1} format={(v) => `${fmtRain(v, prefs.rainfallUnit)}/h`} onChange={(v) => setParams({ rainfallIntensityMmH: v })} />
          <RangeField label={PARAM_LIMITS.rainfallDurationMin.label} value={params.rainfallDurationMin} min={0} max={params.horizonMin} step={15} format={(v) => `${v} min`} onChange={(v) => setParams({ rainfallDurationMin: v })} hint="Rain falls from t = 0; the horizon continues so drainage can be observed." />
          <Dropdown<HorizonMin> label="Scenario duration" value={params.horizonMin} options={HORIZON_OPTIONS} onChange={(h) => setParams({ horizonMin: h })} />
        </div>
      </Disclosure>

      <Disclosure title="Environmental & terrain" icon={<Trees className="h-4 w-4 text-cyan-300" aria-hidden="true" />}>
        <div className="space-y-4">
          <RangeField label={PARAM_LIMITS.soilInfiltrationMmH.label} value={params.soilInfiltrationMmH} min={PARAM_LIMITS.soilInfiltrationMmH.min} max={PARAM_LIMITS.soilInfiltrationMmH.max} step={0.5} format={(v) => `${v} mm/h`} onChange={(v) => setParams({ soilInfiltrationMmH: v })} />
          <RangeField label={PARAM_LIMITS.surfacePermeability.label} value={params.surfacePermeability} min={0} max={1} step={0.01} format={(v) => fmtPct(v)} onChange={(v) => setParams({ surfacePermeability: v })} />
          <RangeField label={PARAM_LIMITS.greenCoverage.label} value={params.greenCoverage} min={0} max={PARAM_LIMITS.greenCoverage.max} step={0.01} format={(v) => fmtPct(v)} onChange={(v) => setParams({ greenCoverage: v })} />
          <RangeField label={PARAM_LIMITS.reliefScale.label} value={params.reliefScale} min={0} max={2} step={0.05} format={(v) => `×${v.toFixed(2)}`} onChange={(v) => setParams({ reliefScale: v })} hint="0 = flat (no redistribution); 1 = synthetic relief; 2 = exaggerated." />
        </div>
      </Disclosure>

      <Disclosure title="Drainage & storage" icon={<Gauge className="h-4 w-4 text-cyan-300" aria-hidden="true" />}>
        <div className="space-y-4">
          <RangeField label={PARAM_LIMITS.drainageCapacityFactor.label} value={params.drainageCapacityFactor} min={0.25} max={2} step={0.05} format={(v) => `×${v.toFixed(2)}`} onChange={(v) => setParams({ drainageCapacityFactor: v })} />
          <RangeField label={PARAM_LIMITS.drainageBlockage.label} value={params.drainageBlockage} min={0} max={0.9} step={0.01} format={(v) => fmtPct(v)} onChange={(v) => setParams({ drainageBlockage: v })} />
          <RangeField label={PARAM_LIMITS.storageFactor.label} value={params.storageFactor} min={0} max={3} step={0.05} format={(v) => `×${v.toFixed(2)}`} onChange={(v) => setParams({ storageFactor: v })} />
        </div>
      </Disclosure>

      <div data-tour="sim-interventions">
      <Disclosure title="Infrastructure interventions (hypothetical)" icon={<Wrench className="h-4 w-4 text-amber-300" aria-hidden="true" />}>
        <div className="space-y-4">
          <p className="rounded-lg bg-amber-400/5 px-2.5 py-1.5 text-[11px] text-amber-100/90">
            Virtual improvements only, not built projects. Effects are calculated by the engine in Before / After.
          </p>
          {(Object.keys(INTERVENTION_LIMITS) as InterventionKey[]).map((key) => {
            const lim = INTERVENTION_LIMITS[key];
            const isVolume = key.includes("M3");
            return (
              <RangeField
                key={key}
                label={lim.label}
                value={interventions[key]}
                min={lim.min}
                max={lim.max}
                step={lim.step}
                format={(v) => (isVolume ? `${fmtInt(v)} ${lim.unit}` : `${v} ${lim.unit.includes("%") ? "%" : "pts"}`)}
                onChange={(v) => setInterventions({ [key]: v })}
              />
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={Wrench} onClick={() => setInterventions(interventionsFromRecommendations(recommendations))}>Use advisor suggestions</Button>
            <Button size="sm" variant="ghost" icon={X} onClick={resetInterventions}>Clear</Button>
          </div>
        </div>
      </Disclosure>
      </div>

      <div data-tour="sim-save">
      <Disclosure title="Save scenario" icon={<Save className="h-4 w-4 text-cyan-300" aria-hidden="true" />}>
        <div className="space-y-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-300">Scenario name</span>
            <input
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              maxLength={80}
              placeholder={`${city.name} · ${RAIN_PRESETS.find((p) => p.id === params.presetId)?.label ?? "Custom"}`}
              className="focusable w-full rounded-xl border border-cyan-300/15 bg-[#0a1a2e]/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" icon={Save} onClick={() => { saveScenario(scenarioName || `${city.name} scenario`); setScenarioName(""); }}>Save</Button>
            <Button size="sm" variant="ghost" onClick={() => setView("scenarios")}>Manage</Button>
          </div>
        </div>
      </Disclosure>
      </div>
    </div>
  );

  const stats = (
    <div className="space-y-3">
      <GlassPanel className="space-y-2.5 p-3" data-tour="sim-stats">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-white">Live statistics</h2>
          <Badge tone={scenario.conservation.passed ? "ok" : "bad"} title="Per-step rain = infiltration + drainage + harvest + storage change">Balance {scenario.conservation.passed ? "passed" : "failed"}</Badge>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Kpi label="Water now" value={fmtVolume(snap.totalVolumeM3, prefs.volumeUnit)} />
          <Kpi label="Peak water" value={fmtVolume(scenario.summary.peakTotalVolumeM3, prefs.volumeUnit)} tone="warn" />
          <Kpi label="Max depth now" value={fmtDepth(maxDepthNow, prefs.depthUnit)} tone="bad" />
          <Kpi label="Drain use" value={fmtPct(scenario.summary.drainageUtilisation)} tone="ok" />
        </div>
        <div className={`rounded-lg px-2 py-1.5 text-[10px] ${raining ? "bg-sky-500/10 text-sky-200" : "bg-white/5 text-slate-400"}`}>
          {raining ? `Rain falling at ${params.rainfallIntensityMmH} mm/h (rain ends ${fmtSimClock(params.rainfallDurationMin)})` : "No rain at this step (dry phase or before start)"}
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
          <dt className="text-slate-400">Rain fallen</dt><dd className="mono text-right text-slate-200">{fmtInt(snap.cumRainfallM3)} m³</dd>
          <dt className="text-slate-400">Infiltrated</dt><dd className="mono text-right text-slate-200">{fmtInt(snap.cumInfiltratedM3)} m³</dd>
          <dt className="text-slate-400">Drained</dt><dd className="mono text-right text-slate-200">{fmtInt(snap.cumDrainedM3)} m³</dd>
          <dt className="text-slate-400">Harvested</dt><dd className="mono text-right text-slate-200">{fmtInt(snap.cumHarvestedM3)} m³</dd>
          <dt className="text-slate-400">Affected zones</dt><dd className="mono text-right text-slate-200">{scenario.summary.affectedZones} / {scenario.summary.zoneCount}</dd>
          <dt className="text-slate-400">Mean depth now</dt><dd className="mono text-right text-slate-200">{fmtDepth(meanDepthNow, prefs.depthUnit)}</dd>
        </dl>
      </GlassPanel>

      <GlassPanel className="space-y-2 p-3" data-tour="sim-zone">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-white">Zone risk at {fmtSimClock(snap.minute)}</h2>
          <Tooltip label="Select a zone to inspect it" side="bottom"><Info className="h-4 w-4 text-slate-500" aria-hidden="true" /></Tooltip>
        </div>
        <HeatGrid items={zoneHeat} selected={selectedZoneIndex} onSelect={(i) => selectZone(selectedZoneIndex === i ? null : i)} />
        <ul className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-400">
          {(["Low", "Moderate", "High", "Severe"] as const).map((c) => (
            <li key={c} className="flex items-center gap-1.5"><span className="legend-swatch" style={{ background: DEPTH_CLASS_COLORS[c] }} aria-hidden="true" />{c}</li>
          ))}
        </ul>
      </GlassPanel>

      {selectedZone && zoneOutcome ? (
        <GlassPanel className="space-y-2 p-3" aria-live="polite">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Selected zone · {selectedZone.id}</p>
              <h2 className="font-display truncate text-sm font-semibold text-white">{selectedZone.locality}</h2>
            </div>
            <Button size="icon" variant="ghost" icon={X} aria-label="Deselect zone" onClick={() => selectZone(null)} />
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
            <dt className="text-slate-400">Simulated elevation</dt><dd className="mono text-right text-slate-200">{selectedZone.elevationM.toFixed(1)} m</dd>
            <dt className="text-slate-400">Depth now</dt><dd className="mono text-right text-slate-200">{fmtDepth(zoneDepthNow, prefs.depthUnit)}</dd>
            <dt className="text-slate-400">Volume now</dt><dd className="mono text-right text-slate-200">{fmtVolume(zoneVolumeNow, prefs.volumeUnit)}</dd>
            <dt className="text-slate-400">Peak depth</dt><dd className="mono text-right text-slate-200">{fmtDepth(zoneOutcome.peakDepthM, prefs.depthUnit)}</dd>
            <dt className="text-slate-400">Vulnerability</dt><dd className="text-right text-slate-200">{zoneVuln}</dd>
            <dt className="text-slate-400">Road access</dt><dd className="text-right text-slate-200">{zoneRoad ? ROAD_ACCESS_LABELS[zoneRoad] : "—"}</dd>
            <dt className="text-slate-400">Drain peak use</dt><dd className="mono text-right text-slate-200">{fmtPct(zoneOutcome.peakDrainUtilisation)}</dd>
            <dt className="text-slate-400">Risk class (peak)</dt><dd className="text-right text-slate-200">{zoneOutcome.depthClass}</dd>
          </dl>
          <div>
            <p className="mb-1 text-[10px] font-semibold text-slate-300">Contributing risk factors</p>
            <ul className="list-disc space-y-0.5 pl-4 text-[10px] text-slate-400">
              <li>Impervious {fmtPct(zoneOutcome.impervious)} · density {fmtPct(selectedZone.buildingDensity)}</li>
              <li>Blockage {fmtPct(zoneOutcome.effectiveBlockage)} reduces outlet capacity</li>
              <li>Permeability {fmtPct(zoneOutcome.effectivePermeability)} · green {fmtPct(zoneOutcome.effectiveGreen)}</li>
              <li>Storage {fmtInt(zoneOutcome.effectiveStorageM3)} m³ vs peak {fmtInt(zoneOutcome.peakVolumeM3)} m³</li>
            </ul>
          </div>
          <div>
            <p className="mb-1 text-[10px] font-semibold text-slate-300">Suggested preventive measures</p>
            {zoneRecs.length === 0 ? (
              <p className="text-[10px] text-slate-500">No rule triggered for this zone at current settings.</p>
            ) : (
              <ul className="space-y-1">{zoneRecs.slice(0, 3).map((r) => <li key={r.id} className="text-[10px] text-slate-300">{r.title} · priority {r.priority}</li>)}</ul>
            )}
          </div>
        </GlassPanel>
      ) : null}

      {inspected && inspectedZone ? (
        <GlassPanel className="space-y-2 border border-cyan-300/30 p-3 shadow-[0_0_30px_-12px_rgba(34,211,238,0.6)]" aria-live="polite">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-cyan-300">Object inspection</p>
              <h2 className="font-display text-sm font-semibold text-white">{inspected.title}</h2>
              <p className="text-[10px] text-slate-400">{inspectedZone.id} · {inspectedZone.locality}</p>
            </div>
            <Button size="icon" variant="ghost" icon={X} aria-label="Deselect object" onClick={() => setSelection(null)} />
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
            {inspected.rows.map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-slate-400">{k}</dt><dd className="text-right text-slate-200">{v}</dd></div>
            ))}
            <dt className="text-slate-400">Zone depth now</dt><dd className="mono text-right text-slate-200">{fmtDepth(inspectedDepth, prefs.depthUnit)}</dd>
            <dt className="text-slate-400">Zone elevation</dt><dd className="mono text-right text-slate-200">{inspectedZone.elevationM.toFixed(1)} m</dd>
            <dt className="text-slate-400">Risk class now</dt><dd className="text-right text-slate-200">{classifyDepth(inspectedDepth)}</dd>
          </dl>
          <div>
            <p className="mb-1 text-[10px] font-semibold text-slate-300">Suggested preventive measures</p>
            {inspectedRecs.length === 0 ? <p className="text-[10px] text-slate-500">No rule triggered for this zone.</p> : <ul className="space-y-1">{inspectedRecs.slice(0, 3).map((r) => <li key={r.id} className="text-[10px] text-slate-300">{r.title}</li>)}</ul>}
          </div>
          <p className="text-[9px] leading-snug text-slate-500">Object values are the representative zone’s simulated outputs. The building is procedural, not a surveyed structure.</p>
        </GlassPanel>
      ) : null}

      <GlassPanel className="space-y-1.5 p-3 text-[10px] text-slate-400">
        <p className="flex items-center gap-1.5 font-semibold text-slate-200"><Gauge className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" /> Risk classes (illustrative)</p>
        {(["Low", "Moderate", "High", "Severe"] as const).map((c) => (
          <p key={c}><span className="font-medium text-slate-200">{c}:</span> {DEPTH_CLASS_DESCRIPTIONS[c]}</p>
        ))}
        <p>Roads: “{ROAD_ACCESS_LABELS.inaccessible}” means model depth ≥ 0.30 m. Not evacuation or safety advice.</p>
        <p className="flex items-center gap-1 pt-1 text-slate-500"><Activity className="h-3 w-3" aria-hidden="true" /> Simulation output · synthetic inputs · water drawn ×10{geographicDisplayStatus === "ready" ? " · real footprints" : geographicDisplayStatus === "partial" ? " · partial footprints" : ""}</p>
        {geographicDataset ? (
          <p className="flex items-center gap-1 pt-1 text-slate-500"><MapPin className="h-3 w-3" aria-hidden="true" /> Bounds {geographicDataset.bounds.minLat.toFixed(3)}, {geographicDataset.bounds.minLon.toFixed(3)} to {geographicDataset.bounds.maxLat.toFixed(3)}, {geographicDataset.bounds.maxLon.toFixed(3)}</p>
        ) : null}
        <p className="flex items-center gap-1 text-slate-500"><Route className="h-3 w-3" aria-hidden="true" /> Speed {speed}× · {PLAY_INTERVAL_MS} ms per tick</p>
      </GlassPanel>
    </div>
  );

  return (
    <div className="space-y-3">
      <SectionHeader
        title="3D Simulator"
        subtitle="Interactive, representative city with a deterministic waterlogging engine (fixed 5-minute steps). Rain, clouds and wet surfaces follow the scenario time."
        icon={<Box className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={
          <>
            <Badge tone={city.syntheticLocation ? "violet" : "muted"}>{city.name}{city.syntheticLocation ? " · representative zones" : ""}</Badge>
            {geographicDisplayStatus === "ready" ? <Badge tone="cyan">Real footprints</Badge> : null}
            {geographicDisplayStatus === "partial" ? <Badge tone="warn">Partial footprints</Badge> : null}
            <Badge tone={statusTone}>{status}</Badge>
            <div className="flex gap-1.5">
              <Button size="sm" variant="secondary" icon={SlidersHorizontal} aria-label="Toggle controls panel" onClick={() => setLeftOpen((v) => !v)} className="hidden lg:inline-flex">
                {leftOpen ? <ChevronLeft className="ml-1 h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />}
              </Button>
              <Button size="sm" variant="secondary" icon={Gauge} aria-label="Toggle statistics panel" onClick={() => setRightOpen((v) => !v)} className="hidden lg:inline-flex">
                {rightOpen ? <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" /> : <ChevronLeft className="ml-1 h-3.5 w-3.5" aria-hidden="true" />}
              </Button>
            </div>
          </>
        }
      />

      <div
        className={`grid gap-3 ${
          leftOpen && rightOpen
            ? "lg:grid-cols-[17rem_minmax(0,1fr)_19rem]"
            : leftOpen
              ? "lg:grid-cols-[17rem_minmax(0,1fr)]"
              : rightOpen
                ? "lg:grid-cols-[minmax(0,1fr)_19rem]"
                : "lg:grid-cols-[minmax(0,1fr)]"
        }`}
      >
        {leftOpen ? (
          <GlassPanel className="order-2 hidden max-h-[calc(100vh-6.5rem)] overflow-y-auto p-3 lg:order-1 lg:block" aria-label="Simulation controls" data-tour="sim-presets">
            {controls}
          </GlassPanel>
        ) : null}

        <section aria-label="3D city viewport and timeline" className="order-1 min-w-0 space-y-2 lg:order-2">
          <div className="h-[58vh] min-h-[400px] lg:h-[calc(100vh-15.5rem)] lg:min-h-[460px]" data-tour="sim-viewport">
            <CityViewport city={city} result={scenario} step={t} mode="explore" geographic={sceneDataset ?? undefined} />
          </div>
          <GlassPanel className="space-y-2 p-2.5" aria-label="Simulation timeline" data-tour="sim-timeline">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" icon={playing ? Pause : Play} onClick={togglePlay} aria-label={playing ? "Pause simulation" : "Play simulation"}>
                {playing ? "Pause" : t >= maxStep && t > 0 ? "Replay" : "Start"}
              </Button>
              <Button variant="secondary" size="sm" icon={RotateCcw} onClick={resetTimeline}>Reset</Button>
              <Dropdown<PlaybackSpeed> label="Speed" value={speed} options={SPEED_OPTIONS.map((v) => ({ value: v, label: `${v}×` }))} onChange={setSpeed} className="w-24" />
              <div className="ml-auto text-right">
                <p className="text-[9px] uppercase tracking-wider text-slate-500">Simulated time</p>
                <p className="mono text-sm text-cyan-200">{fmtSimClock(snap.minute)} <span className="text-slate-500">/ {fmtSimClock(params.horizonMin)}</span></p>
              </div>
            </div>
            <label className="block">
              <span className="sr-only">Timeline position</span>
              <input type="range" className="cp-range" min={0} max={maxStep} step={1} value={t} aria-valuetext={fmtSimClock(snap.minute)} style={{ ["--pct" as string]: `${(t / Math.max(1, maxStep)) * 100}%` }} onChange={(e) => setTimelineStep(Number(e.target.value))} />
            </label>
            <div className="flex items-center justify-between gap-2 text-[9px] text-slate-500">
              <span>{fmtSimClock(0)}</span>
              <span className="text-slate-400">Rain: {params.rainfallIntensityMmH} mm/h for {params.rainfallDurationMin} min · 5-minute model steps</span>
              <span>{fmtSimClock(params.horizonMin)}</span>
            </div>
            <LineChart ariaLabel="Accumulated surface water over simulated time. Click to seek." series={series} cursor={t} onSeek={(i) => setTimelineStep(i)} formatY={(v) => `${(v / 1000).toFixed(0)}k`} xTicks={xTicks} height={104} />
          </GlassPanel>
        </section>

        {rightOpen ? (
          <aside className="order-3 hidden max-h-[calc(100vh-6.5rem)] overflow-y-auto lg:block" aria-label="Simulation statistics and inspection">
            {stats}
          </aside>
        ) : null}
      </div>

      {/* Mobile control sheets */}
      <div className="space-y-2 lg:hidden">
        <div className="flex gap-2">
          <Button variant={mobilePanel === "controls" ? "primary" : "secondary"} size="sm" icon={SlidersHorizontal} onClick={() => setMobilePanel(mobilePanel === "controls" ? null : "controls")} className="flex-1">
            Controls
          </Button>
          <Button variant={mobilePanel === "stats" ? "primary" : "secondary"} size="sm" icon={Gauge} onClick={() => setMobilePanel(mobilePanel === "stats" ? null : "stats")} className="flex-1">
            Statistics
          </Button>
        </div>
        {mobilePanel ? (
          <GlassPanel className="max-h-[60vh] overflow-y-auto p-3">{mobilePanel === "controls" ? controls : stats}</GlassPanel>
        ) : null}
      </div>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
        <Mountain className="h-3.5 w-3.5" aria-hidden="true" /> Relief ×6 · water ×10 (labelled) · true simulated depths are listed in the panels.
        <span>Buildings, roads, trees and drains are procedural.</span>
      </p>
    </div>
  );
}
