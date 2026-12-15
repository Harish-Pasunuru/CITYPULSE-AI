// Report builder. Reports are generated from the SAME SimulationResult and recommendation list the
// dashboard shows, so figures are identical across screens, CSV, JSON and print output.

import type { CityModel, Interventions, SimulationResult } from "@/lib/types";
import type { Recommendation } from "@/lib/recommendations";
import { DEPTH_CLASS_DESCRIPTIONS } from "@/lib/risk";
import { fmtDepth, fmtInt, fmtPct, fmtRain } from "@/lib/format";

export interface ReportRow {
  label: string;
  value: string;
  provenance: string;
}

export interface ReportZoneRow {
  zone_id: string;
  locality: string;
  elevation_m: number;
  building_density: number;
  effective_permeability: number;
  effective_green: number;
  peak_depth_m: number;
  peak_volume_m3: number;
  final_depth_m: number;
  rainfall_m3: number;
  infiltrated_m3: number;
  drained_m3: number;
  harvested_m3: number;
  depth_class: string;
  vulnerability: string;
  road_access: string;
}

export interface ReportModel {
  title: string;
  generatedAt: string;
  cityName: string;
  dataNotice: string;
  parameterRows: ReportRow[];
  interventionRows: ReportRow[];
  summaryRows: ReportRow[];
  zoneRows: ReportZoneRow[];
  recommendations: Array<{ zone: string; title: string; rationale: string; priority: number }>;
  assumptions: string[];
  conservation: string;
}

const SYNTH = "Simulation output (synthetic inputs)";

