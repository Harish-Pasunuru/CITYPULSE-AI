// Single source of computed simulation results for every module. Results are memoised by the
// exact inputs (city, parameters, interventions) so the dashboard, 3D scene, charts, advisor,
// comparison and reports all read the same object instead of recalculating independent copies.

import { useMemo } from "react";
import { useAppStore } from "@/store/appStore";
import { getCityModelForLocation } from "@/lib/simulation/zones";
import { runSimulation } from "@/lib/simulation/engine";
import { generateRecommendations, type Recommendation } from "@/lib/recommendations";
import { ZERO_INTERVENTIONS } from "@/lib/simulation/presets";
import type { CityModel, Interventions, SimulationParams, SimulationResult } from "@/lib/types";

export interface SimulationBundle {
  city: CityModel;
  /** no interventions: the unmitigated baseline */
  baseline: SimulationResult;
  /** baseline + the user's hypothetical interventions */
  scenario: SimulationResult;
  /** recommendations derived from the baseline (what needs fixing) */
  recommendations: Recommendation[];
}

const CACHE_LIMIT = 8;
const bundleCache = new Map<string, SimulationBundle>();

export function computeBundle(city: CityModel, params: SimulationParams, interventions: Interventions): SimulationBundle {
  const key = JSON.stringify({ city: city.id, params, interventions });
  const hit = bundleCache.get(key);
  if (hit) return hit;
  const baseline = runSimulation(city, params, ZERO_INTERVENTIONS);
  const scenario = runSimulation(city, params, interventions);
  const bundle: SimulationBundle = {
    city,
    baseline,
    scenario,
    recommendations: generateRecommendations(city, baseline),
  };
  bundleCache.set(key, bundle);
  if (bundleCache.size > CACHE_LIMIT) {
    const oldest = bundleCache.keys().next().value;
    if (oldest !== undefined) bundleCache.delete(oldest);
  }
  return bundle;
}

export function useSimulationBundle(): SimulationBundle {
  const activeLocation = useAppStore((s) => s.activeLocation);
  const params = useAppStore((s) => s.params);
  const interventions = useAppStore((s) => s.interventions);
  return useMemo(
    () => computeBundle(getCityModelForLocation(activeLocation), params, interventions),
    [activeLocation, params, interventions],
  );
}
