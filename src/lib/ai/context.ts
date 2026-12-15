// Context assembly for the AI layer.
//
// The model is given a compact, structured summary of the *current* view — never raw device
// state, never a full dataset. Coordinates are rounded to roughly city scale because precise
// device location is not needed to explain a simulation and would disclose more than the user
// expects. Every number is labelled with its provenance (measured, mapped, estimated or
// simulated) so the model cannot present modelled output as an observation.

import type { LandCoverSummary } from "@/lib/types";
import type { AnalysisInput } from "./validation";

export interface AiContextInput {
  location: { city: string; region?: string | null; country?: string | null; lat: number; lon: number };
  dataset?: AnalysisInput["dataset"];
  weather?: AnalysisInput["weather"];
  scenario?: AnalysisInput["scenario"];
  zones?: AnalysisInput["zones"];
  /** Optional free-text note from the user; kept separate from facts. */
  userNote?: string;
}

export interface AiContextPacket {
  location: { city: string; region: string | null; country: string | null; approximateCoordinates: string };
  dataStatus: "real-geographic" | "procedural-representative" | "unavailable";
  realFeatures: {
    provider: string;
    status: string | null;
    release: string | null;
    buildings: number | null;
    roads: number | null;
    waters: number | null;
    mappedHeights: number | null;
    estimatedHeights: number | null;
    geometrySource: string;
    landCover: LandCoverSummary | null;
    elevation: { minM: number | null; maxM: number | null; meanM: number | null; gridSize: number | null } | null;
  };
  weather: AiContextInput["weather"] | null;
  scenario: AiContextInput["scenario"] | null;
  zones: Array<{ id: string; depthM: number; riskLabel: string | null }>;
  uncertainty: string[];
  userNote: string | null;
}

const UNCERTAINTY = [
  "Depth values are calculated outputs of the bundled waterlogging model, not observed water levels.",
  "The model is uncalibrated for this location; no field measurement or gauge comparison has been performed.",
  "Building heights without a mapped value are deterministic estimates, not surveyed heights.",
  "Land-cover percentages are derived from mapped polygons and may overlap; they are indicative only.",
];

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function buildAiContext(input: AiContextInput): AiContextPacket {
  const dataset = input.dataset ?? null;
  const real = dataset && dataset.status !== "unavailable";
  const elevation = dataset?.elevation
    ? {
        minM: dataset.elevation.minM ?? null,
        maxM: dataset.elevation.maxM ?? null,
        meanM: dataset.elevation.meanM ?? null,
        gridSize: dataset.elevation.gridSize ?? null,
      }
    : null;
  return {
    location: {
      city: input.location.city,
      region: input.location.region ?? null,
      country: input.location.country ?? null,
      approximateCoordinates: `${round(input.location.lat, 2).toFixed(2)}, ${round(input.location.lon, 2).toFixed(2)} (approximate, city scale)`,
    },
    dataStatus: !real ? (dataset ? "unavailable" : "procedural-representative") : "real-geographic",
    realFeatures: {
      provider: real ? dataset.provider ?? "mapped geographic provider" : "none",
      status: dataset?.status ?? null,
      release: dataset?.release ?? null,
      buildings: dataset?.counts?.buildings ?? null,
      roads: dataset?.counts?.roads ?? null,
      waters: dataset?.counts?.waters ?? null,
      mappedHeights: dataset?.counts?.mappedHeights ?? null,
      estimatedHeights: dataset?.counts?.estimatedHeights ?? null,
      geometrySource: real ? dataset?.provider ?? "mapped geographic provider" : "synthetic procedural geometry",
      landCover: dataset?.landCover ?? null,
      elevation,
    },
    weather: input.weather ?? null,
    scenario: input.scenario ?? null,
    zones: (input.zones ?? []).map((zone) => ({ id: zone.id, depthM: zone.depthM, riskLabel: zone.riskLabel ?? null })),
    uncertainty: UNCERTAINTY,
    userNote: input.userNote?.trim() || null,
  };
}