export function buildReport(
  city: CityModel,
  result: SimulationResult,
  recs: Recommendation[],
  generatedAt: string,
): ReportModel {
  const p = result.params;
  const iv: Interventions = result.interventions;
  const s = result.summary;
  const hasInterventions = Object.values(iv).some((v) => v > 0);

  return {
    title: `CITYPULSE AI — Waterlogging simulation report: ${city.name}`,
    generatedAt,
    cityName: city.name,
    dataNotice:
      "Simulated, illustrative results from a representative 5×5 zone model. Terrain, buildings and drainage are procedurally generated and are NOT an official flood forecast, warning or evacuation guidance.",
    parameterRows: [
      { label: "Rainfall intensity", value: `${p.rainfallIntensityMmH} mm/h`, provenance: "User-set scenario input" },
      { label: "Rainfall duration", value: `${p.rainfallDurationMin} min`, provenance: "User-set scenario input" },
      { label: "Simulation horizon", value: `${p.horizonMin} min`, provenance: "User-set" },
      { label: "Time step", value: `${result.timeStepMin} min (fixed)`, provenance: "Model constant" },
      { label: "Drainage capacity factor", value: `×${p.drainageCapacityFactor.toFixed(2)}`, provenance: "User-set" },
      { label: "Drainage blockage (city average)", value: fmtPct(p.drainageBlockage), provenance: "User-set on synthetic baseline" },
      { label: "Surface permeability (city average)", value: fmtPct(p.surfacePermeability), provenance: "User-set on synthetic baseline" },
      { label: "Soil infiltration", value: `${p.soilInfiltrationMmH} mm/h`, provenance: "User-set on synthetic baseline" },
      { label: "Terrain relief scale", value: `×${p.reliefScale.toFixed(2)}`, provenance: "User-set" },
      { label: "Storage factor", value: `×${p.storageFactor.toFixed(2)}`, provenance: "User-set" },
      { label: "Green coverage (city average)", value: fmtPct(p.greenCoverage), provenance: "User-set on synthetic baseline" },
    ],
    interventionRows: hasInterventions
      ? [
          { label: "Increased drainage capacity", value: `${iv.drainageCapacityIncreasePct}%`, provenance: "HYPOTHETICAL improvement" },
          { label: "Reduced drainage blockage", value: `${iv.blockageReductionPct}% of blockage removed`, provenance: "HYPOTHETICAL improvement" },
          { label: "Increased green coverage", value: `+${iv.greenIncreasePct} pts`, provenance: "HYPOTHETICAL improvement" },
          { label: "Improved permeability", value: `+${iv.permeabilityIncreasePct} pts`, provenance: "HYPOTHETICAL improvement" },
          { label: "Additional retention storage", value: `${fmtInt(iv.additionalStorageM3PerZone)} m³ per zone`, provenance: "HYPOTHETICAL improvement" },
          { label: "Rainwater harvesting", value: `${fmtInt(iv.harvestingM3PerHourPerZone)} m³/h per zone`, provenance: "HYPOTHETICAL improvement" },
        ]
      : [{ label: "Virtual interventions", value: "None applied (baseline)", provenance: "Baseline" }],
    summaryRows: [
      { label: "Peak accumulated surface water", value: `${fmtInt(s.peakTotalVolumeM3)} m³`, provenance: SYNTH },
      { label: "Water remaining at horizon", value: `${fmtInt(s.endTotalVolumeM3)} m³`, provenance: SYNTH },
      { label: "Maximum simulated depth", value: `${fmtDepth(s.maxDepthM, "m")} (${s.maxDepthZoneId})`, provenance: SYNTH },
      { label: "Average simulated depth at peak", value: fmtDepth(s.peakMeanDepthM, "m"), provenance: SYNTH },
      { label: "Affected zones (depth ≥ 0.10 m)", value: `${s.affectedZones} of ${s.zoneCount}`, provenance: "Illustrative threshold" },
      { label: "High / severe vulnerability zones", value: `${s.highVulnerabilityZones} of ${s.zoneCount}`, provenance: "Illustrative classification" },
      { label: "Roads potentially inaccessible (model)", value: `${s.inaccessibleRoadZones} of ${s.zoneCount}`, provenance: "Illustrative threshold — not safety advice" },
      { label: "Total rainfall on study area", value: `${fmtInt(s.totalRainfallM3)} m³ (${fmtRain(p.rainfallIntensityMmH * (p.rainfallDurationMin / 60), "mm")} equivalent)`, provenance: "Model input" },
      { label: "Infiltrated volume", value: `${fmtInt(s.totalInfiltratedM3)} m³`, provenance: SYNTH },
      { label: "Drained volume", value: `${fmtInt(s.totalDrainedM3)} m³`, provenance: SYNTH },
      { label: "Harvested volume", value: `${fmtInt(s.totalHarvestedM3)} m³`, provenance: SYNTH },
      { label: "Average drainage utilisation over horizon", value: fmtPct(s.drainageUtilisation), provenance: SYNTH },
    ],
    zoneRows: result.zones.map((z, i) => ({
      zone_id: z.zoneId,
      locality: z.locality,
      elevation_m: Number(z.elevationM.toFixed(2)),
      building_density: Number(city.zones[i].buildingDensity.toFixed(3)),
      effective_permeability: Number(z.effectivePermeability.toFixed(3)),
      effective_green: Number(z.effectiveGreen.toFixed(3)),
      peak_depth_m: Number(z.peakDepthM.toFixed(3)),
      peak_volume_m3: Math.round(z.peakVolumeM3),
      final_depth_m: Number(z.finalDepthM.toFixed(3)),
      rainfall_m3: Math.round(z.rainfallM3),
      infiltrated_m3: Math.round(z.infiltratedM3),
      drained_m3: Math.round(z.drainedM3),
      harvested_m3: Math.round(z.harvestedM3),
      depth_class: z.depthClass,
      vulnerability: z.vulnerability,
      road_access: z.roadAccess,
    })),
    recommendations: recs.slice(0, 10).map((r) => ({
      zone: r.zoneId,
      title: r.title,
      rationale: r.rationale,
      priority: r.priority,
    })),
    assumptions: [
      `Depth classes (illustrative): ${Object.entries(DEPTH_CLASS_DESCRIPTIONS)
        .map(([k, v]) => `${k}: ${v}`)
        .join("; ")}.`,
      "Zone area 1 km²; the city is a 5×5 representative grid, not a survey of actual drainage networks.",
      "Rainfall is spatially uniform; no upstream catchment inflow is modelled outside the grid.",
      "Infiltration uses a constant soil rate with no soil-moisture memory.",
      "Terrain redistribution is a simplified, mass-conserving downhill transfer of ponded water.",
      `Water-volume conservation check: ${result.conservation.passed ? "passed" : "FAILED"} (relative residual ${result.conservation.relativeResidual.toExponential(2)}).`,
    ],
    conservation: result.conservation.passed
      ? "Passed: rain = infiltration + drainage + harvesting + stored volume at every step."
      : "Failed: investigate before using these results.",
  };
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function reportZonesToCsv(report: ReportModel): string {
  if (report.zoneRows.length === 0) return "";
  const headers = Object.keys(report.zoneRows[0]);
  const lines = report.zoneRows.map((row) => headers.map((h) => csvCell(row[h as keyof ReportZoneRow])).join(","));
  return [headers.join(","), ...lines].join("\n");
}

export function reportToJson(report: ReportModel): string {
  return JSON.stringify(report, null, 2);
}
