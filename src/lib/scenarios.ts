// Scenario management: schema validation (for LocalStorage recovery and JSON import),
// creation, duplication and CSV/JSON export. Summaries are computed by the central engine.

import { z } from "zod";
import { CITY_IDS, type ActiveLocation, type Interventions, type Scenario, type SimulationParams, type CityId } from "@/lib/types";
import { interventionsSchema, paramsSchema } from "@/lib/simulation/presets";
import { activeLocationSchema } from "@/lib/schemas";
import { getCityModel, getCityModelForLocation } from "@/lib/simulation/zones";
import { runSimulation } from "@/lib/simulation/engine";
import { CITY_PROFILES } from "@/lib/cities";

export const SCENARIO_STORAGE_KEY = "citypulse.scenarios";
export const SCENARIO_SCHEMA_VERSION = 1;
export const SCENARIO_EXPORT_FORMAT = "citypulse-scenarios";

export const scenarioSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  cityId: z.enum(CITY_IDS).nullable().optional(),
  location: activeLocationSchema.nullable().optional(),
  params: paramsSchema,
  interventions: interventionsSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export interface ScenarioParseResult {
  valid: Scenario[];
  rejected: Array<{ index: number; reason: string }>;
}

/** Validates each scenario independently so one corrupt entry never discards the rest. */
export function parseScenarioList(raw: unknown): ScenarioParseResult {
  if (!Array.isArray(raw)) {
    return { valid: [], rejected: [{ index: -1, reason: "Scenario list is not an array" }] };
  }
  const valid: Scenario[] = [];
  const rejected: ScenarioParseResult["rejected"] = [];
  const seen = new Set<string>();
  raw.forEach((item, index) => {
    const parsed = scenarioSchema.safeParse(item);
    if (!parsed.success) {
      rejected.push({ index, reason: parsed.error.issues[0]?.message ?? "Invalid scenario" });
      return;
    }
    if (seen.has(parsed.data.id)) {
      rejected.push({ index, reason: "Duplicate scenario id" });
      return;
    }
    seen.add(parsed.data.id);
    valid.push(parsed.data as Scenario);
  });
  return { valid, rejected };
}

export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `sc-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export function createScenario(input: {
  name: string;
  cityId: CityId | null;
  location?: ActiveLocation | null;
  params: SimulationParams;
  interventions: Interventions;
}): Scenario {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: input.name.trim().slice(0, 80) || "Untitled scenario",
    cityId: input.cityId,
    location: input.location ?? null,
    params: input.params,
    interventions: input.interventions,
    createdAt: now,
    updatedAt: now,
  };
}

export function duplicateScenario(source: Scenario, existingNames: string[]): Scenario {
  let base = `${source.name} (copy)`.slice(0, 80);
  let candidate = base;
  let counter = 2;
  while (existingNames.includes(candidate)) {
    candidate = `${base.replace(/ \d+$/, "")} ${counter}`.slice(0, 80);
    counter++;
  }
  const now = new Date().toISOString();
  return { ...source, id: newId(), name: candidate, createdAt: now, updatedAt: now };
}

export interface ScenarioSummaryRow {
  id: string;
  name: string;
  cityName: string;
  rainfallIntensityMmH: number;
  rainfallDurationMin: number;
  horizonMin: number;
  interventionsApplied: boolean;
  peakTotalVolumeM3: number;
  maxDepthM: number;
  peakMeanDepthM: number;
  affectedZones: number;
  inaccessibleRoadZones: number;
  drainageUtilisation: number;
  conservationPassed: boolean;
}

/** Summary computed by the same engine used by the dashboard. */
export function summariseScenario(s: Scenario): ScenarioSummaryRow {
  const city = s.location ? getCityModelForLocation(s.location) : getCityModel(s.cityId ?? "hyderabad");
  const result = runSimulation(city, s.params, s.interventions);
  return {
    id: s.id,
    name: s.name,
    cityName: s.location?.name ?? (s.cityId ? CITY_PROFILES[s.cityId].name : "Unsaved location"),
    rainfallIntensityMmH: s.params.rainfallIntensityMmH,
    rainfallDurationMin: s.params.rainfallDurationMin,
    horizonMin: s.params.horizonMin,
    interventionsApplied: Object.values(s.interventions).some((v) => v > 0),
    peakTotalVolumeM3: result.summary.peakTotalVolumeM3,
    maxDepthM: result.summary.maxDepthM,
    peakMeanDepthM: result.summary.peakMeanDepthM,
    affectedZones: result.summary.affectedZones,
    inaccessibleRoadZones: result.summary.inaccessibleRoadZones,
    drainageUtilisation: result.summary.drainageUtilisation,
    conservationPassed: result.conservation.passed,
  };
}

function csvCell(value: string | number | boolean): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function scenariosToCsv(list: Scenario[]): string {
  const rows = list.map(summariseScenario);
  const header = [
    "id",
    "name",
    "city",
    "rainfall_intensity_mm_h",
    "rainfall_duration_min",
    "horizon_min",
    "interventions_applied",
    "peak_total_volume_m3",
    "max_depth_m",
    "peak_mean_depth_m",
    "affected_zones",
    "inaccessible_road_zones",
    "drainage_utilisation",
    "conservation_passed",
  ];
  const body = rows.map((r) =>
    [
      r.id,
      r.name,
      r.cityName,
      r.rainfallIntensityMmH,
      r.rainfallDurationMin,
      r.horizonMin,
      r.interventionsApplied,
      r.peakTotalVolumeM3.toFixed(1),
      r.maxDepthM.toFixed(3),
      r.peakMeanDepthM.toFixed(3),
      r.affectedZones,
      r.inaccessibleRoadZones,
      r.drainageUtilisation.toFixed(3),
      r.conservationPassed,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...body].join("\n");
}

export function exportScenariosJson(list: Scenario[]): string {
  return JSON.stringify(
    {
      format: SCENARIO_EXPORT_FORMAT,
      schemaVersion: SCENARIO_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      note: "Scenario parameters are synthetic model inputs. Results are not verified forecasts.",
      scenarios: list,
    },
    null,
    2,
  );
}

export function importScenariosJson(text: string): ScenarioParseResult & { error: string | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { valid: [], rejected: [], error: "The file is not valid JSON." };
  }
  const obj = parsed as { format?: unknown; schemaVersion?: unknown; scenarios?: unknown } | null;
  if (!obj || obj.format !== SCENARIO_EXPORT_FORMAT || obj.schemaVersion !== SCENARIO_SCHEMA_VERSION) {
    return { valid: [], rejected: [], error: "Unrecognised file format or schema version." };
  }
  return { ...parseScenarioList(obj.scenarios), error: null };
}