/** Render the packet as the factual block injected into the system prompt. */
export function formatAiContext(context: AiContextPacket): string {
  const lines: string[] = [];
  lines.push(`LOCATION: ${context.location.city}${context.location.region ? `, ${context.location.region}` : ""}${context.location.country ? `, ${context.location.country}` : ""}`);
  lines.push(`COORDINATES: ${context.location.approximateCoordinates}`);
  lines.push(`DATA MODE: ${context.dataStatus === "real-geographic" ? "real mapped geographic data" : context.dataStatus === "unavailable" ? "geographic data unavailable; procedural representative city" : "procedural representative city (synthetic geometry, not surveyed)"}`);
  lines.push("SIMULATION BASIS: outputs come from the bundled procedural zone model; mapped geographic features are supplementary context and were not inputs to this simulation.");
  if (context.realFeatures.provider !== "none") {
    lines.push(`MAPPED FEATURES: ${context.realFeatures.provider}${context.realFeatures.release ? ` release ${context.realFeatures.release}` : ""}${context.realFeatures.status ? ` · dataset status ${context.realFeatures.status}` : ""}`);
    lines.push(`FEATURE COUNTS: buildings ${context.realFeatures.buildings ?? "unknown"}, roads ${context.realFeatures.roads ?? "unknown"}, water polygons ${context.realFeatures.waters ?? "unknown"}`);
    lines.push(
      `BUILDING HEIGHTS: ${context.realFeatures.mappedHeights ?? "unknown"} mapped; ${context.realFeatures.estimatedHeights ?? "unknown"} estimated from proxy attributes. Do not describe estimated heights as mapped or surveyed.`,
    );
    const cover = context.realFeatures.landCover;
    if (cover) {
      lines.push(`LAND COVER (indicative shares of mapped area): urban ${cover.urbanPct}%, forest ${cover.forestPct}%, wetland ${cover.wetlandPct}%, crop ${cover.cropPct}%, barren ${cover.barrenPct}%, shrub ${cover.shrubPct}%, unclassified ${cover.unclassifiedPct}%`);
    }
    const elevation = context.realFeatures.elevation;
    if (elevation) {
      const parts = [
        elevation.minM !== null ? `min ${elevation.minM} m` : null,
        elevation.maxM !== null ? `max ${elevation.maxM} m` : null,
        elevation.meanM !== null ? `mean ${elevation.meanM} m` : null,
        elevation.gridSize !== null ? `${elevation.gridSize}×${elevation.gridSize} sample grid` : null,
      ].filter(Boolean);
      if (parts.length > 0) lines.push(`TERRAIN: ${parts.join(", ")}`);
    }
  }
  if (context.dataStatus !== "real-geographic") {
    lines.push(`GEOMETRY PROVENANCE: ${context.realFeatures.geometrySource}; treat all geographic shapes and city parameters as representative synthetic data, not a city survey.`);
  }
  if (context.weather) {
    const weather = context.weather;
    lines.push(
      `WEATHER (${weather.source ?? "provider not stated"}): ${weather.temperatureC ?? "unknown"} °C, humidity ${weather.relativeHumidityPct ?? "unknown"}%, precipitation ${weather.precipitationMm ?? "unknown"} mm, wind ${weather.windSpeedKmh ?? "unknown"} km/h${weather.observedAt ? ` · observed ${weather.observedAt}` : ""}`,
    );
  }
  if (context.scenario) {
    const scenario = context.scenario;
    lines.push(
      `SIMULATION INPUT: ${scenario.rainfallIntensityMmH} mm/h for ${scenario.rainfallDurationMin} min (${scenario.totalRainMm} mm total)`,
    );
    lines.push(
      `SIMULATION OUTPUT (calculated, not observed): peak depth ${scenario.peakDepthM.toFixed(2)} m, mean depth ${scenario.meanDepthM.toFixed(2)} m, peak volume ${scenario.peakVolumeM3.toLocaleString("en-IN")} m³, modelled duration ${scenario.durationMin} min`,
    );
    if (scenario.interventionSummary) lines.push(`ACTIVE SIMULATION CONFIGURATION: ${scenario.interventionSummary}`);
    if (context.zones.length > 0) {
      const worst = [...context.zones].sort((a, b) => b.depthM - a.depthM).slice(0, 5);
      lines.push(`DEEPEST MODELLED ZONES: ${worst.map((zone) => `${zone.id} ${zone.depthM.toFixed(2)} m${zone.riskLabel ? ` (${zone.riskLabel})` : ""}`).join("; ")}`);
    }
  }
  lines.push("UNCERTAINTY AND LABELLING:");
  for (const item of context.uncertainty) lines.push(`- ${item}`);
  if (context.userNote) lines.push(`USER NOTE (context only, not evidence): ${context.userNote}`);
  return lines.join("\n");
}
