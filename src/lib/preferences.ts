// User preferences: schema, defaults and tolerant parsing (each field falls back independently).

import { z } from "zod";
import type { LayerState, Preferences } from "@/lib/types";

export const PREFERENCES_KEY = "citypulse.preferences";
export const PREFERENCES_VERSION = 1;

export const DEFAULT_LAYERS: LayerState = {
  elevation: false,
  floodRisk: true,
  waterDepth: true,
  drainage: false,
  vulnerability: false,
  roadAccess: false,
  interventions: true,
};

export const DEFAULT_PREFERENCES: Preferences = {
  renderQuality: "high",
  reducedMotion: "system",
  sceneTimeOfDay: "day",
  temperatureUnit: "C",
  rainfallUnit: "mm",
  depthUnit: "m",
  volumeUnit: "m3",
  demoMode: false,
  defaultLayers: DEFAULT_LAYERS,
};

const bool = (fallback: boolean) => z.boolean().catch(fallback);

const layersSchema = z
  .object({
    elevation: bool(DEFAULT_LAYERS.elevation),
    floodRisk: bool(DEFAULT_LAYERS.floodRisk),
    waterDepth: bool(DEFAULT_LAYERS.waterDepth),
    drainage: bool(DEFAULT_LAYERS.drainage),
    vulnerability: bool(DEFAULT_LAYERS.vulnerability),
    roadAccess: bool(DEFAULT_LAYERS.roadAccess),
    interventions: bool(DEFAULT_LAYERS.interventions),
  })
  .catch(DEFAULT_LAYERS);

export const preferencesSchema = z
  .object({
    renderQuality: z.enum(["low", "balanced", "high"]).catch(DEFAULT_PREFERENCES.renderQuality),
    reducedMotion: z.enum(["system", "on", "off"]).catch(DEFAULT_PREFERENCES.reducedMotion),
    temperatureUnit: z.enum(["C", "F"]).catch(DEFAULT_PREFERENCES.temperatureUnit),
    rainfallUnit: z.enum(["mm", "in"]).catch(DEFAULT_PREFERENCES.rainfallUnit),
    depthUnit: z.enum(["m", "ft"]).catch(DEFAULT_PREFERENCES.depthUnit),
    volumeUnit: z.enum(["m3", "ML"]).catch(DEFAULT_PREFERENCES.volumeUnit),
    demoMode: bool(DEFAULT_PREFERENCES.demoMode),
    sceneTimeOfDay: z.enum(["day", "night"]).catch(DEFAULT_PREFERENCES.sceneTimeOfDay),
    defaultLayers: layersSchema,
  })
  .catch(DEFAULT_PREFERENCES);

export function parsePreferences(raw: unknown): Preferences {
  const parsed = preferencesSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}
