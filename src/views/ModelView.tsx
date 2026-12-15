"use client";

import { BookOpen, Database, FlaskConical, ShieldCheck } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useSimulationBundle } from "@/hooks/useSimulation";
import { Badge, GlassPanel, SectionHeader } from "@/components/ui/Primitives";
import { DEPTH_THRESHOLDS_M, ROAD_THRESHOLDS_M, VULNERABILITY_MODEL } from "@/lib/risk";
import { MODEL, TIME_STEP_MIN } from "@/lib/simulation/engine";
import { RAIN_PRESETS, PARAM_LIMITS, INTERVENTION_LIMITS, HORIZON_OPTIONS } from "@/lib/simulation/presets";
import { fmtInt } from "@/lib/format";
import { useSystemStatus } from "@/hooks/useSystemStatus";
import { AIStatus } from "@/components/ai/AIStatus";

const EQUATIONS = [
  "Rain per step:            P = i · Δt · A · f_rain        (i mm/h → m/h, Δt in h, A in m², f_rain = fraction of step under rain)",
  "Impervious share:         φ = clamp(0.20 + 0.60·ρ − 0.50·g, 0.05, 0.95)     (ρ building density, g effective green fraction)",
  "Pervious rain:            P_perv = P·(1 − φ);   P_imp = P·φ",
  "Soil capacity per step:   C_s = k_soil · (1 + 0.5·g) · Δt · A · (1 − φ)      (k_soil in m/h)",
  "Infiltration (pervious):  I_p = min(P_perv, C_s)",
  "Permeable pavement:       I_pv = min(P_imp · p · 0.6, C_s − I_p)            (p effective permeability)",
  "Post-rain infiltration:   I_pool = min(W, C_s − I_p − I_pv)",
  "Surface inflow:           ΔW = (P_perv − I_p) + (P_imp − I_pv) − I_pool",
  "Harvesting:               H = min(W, h_harv · Δt)                           (h_harv per zone, m³/h)",
  "Drainage outflow:         D = min(W, Q_drain · Δt),  Q_drain = q₀ · f_cap · (1 + Δcap) · A · (1 − b_eff)",
  "Depth:                    d = max(0, W − S) / A                              (S = storage volume, m³)",
  "Redistribution:           head h_i = z_i·(1 + relief-scale adj.) + d_i;  fraction_ij = min(0.5, 0.05·(h_i − h_j)) for h_i > h_j;",
  "                          ponded water (W − S) moves to neighbours with fractions scaled to ≤ 1. Total mass is unchanged.",
  "Balance check per step:   Σ P − (Σ I + Σ D + Σ H + ΔΣW) ≈ 0 with relative tolerance 1e-9; W ≥ 0 everywhere.",
];

