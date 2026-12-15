import { describe, expect, it } from "vitest";
import { CITY_PROFILES } from "@/lib/cities";
import { getCityModel } from "@/lib/simulation/zones";
import { runSimulation, compareRuns } from "@/lib/simulation/engine";
import { defaultParamsForCity, INTERVENTION_LIMITS, ZERO_INTERVENTIONS } from "@/lib/simulation/presets";
import { classifyDepth, classifyRoadAccess, vulnerabilityClass, DEPTH_THRESHOLDS_M, ROAD_THRESHOLDS_M } from "@/lib/risk";
import { generateRecommendations, interventionsFromRecommendations } from "@/lib/recommendations";
import type { SimulationParams } from "@/lib/types";

const city = getCityModel("hyderabad");
const heavy: SimulationParams = {
  ...defaultParamsForCity(CITY_PROFILES.hyderabad),
  presetId: "heavy",
  rainfallIntensityMmH: 50,
  rainfallDurationMin: 120,
  horizonMin: 180,
};

describe("risk classification", () => {
  it("classifies depth at the documented thresholds", () => {
    expect(classifyDepth(0)).toBe("Low");
    expect(classifyDepth(DEPTH_THRESHOLDS_M.moderate - 0.001)).toBe("Low");
    expect(classifyDepth(DEPTH_THRESHOLDS_M.moderate)).toBe("Moderate");
    expect(classifyDepth(DEPTH_THRESHOLDS_M.high)).toBe("High");
    expect(classifyDepth(DEPTH_THRESHOLDS_M.severe)).toBe("Severe");
  });

  it("rejects negative or non-finite depths", () => {
    expect(() => classifyDepth(-0.1)).toThrow(RangeError);
    expect(() => classifyDepth(Number.NaN)).toThrow(RangeError);
    expect(() => classifyRoadAccess(-1)).toThrow(RangeError);
  });

  it("classifies road accessibility as illustrative thresholds, including potentially inaccessible", () => {
    expect(classifyRoadAccess(0)).toBe("low");
    expect(classifyRoadAccess(ROAD_THRESHOLDS_M.moderate)).toBe("moderate");
    expect(classifyRoadAccess(ROAD_THRESHOLDS_M.high)).toBe("high");
    expect(classifyRoadAccess(ROAD_THRESHOLDS_M.inaccessible)).toBe("inaccessible");
  });

  it("vulnerability rises with depth and building density", () => {
    expect(vulnerabilityClass(0, 0.1)).toBe("Low");
    expect(vulnerabilityClass(0.5, 1)).toBe("Severe");
    expect(vulnerabilityClass(0.2, 0.9)).not.toBe("Low");
  });
});

describe("recommendation generation", () => {
  it("produces no recommendations when there is no rain", () => {
    const r = runSimulation(city, { ...heavy, rainfallIntensityMmH: 0, rainfallDurationMin: 0 });
    expect(generateRecommendations(city, r)).toHaveLength(0);
  });

  it("produces explainable, ordered recommendations for a heavy storm", () => {
    const r = runSimulation(city, heavy);
    const recs = generateRecommendations(city, r);
    expect(recs.length).toBeGreaterThan(0);
    for (let i = 1; i < recs.length; i++) {
      expect(recs[i - 1].priority).toBeGreaterThanOrEqual(recs[i].priority);
    }
    for (const rec of recs) {
      expect(rec.rationale.length).toBeGreaterThan(10);
      expect(rec.evidence.length).toBeGreaterThan(0);
      expect(rec.provenance).toContain("hypothetical");
      const limits = INTERVENTION_LIMITS[rec.interventionKey];
      expect(rec.suggestedValue).toBeGreaterThanOrEqual(limits.min);
      expect(rec.suggestedValue).toBeLessThanOrEqual(limits.max);
    }
  });

  it("converts recommendations into one averaged hypothetical intervention set within limits", () => {
    const recs = generateRecommendations(city, runSimulation(city, heavy));
    const iv = interventionsFromRecommendations(recs);
    (Object.keys(iv) as Array<keyof typeof iv>).forEach((k) => {
      expect(iv[k]).toBeGreaterThanOrEqual(0);
      expect(iv[k]).toBeLessThanOrEqual(INTERVENTION_LIMITS[k].max);
    });
    expect(interventionsFromRecommendations([])).toEqual(ZERO_INTERVENTIONS);
  });

  it("applying the advisor's suggestions does not increase the peak (engine-measured)", () => {
    const recs = generateRecommendations(city, runSimulation(city, heavy));
    const cmp = compareRuns(city, heavy, interventionsFromRecommendations(recs));
    expect(cmp.after.summary.peakTotalVolumeM3).toBeLessThanOrEqual(cmp.before.summary.peakTotalVolumeM3 + 1e-6);
  });
});
