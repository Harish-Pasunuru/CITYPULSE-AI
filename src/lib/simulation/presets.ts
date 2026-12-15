// Rainfall presets, parameter limits and validation schemas. These limits are the single source
// for sliders, scenario import validation and engine input rejection.

import { z } from "zod";
import type { CityProfile, HorizonMin, Interventions, RainPresetId, SimulationParams } from "@/lib/types";

export const ZERO_INTERVENTIONS: Interventions = {
  drainageCapacityIncreasePct: 0,
  blockageReductionPct: 0,
  greenIncreasePct: 0,
  permeabilityIncreasePct: 0,
  additionalStorageM3PerZone: 0,
  harvestingM3PerHourPerZone: 0,
};

export interface RainPreset {
  id: Exclude<RainPresetId, "custom">;
  label: string;
  rainfallIntensityMmH: number;
  rainfallDurationMin: number;
  description: string;
  assumptions: string[];
}

export const RAIN_PRESETS: RainPreset[] = [
  {
    id: "light",
    label: "Light rainfall",
    rainfallIntensityMmH: 5,
    rainfallDurationMin: 60,
    description: "Light, short shower.",
    assumptions: ["Constant intensity 5 mm/h", "Duration 60 min (total 5 mm)", "Illustrative scenario, not an IMD category"],
  },
  {
    id: "moderate",
    label: "Moderate rainfall",
    rainfallIntensityMmH: 20,
    rainfallDurationMin: 120,
    description: "Sustained moderate rain.",
    assumptions: ["Constant intensity 20 mm/h", "Duration 120 min (total 40 mm)", "Illustrative scenario"],
  },
  {
    id: "heavy",
    label: "Heavy rainfall",
    rainfallIntensityMmH: 50,
    rainfallDurationMin: 120,
    description: "Intense convective burst used as the demonstration storm.",
    assumptions: ["Constant intensity 50 mm/h", "Duration 120 min (total 100 mm)", "Design-style burst; not a classified IMD warning level"],
  },
  {
    id: "extreme",
    label: "Extreme rainfall",
    rainfallIntensityMmH: 100,
    rainfallDurationMin: 90,
    description: "Stress-test cloudburst.",
    assumptions: ["Constant intensity 100 mm/h", "Duration 90 min (total 150 mm)", "Stress test; not a forecast"],
  },
];

export function presetIdFor(intensityMmH: number, durationMin: number): RainPresetId {
  const match = RAIN_PRESETS.find(
    (p) => p.rainfallIntensityMmH === intensityMmH && p.rainfallDurationMin === durationMin,
  );
  return match ? match.id : "custom";
}

export function applyRainPreset(params: SimulationParams, id: RainPresetId): SimulationParams {
  if (id === "custom") return { ...params, presetId: "custom" };
  const preset = RAIN_PRESETS.find((p) => p.id === id);
  if (!preset) return params;
  return {
    ...params,
    presetId: id,
    rainfallIntensityMmH: preset.rainfallIntensityMmH,
    rainfallDurationMin: Math.min(preset.rainfallDurationMin, params.horizonMin),
  };
}

/** City-specific default configuration (synthetic city means). */
export function defaultParamsForCity(profile: CityProfile): SimulationParams {
  return {
    presetId: "heavy",
    rainfallIntensityMmH: 50,
    rainfallDurationMin: 120,
    horizonMin: 180,
    drainageCapacityFactor: 1,
    drainageBlockage: profile.means.blockage,
    surfacePermeability: profile.means.permeability,
    soilInfiltrationMmH: profile.means.soilMmH,
    reliefScale: 1,
    storageFactor: 1,
    greenCoverage: profile.means.green,
  };
}

export const HORIZON_OPTIONS: Array<{ value: HorizonMin; label: string }> = [
  { value: 30, label: "30 minutes" },
  { value: 60, label: "1 hour" },
  { value: 180, label: "3 hours" },
  { value: 360, label: "6 hours" },
];

export const SPEED_OPTIONS = [1, 2, 4, 8] as const;