export function ModelView() {
  const { scenario, baseline } = useSimulationBundle();
  const params = useAppStore((s) => s.params);
  const prefs = useAppStore((s) => s.prefs);
  const systemStatus = useSystemStatus();
  void prefs;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Model & Data"
        subtitle="What is measured, what is generated, what is assumed, and how the simulation works. Read this before quoting any number from CITYPULSE AI."
        icon={<BookOpen className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={<Badge tone="warn">Synthetic simulation · not a forecast</Badge>}
      />

      <GlassPanel className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-white">Subsystem status</h2>
          <p className="text-[11px] text-slate-400">Geographic provider, AI configuration, database and RoadGuard readiness.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AIStatus status={systemStatus.status?.ai ?? null} />
          <Badge tone={systemStatus.status?.geographic.provider === "overture" ? "cyan" : "muted"}>
            Geographic: {systemStatus.status?.geographic.provider ?? (systemStatus.loading ? "checking…" : "unavailable")}
          </Badge>
          <Badge tone={systemStatus.status?.database.configured ? "ok" : "muted"}>
            Database: {systemStatus.status?.database.status ?? (systemStatus.loading ? "checking…" : "unavailable")}
          </Badge>
        </div>
        {systemStatus.error ? <p role="alert" className="w-full text-[11px] text-amber-200">{systemStatus.error}</p> : null}
      </GlassPanel>

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassPanel className="space-y-3 p-5" data-tour="model-data">
          <h2 className="font-display flex items-center gap-2 text-base font-semibold text-white"><Database className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Data provenance</h2>
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Data sources and their status</caption>
            <thead>
              <tr className="text-slate-400">
                <th scope="col" className="pb-1.5 font-medium">Item</th>
                <th scope="col" className="pb-1.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="align-top">
              {[
                ["Weather (temperature, humidity, precipitation, hourly forecast)", "Verified external data · Open-Meteo API (no key). Bundled snapshot labelled with date."],
                ["Earthquake events (M4.5+, past 7 days)", "Recorded USGS GeoJSON feed. Bundled snapshot labelled with date. Not an alert."],
                ["City-centre coordinates", "Approximate public reference values, rounded."],
                ["City elevation", "Open-Meteo DEM value at the city centre (verified source; model grid is smoothed)."],
                ["Localities", "Representative names for labelling. Not survey data."],
                ["Zone parameters: density, green, permeability, drainage, storage, blockage", "SYNTHETIC. Generated from city-level assumptions with seeded noise."],
                ["Terrain relief, buildings, roads, trees, drains, parked and moving vehicles", "PROCEDURAL. Visual representation only. Not actual infrastructure."],
                ["Interventions (drainage, storage, permeability, harvesting, green)", "HYPOTHETICAL. Virtual changes evaluated by the engine."],
              ].map(([a, b]) => (
                <tr key={a} className="border-t border-cyan-300/10">
                  <td className="py-2 pr-3 text-slate-200">{a}</td>
                  <td className="py-2 text-slate-400">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassPanel>

        <GlassPanel className="space-y-3 p-5" data-tour="model-integrity">
          <h2 className="font-display flex items-center gap-2 text-base font-semibold text-white"><ShieldCheck className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Current run integrity</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <dt className="text-slate-400">Fixed time step</dt>
            <dd className="mono text-slate-100">{TIME_STEP_MIN} min</dd>
            <dt className="text-slate-400">Steps in horizon</dt>
            <dd className="mono text-slate-100">{scenario.steps.length - 1} (horizon {params.horizonMin} min)</dd>
            <dt className="text-slate-400">Water-balance check</dt>
            <dd className={`mono ${scenario.conservation.passed ? "text-emerald-300" : "text-red-300"}`}>{scenario.conservation.passed ? "Passed" : "Failed"}</dd>
            <dt className="text-slate-400">Relative residual (max)</dt>
            <dd className="mono text-slate-100">{scenario.conservation.relativeResidual.toExponential(2)}</dd>
            <dt className="text-slate-400">Minimum zone volume</dt>
            <dd className="mono text-slate-100">{fmtInt(scenario.conservation.minVolumeM3)} m³ (≥ 0 required)</dd>
            <dt className="text-slate-400">Baseline peak volume</dt>
            <dd className="mono text-slate-100">{fmtInt(baseline.summary.peakTotalVolumeM3)} m³</dd>
          </dl>
          <p className="text-[11px] text-slate-500">Determinism: the same inputs always produce the same numbers. No randomness is used in the engine; the city generator uses a seeded PRNG.</p>
        </GlassPanel>
      </div>

      <GlassPanel className="space-y-3 p-5" data-tour="model-method">
        <h2 className="font-display flex items-center gap-2 text-base font-semibold text-white"><FlaskConical className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Equations (per zone, per step)</h2>
        <pre className="mono overflow-x-auto whitespace-pre rounded-xl bg-[#040d1a] p-4 text-[11px] leading-relaxed text-cyan-100/90">{EQUATIONS.join("\n")}</pre>
        <p className="text-[11px] text-slate-500">
          Constants: green boost {MODEL.GREEN_INFILTRATION_BOOST}; pavement efficiency {MODEL.PAVEMENT_EFFICIENCY}; redistribution {MODEL.REDISTRIBUTION_PER_M} per metre of head (max fraction {MODEL.REDISTRIBUTION_MAX_FRACTION}). Zone area 1 km².
        </p>
      </GlassPanel>

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassPanel className="space-y-3 p-5">
          <h2 className="font-display text-sm font-semibold text-white">Rainfall presets (illustrative)</h2>
          <ul className="space-y-2 text-xs text-slate-300">
            {RAIN_PRESETS.map((p) => (
              <li key={p.id}>
                <span className="font-medium text-slate-100">{p.label}:</span> {p.assumptions.join(" · ")}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-slate-500">Horizons: {HORIZON_OPTIONS.map((h) => h.label).join(", ")}. These are not independently verified future forecasts.</p>
        </GlassPanel>

        <GlassPanel className="space-y-3 p-5" data-tour="model-assumptions">
          <h2 className="font-display text-sm font-semibold text-white">Classification thresholds (configurable)</h2>
          <ul className="space-y-1.5 text-xs text-slate-300">
            <li>Depth classes: Low &lt; {DEPTH_THRESHOLDS_M.moderate} m · Moderate {DEPTH_THRESHOLDS_M.moderate}–{DEPTH_THRESHOLDS_M.high} m · High {DEPTH_THRESHOLDS_M.high}–{DEPTH_THRESHOLDS_M.severe} m · Severe ≥ {DEPTH_THRESHOLDS_M.severe} m</li>
            <li>Road accessibility (model): Low &lt; {ROAD_THRESHOLDS_M.moderate} m · Moderate {ROAD_THRESHOLDS_M.moderate}–{ROAD_THRESHOLDS_M.high} m · High {ROAD_THRESHOLDS_M.high}–{ROAD_THRESHOLDS_M.inaccessible} m · Potentially inaccessible (model) ≥ {ROAD_THRESHOLDS_M.inaccessible} m</li>
            <li>Vulnerability score = 0.7 × min(1, depth/{VULNERABILITY_MODEL.depthReferenceM} m) + 0.3 × building density; bands at {VULNERABILITY_MODEL.moderate}, {VULNERABILITY_MODEL.high}, {VULNERABILITY_MODEL.severe}.</li>
          </ul>
          <p className="rounded-lg bg-red-400/5 px-2.5 py-2 text-[11px] leading-snug text-red-100/80">
            Road classes are illustrative model outputs. They are not verified road safety information and not evacuation guidance.
          </p>
        </GlassPanel>

        <GlassPanel className="space-y-3 p-5">
          <h2 className="font-display text-sm font-semibold text-white">Parameter ranges</h2>
          <ul className="space-y-1 text-[11px] text-slate-300">
            {Object.entries(PARAM_LIMITS).map(([k, v]) => (
              <li key={k}>
                <span className="text-slate-100">{v.label}:</span> {v.min}–{v.max} {v.unit}
              </li>
            ))}
            {Object.entries(INTERVENTION_LIMITS).map(([k, v]) => (
              <li key={k}>
                <span className="text-amber-100">{v.label} (hypothetical):</span> {v.min}–{v.max} {v.unit}
              </li>
            ))}
          </ul>
        </GlassPanel>
      </div>

      <GlassPanel className="space-y-3 p-5">
        <h2 className="font-display text-base font-semibold text-white">Limitations</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-300">
          <li>The 5×5 grid is a representative model of 25 km². It does not reproduce actual drainage networks, culverts, pumps, sewers or watercourses.</li>
          <li>Rainfall is spatially uniform, and no upstream catchment inflow is modelled outside the grid.</li>
          <li>Infiltration uses a constant soil rate without soil-moisture memory. Terrain redistribution is a simplified, mass-conserving downhill transfer, not a shallow-water solver.</li>
          <li>Outputs are not validated against observed flood records and are not official warnings or forecasts.</li>
          <li>Buildings, roads, trees, parks, vehicles and drains are procedural, for visualisation and inspection only.</li>
          <li>Live weather depends on Open-Meteo availability. The app then falls back to cached or bundled snapshots and says so.</li>
        </ul>
      </GlassPanel>
    </div>
  );
}

export const MODEL_HORIZON_OPTIONS = HORIZON_OPTIONS;
