// Explainable, rule-based infrastructure recommendations. Each rule states its trigger, the
// evidence values from the simulation, and a suggested hypothetical intervention. The effect of
// applying a suggestion is NOT assumed here: it is measured by the simulation engine in the
// Before/After comparison.

import type { CityModel, Interventions, SimulationResult, ZoneOutcome } from "@/lib/types";
import { DEPTH_THRESHOLDS_M } from "@/lib/risk";
import { INTERVENTION_LIMITS, ZERO_INTERVENTIONS, type InterventionKey } from "@/lib/simulation/presets";

export type RecCategory = "maintenance" | "drainage" | "storage" | "permeability" | "harvesting" | "greening";

export interface Recommendation {
  id: string;
  zoneId: string;
  zoneIndex: number;
  locality: string;
  category: RecCategory;
  /** 0–100, higher = more urgent (depth severity + rule weight) */
  priority: number;
  title: string;
  rationale: string;
  expectedEffect: string;
  evidence: Array<{ label: string; value: string }>;
  interventionKey: InterventionKey;
  /** suggested value for the hypothetical intervention, in that intervention's unit */
  suggestedValue: number;
  provenance: "rule-based suggestion · hypothetical intervention · synthetic model inputs";
}

export const RECOMMENDATION_RULES: Array<{ category: RecCategory; trigger: string; suggestion: string }> = [
  {
    category: "maintenance",
    trigger: `Effective drainage blockage ≥ 20% in a zone with simulated ponding ≥ ${DEPTH_THRESHOLDS_M.moderate} m`,
    suggestion: "Desilt and clear drain inlets (blockage reduced by 50%)",
  },
  {
    category: "drainage",
    trigger: "Peak drain utilisation ≥ 85% of effective outlet capacity",
    suggestion: "Increase drainage capacity so utilisation targets 70% (capacity ↑ = util/0.70 − 1)",
  },
  {
    category: "storage",
    trigger: `Peak simulated depth ≥ ${DEPTH_THRESHOLDS_M.high} m`,
    suggestion: "Add retention storage equal to the peak ponded volume that exceeds current storage",
  },
  {
    category: "permeability",
    trigger: "Effective permeability < 40% and building density ≥ 60% with ponding",
    suggestion: "Permeable pavement on footpaths and parking (+20 percentage points)",
  },
  {
    category: "harvesting",
    trigger: "Building density ≥ 70% with ponding; roof area = 35% of zone area",
    suggestion: "Rainwater tanks capturing 5% of roof-runoff inflow rate (0.8 collection efficiency)",
  },
  {
    category: "greening",
    trigger: "Effective green coverage < 20% with ponding",
    suggestion: "Tree pits and green buffers (+10 percentage points)",
  },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pct = (f: number) => `${(f * 100).toFixed(0)}%`;
const m3 = (v: number) => `${Math.round(v).toLocaleString("en-IN")} m³`;

export function generateRecommendations(city: CityModel, result: SimulationResult): Recommendation[] {
  const recs: Recommendation[] = [];
  const candidates = result.zones
    .filter((z) => z.peakDepthM >= DEPTH_THRESHOLDS_M.moderate)
    .sort((a, b) => b.peakDepthM - a.peakDepthM)
    .slice(0, 10);

  for (const z of candidates) {
    const zone = city.zones[z.index];
    const severity = Math.min(1, z.peakDepthM / 0.5) * 60;

    const add = (
      category: RecCategory,
      weight: number,
      title: string,
      rationale: string,
      expectedEffect: string,
      evidence: Array<{ label: string; value: string }>,
      interventionKey: InterventionKey,
      suggestedValue: number,
    ) => {
      const limits = INTERVENTION_LIMITS[interventionKey];
      recs.push({
        id: `${z.zoneId}-${category}`,
        zoneId: z.zoneId,
        zoneIndex: z.index,
        locality: z.locality,
        category,
        priority: Math.round(clamp(severity + weight, 0, 100)),
        title,
        rationale,
        expectedEffect,
        evidence,
        interventionKey,
        suggestedValue: Math.round(clamp(suggestedValue, limits.min, limits.max)),
        provenance: "rule-based suggestion · hypothetical intervention · synthetic model inputs",
      });
    };

    if (z.effectiveBlockage >= 0.2) {
      add(
        "maintenance",
        20,
        "Desilt and clear drain inlets",
        `Effective blockage is ${pct(z.effectiveBlockage)}, so outlet capacity is reduced by the same share.`,
        "Restores outlet capacity; the size of the effect is measured in the Before/After comparison.",
        [
          { label: "Effective blockage", value: pct(z.effectiveBlockage) },
          { label: "Peak drain utilisation", value: pct(z.peakDrainUtilisation) },
        ],
        "blockageReductionPct",
        50,
      );
    }

    if (z.peakDrainUtilisation >= 0.85) {
      const increase = (z.peakDrainUtilisation / 0.7 - 1) * 100;
      add(
        "drainage",
        25,
        "Increase drainage capacity or add a parallel drain",
        `Drains reached ${pct(z.peakDrainUtilisation)} of effective capacity at peak, so outflow was close to its limit.`,
        "Raises outlet capacity; check the effect with the comparison view.",
        [
          { label: "Peak drain utilisation", value: pct(z.peakDrainUtilisation) },
          { label: "Effective drainage capacity", value: `${Math.round(z.effectiveDrainM3H).toLocaleString("en-IN")} m³/h` },
        ],
        "drainageCapacityIncreasePct",
        increase,
      );
    }

    if (z.peakDepthM >= DEPTH_THRESHOLDS_M.high) {
      const needed = Math.max(0, z.peakVolumeM3 - z.effectiveStorageM3);
      if (needed > 0) {
        add(
          "storage",
          30,
          "Add retention storage (detention basin)",
          `Peak ponded volume exceeds existing storage by ${m3(needed)}.`,
          "Holds peak runoff above ground; effect is computed by the engine.",
          [
            { label: "Peak simulated depth", value: `${z.peakDepthM.toFixed(2)} m` },
            { label: "Peak stored + ponded volume", value: m3(z.peakVolumeM3) },
            { label: "Existing storage", value: m3(z.effectiveStorageM3) },
          ],
          "additionalStorageM3PerZone",
          Math.ceil(needed / 500) * 500,
        );
      }
    }

    if (z.effectivePermeability < 0.4 && z.buildingDensity >= 0.6) {
      add(
        "permeability",
        10,
        "Permeable pavement on footpaths and parking",
        `Effective permeability is ${pct(z.effectivePermeability)} in a dense zone (building density ${pct(z.buildingDensity)}).`,
        "Lets part of the paved runoff infiltrate, limited by soil capacity.",
        [
          { label: "Effective permeability", value: pct(z.effectivePermeability) },
          { label: "Building density", value: pct(z.buildingDensity) },
        ],
        "permeabilityIncreasePct",
        20,
      );
    }

    if (z.buildingDensity >= 0.7 && result.params.rainfallIntensityMmH > 0) {
      const roofArea = z.buildingDensity * 0.35 * z.areaM2;
      const roofInflowM3H = roofArea * (result.params.rainfallIntensityMmH / 1000);
      add(
        "harvesting",
        8,
        "Rainwater harvesting on large rooftops",
        `Dense roofs (${pct(z.buildingDensity)} building density) produce large runoff volumes during the storm.`,
        "Diverts a share of roof runoff into tanks, reducing surface water.",
        [
          { label: "Estimated roof area (35% of zone)", value: `${Math.round(roofArea).toLocaleString("en-IN")} m²` },
          { label: "Roof runoff inflow rate", value: `${Math.round(roofInflowM3H).toLocaleString("en-IN")} m³/h` },
        ],
        "harvestingM3PerHourPerZone",
        0.05 * 0.8 * roofInflowM3H,
      );
    }

    if (z.effectiveGreen < 0.2) {
      add(
        "greening",
        5,
        "Tree pits and green buffers",
        `Effective green coverage is ${pct(z.effectiveGreen)}; vegetated ground infiltrates more water.`,
        "Adds vegetated infiltration area; effect is computed by the engine.",
        [{ label: "Effective green coverage", value: pct(z.effectiveGreen) }],
        "greenIncreasePct",
        10,
      );
    }
  }

  return recs.sort((a, b) => b.priority - a.priority).slice(0, 25);
}

/**
 * Converts recommendations into one city-wide set of hypothetical interventions.
 * Each intervention is the mean of the suggested values across the flagged zones.
 */
export function interventionsFromRecommendations(recs: Recommendation[]): Interventions {
  const out: Interventions = { ...ZERO_INTERVENTIONS };
  (Object.keys(out) as InterventionKey[]).forEach((key) => {
    const values = recs.filter((r) => r.interventionKey === key).map((r) => r.suggestedValue);
    if (values.length > 0) {
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const limits = INTERVENTION_LIMITS[key];
      out[key] = Math.round(clamp(mean, limits.min, limits.max));
    }
  });
  return out;
}

export function zoneNeedsAttention(z: ZoneOutcome): boolean {
  return z.peakDepthM >= DEPTH_THRESHOLDS_M.moderate;
}