export const PARAM_LIMITS = {
  rainfallIntensityMmH: { min: 0, max: 200, step: 1, label: "Rainfall intensity", unit: "mm/h" },
  rainfallDurationMin: { min: 0, max: 360, step: 15, label: "Rainfall duration", unit: "min" },
  drainageCapacityFactor: { min: 0.25, max: 2, step: 0.05, label: "Drainage capacity factor", unit: "×" },
  drainageBlockage: { min: 0, max: 0.9, step: 0.01, label: "Drainage blockage (city average)", unit: "fraction" },
  surfacePermeability: { min: 0, max: 1, step: 0.01, label: "Surface permeability (city average)", unit: "fraction" },
  soilInfiltrationMmH: { min: 0.5, max: 40, step: 0.5, label: "Soil infiltration rate", unit: "mm/h" },
  reliefScale: { min: 0, max: 2, step: 0.05, label: "Terrain elevation relief", unit: "×" },
  storageFactor: { min: 0, max: 3, step: 0.05, label: "Stormwater storage factor", unit: "×" },
  greenCoverage: { min: 0, max: 0.6, step: 0.01, label: "Green coverage (city average)", unit: "fraction" },
} as const;

export type NumericParamKey = keyof typeof PARAM_LIMITS;

export const INTERVENTION_LIMITS = {
  drainageCapacityIncreasePct: { min: 0, max: 100, step: 1, label: "Increased drainage capacity", unit: "%" },
  blockageReductionPct: { min: 0, max: 100, step: 1, label: "Reduced drainage blockage", unit: "% of blockage removed" },
  greenIncreasePct: { min: 0, max: 30, step: 1, label: "Increased green coverage", unit: "percentage points" },
  permeabilityIncreasePct: { min: 0, max: 50, step: 1, label: "Improved surface permeability", unit: "percentage points" },
  additionalStorageM3PerZone: { min: 0, max: 50000, step: 500, label: "Additional retention storage", unit: "m³ per zone" },
  harvestingM3PerHourPerZone: { min: 0, max: 500, step: 5, label: "Rainwater harvesting capacity", unit: "m³/h per zone" },
} as const;

export type InterventionKey = keyof typeof INTERVENTION_LIMITS;

export const paramsObjectSchema = z.object({
  presetId: z.enum(["light", "moderate", "heavy", "extreme", "custom"]),
  rainfallIntensityMmH: z.number().min(PARAM_LIMITS.rainfallIntensityMmH.min).max(PARAM_LIMITS.rainfallIntensityMmH.max),
  rainfallDurationMin: z.number().min(PARAM_LIMITS.rainfallDurationMin.min).max(PARAM_LIMITS.rainfallDurationMin.max),
  horizonMin: z.union([z.literal(30), z.literal(60), z.literal(180), z.literal(360)]),
  drainageCapacityFactor: z.number().min(PARAM_LIMITS.drainageCapacityFactor.min).max(PARAM_LIMITS.drainageCapacityFactor.max),
  drainageBlockage: z.number().min(PARAM_LIMITS.drainageBlockage.min).max(PARAM_LIMITS.drainageBlockage.max),
  surfacePermeability: z.number().min(PARAM_LIMITS.surfacePermeability.min).max(PARAM_LIMITS.surfacePermeability.max),
  soilInfiltrationMmH: z.number().min(PARAM_LIMITS.soilInfiltrationMmH.min).max(PARAM_LIMITS.soilInfiltrationMmH.max),
  reliefScale: z.number().min(PARAM_LIMITS.reliefScale.min).max(PARAM_LIMITS.reliefScale.max),
  storageFactor: z.number().min(PARAM_LIMITS.storageFactor.min).max(PARAM_LIMITS.storageFactor.max),
  greenCoverage: z.number().min(PARAM_LIMITS.greenCoverage.min).max(PARAM_LIMITS.greenCoverage.max),
});

export const paramsSchema = paramsObjectSchema.refine((p) => p.rainfallDurationMin <= p.horizonMin, {
  message: "Rainfall duration cannot exceed the simulation horizon",
  path: ["rainfallDurationMin"],
});

export const interventionsSchema = z.object({
  drainageCapacityIncreasePct: z.number().min(0).max(100),
  blockageReductionPct: z.number().min(0).max(100),
  greenIncreasePct: z.number().min(0).max(30),
  permeabilityIncreasePct: z.number().min(0).max(50),
  additionalStorageM3PerZone: z.number().min(0).max(50000),
  harvestingM3PerHourPerZone: z.number().min(0).max(500),
});
