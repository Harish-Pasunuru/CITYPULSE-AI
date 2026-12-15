import { describe, expect, it } from "vitest";
import { CITY_PROFILES } from "@/lib/cities";
import { buildCityModel, getCityModel } from "@/lib/simulation/zones";
import { compareRuns, effectiveZone, runSimulation, TIME_STEP_MIN, COMPARISON_METRICS } from "@/lib/simulation/engine";
import { defaultParamsForCity, RAIN_PRESETS, ZERO_INTERVENTIONS, applyRainPreset } from "@/lib/simulation/presets";
import { buildReport } from "@/lib/reports";
import { generateRecommendations } from "@/lib/recommendations";
import type { Interventions, SimulationParams } from "@/lib/types";

const city = getCityModel("hyderabad");

function params(over: Partial<SimulationParams> = {}): SimulationParams {
  return { ...defaultParamsForCity(CITY_PROFILES.hyderabad), ...over };
}

const MODERATE = RAIN_PRESETS.find((p) => p.id === "moderate")!;
const EXTREME = RAIN_PRESETS.find((p) => p.id === "extreme")!;

describe("zero rainfall", () => {
  it("keeps every zone at zero volume and depth", () => {
    const r = runSimulation(city, params({ rainfallIntensityMmH: 0, rainfallDurationMin: 0 }));
    expect(r.summary.peakTotalVolumeM3).toBe(0);
    expect(r.summary.maxDepthM).toBe(0);
    expect(r.summary.totalRainfallM3).toBe(0);
    expect(r.summary.affectedZones).toBe(0);
    expect(r.conservation.passed).toBe(true);
  });
});

describe("normal rainfall", () => {
  it("delivers exactly the configured rain volume and conserves water", () => {
    const p = params({ rainfallIntensityMmH: MODERATE.rainfallIntensityMmH, rainfallDurationMin: MODERATE.rainfallDurationMin, horizonMin: 180 });
    const r = runSimulation(city, p);
    // 20 mm/h for 2 h over 25 zones × 1 km² = 0.04 m × 25,000,000 m² = 1,000,000 m³
    expect(r.summary.totalRainfallM3).toBeCloseTo(1_000_000, 0);
    expect(r.conservation.passed).toBe(true);
    expect(r.conservation.relativeResidual).toBeLessThan(1e-9);
    expect(r.summary.peakTotalVolumeM3).toBeGreaterThan(0);
  });

  it("produces one snapshot per fixed time step plus the initial state", () => {
    const r = runSimulation(city, params({ horizonMin: 60, rainfallDurationMin: 60 }));
    expect(TIME_STEP_MIN).toBe(5);
    expect(r.steps).toHaveLength(60 / TIME_STEP_MIN + 1);
    expect(r.steps[0].minute).toBe(0);
    expect(r.steps[r.steps.length - 1].minute).toBe(60);
  });
});

describe("extreme rainfall", () => {
  it("creates more water and deeper ponding than moderate rain, and still conserves", () => {
    const moderate = runSimulation(city, params({ ...applyRainPreset(params(), "moderate"), horizonMin: 360 }));
    const extreme = runSimulation(city, params({ ...applyRainPreset(params(), "extreme"), horizonMin: 360 }));
    expect(extreme.summary.peakTotalVolumeM3).toBeGreaterThan(moderate.summary.peakTotalVolumeM3);
    expect(extreme.summary.maxDepthM).toBeGreaterThan(moderate.summary.maxDepthM);
    expect(extreme.summary.totalRainfallM3).toBeCloseTo(EXTREME.rainfallIntensityMmH * (EXTREME.rainfallDurationMin / 60) * 0.001 * 25_000_000, 0);
    expect(extreme.conservation.passed).toBe(true);
  });
});

describe("negative input rejection", () => {
  it("throws for negative rainfall, blockage, storage and intervention values", () => {
    expect(() => runSimulation(city, params({ rainfallIntensityMmH: -5 }))).toThrow();
    expect(() => runSimulation(city, params({ drainageBlockage: -0.1 }))).toThrow();
    expect(() => runSimulation(city, params({ storageFactor: -1 }))).toThrow();
    expect(() =>
      runSimulation(city, params(), { ...ZERO_INTERVENTIONS, additionalStorageM3PerZone: -10 }),
    ).toThrow();
  });

  it("rejects rainfall duration longer than the horizon", () => {
    expect(() => runSimulation(city, params({ horizonMin: 30, rainfallDurationMin: 120 }))).toThrow();
  });
});

describe("water-volume conservation and non-negativity", () => {
  it("passes for several combinations of relief, blockage and storage", () => {
    const variants: Array<Partial<SimulationParams>> = [
      { reliefScale: 0 },
      { reliefScale: 2, drainageBlockage: 0.8 },
      { storageFactor: 0, greenCoverage: 0.6 },
      { soilInfiltrationMmH: 40, surfacePermeability: 0.9 },
      { rainfallIntensityMmH: 150, rainfallDurationMin: 180, horizonMin: 360 },
    ];
    for (const v of variants) {
      const r = runSimulation(city, params(v));
      expect(r.conservation.passed).toBe(true);
      expect(r.conservation.minVolumeM3).toBeGreaterThanOrEqual(0);
      r.steps.forEach((s) => {
        expect(s.zoneVolumeM3.every((x) => x >= 0)).toBe(true);
        expect(s.zoneDepthM.every((x) => x >= 0)).toBe(true);
      });
    }
  });
});

describe("drainage improvements", () => {
  it("increasing drainage capacity and reducing blockage cannot increase the peak", () => {
    const p = params({ rainfallIntensityMmH: 50, rainfallDurationMin: 120, horizonMin: 180 });
    const cmp = compareRuns(city, p, { ...ZERO_INTERVENTIONS, drainageCapacityIncreasePct: 80, blockageReductionPct: 60 });
    const peakBefore = cmp.before.summary.peakTotalVolumeM3;
    const peakAfter = cmp.after.summary.peakTotalVolumeM3;
    expect(peakAfter).toBeLessThanOrEqual(peakBefore);
    expect(cmp.after.summary.totalDrainedM3).toBeGreaterThan(cmp.before.summary.totalDrainedM3);
    expect(cmp.after.conservation.passed).toBe(true);
  });
});

describe("infiltration calculations", () => {
  it("more soil infiltration removes more water and reduces ponding", () => {
    const low = runSimulation(city, params({ soilInfiltrationMmH: 2 }));
    const high = runSimulation(city, params({ soilInfiltrationMmH: 30 }));
    expect(high.summary.totalInfiltratedM3).toBeGreaterThan(low.summary.totalInfiltratedM3);
    expect(high.summary.peakTotalVolumeM3).toBeLessThan(low.summary.peakTotalVolumeM3);
  });

  it("computes impervious share with the documented formula", () => {
    const zone = city.zones[7];
    const p = params();
    const e = effectiveZone(zone, city, p, ZERO_INTERVENTIONS);
    const g = Math.min(0.9, Math.max(0, zone.greenCoverage + (p.greenCoverage - city.means.green)));
    const expected = Math.min(0.95, Math.max(0.05, 0.2 + 0.6 * zone.buildingDensity - 0.5 * g));
    expect(e.impervious).toBeCloseTo(expected, 10);
  });
});

describe("storage capacity", () => {
  it("storage factor and added retention storage lower the peak depth", () => {
    const base = runSimulation(city, params({ storageFactor: 0 }));
    const stored = runSimulation(city, params({ storageFactor: 3 }));
    expect(stored.summary.maxDepthM).toBeLessThanOrEqual(base.summary.maxDepthM);
    const iv: Interventions = { ...ZERO_INTERVENTIONS, additionalStorageM3PerZone: 20000 };
    const withBasin = runSimulation(city, params(), iv);
    const none = runSimulation(city, params());
    expect(withBasin.summary.maxDepthM).toBeLessThanOrEqual(none.summary.maxDepthM);
    expect(withBasin.zones[0].effectiveStorageM3).toBeGreaterThan(none.zones[0].effectiveStorageM3);
  });
});

describe("terrain redistribution", () => {
  it("changes the spatial distribution of water while conserving the total", () => {
    const flat = runSimulation(city, params({ reliefScale: 0 }));
    const relief = runSimulation(city, params({ reliefScale: 2 }));
    expect(flat.conservation.passed).toBe(true);
    expect(relief.conservation.passed).toBe(true);
    const flatVols = flat.steps[flat.steps.length - 1].zoneVolumeM3;
    const reliefVols = relief.steps[relief.steps.length - 1].zoneVolumeM3;
    expect(reliefVols.some((v, i) => Math.abs(v - flatVols[i]) > 1)).toBe(true);
    expect(relief.summary.totalRainfallM3).toBeCloseTo(flat.summary.totalRainfallM3, 3);
  });
});

describe("deterministic results", () => {
  it("identical inputs give identical outputs, and generated cities are reproducible", () => {
    const p = params({ rainfallIntensityMmH: 60, horizonMin: 180 });
    const a = JSON.stringify(runSimulation(city, p, { ...ZERO_INTERVENTIONS, harvestingM3PerHourPerZone: 100 }));
    const b = JSON.stringify(runSimulation(city, p, { ...ZERO_INTERVENTIONS, harvestingM3PerHourPerZone: 100 }));
    expect(a).toBe(b);
    expect(JSON.stringify(buildCityModel(CITY_PROFILES.hyderabad))).toBe(JSON.stringify(buildCityModel(CITY_PROFILES.hyderabad)));
  });
});

describe("before and after comparison", () => {
  it("computes differences from the engine (no hard-coded percentages)", () => {
    const cmp = compareRuns(city, params(), { ...ZERO_INTERVENTIONS, additionalStorageM3PerZone: 30000 });
    expect(cmp.deltas).toHaveLength(COMPARISON_METRICS.length);
    const peak = cmp.deltas.find((d) => d.key === "peakTotalVolumeM3")!;
    expect(peak.before).toBe(cmp.before.summary.peakTotalVolumeM3);
    expect(peak.after).toBe(cmp.after.summary.peakTotalVolumeM3);
    expect(peak.reductionPct).toBeCloseTo(((peak.before - peak.after) / peak.before) * 100, 10);
  });

  it("is identical for baseline vs baseline (no interventions)", () => {
    const cmp = compareRuns(city, params(), ZERO_INTERVENTIONS);
    expect(cmp.deltas.every((d) => d.change === 0)).toBe(true);
  });
});

describe("city-specific models", () => {
  it("generates a 5×5 grid with 25 unique zone identifiers and synthetic parameters per city", () => {
    const names = Object.keys(CITY_PROFILES) as Array<keyof typeof CITY_PROFILES>;
    expect(names).toHaveLength(10);
    const signatures = new Set<string>();
    for (const id of names) {
      const model = getCityModel(id);
      expect(model.zones).toHaveLength(25);
      expect(new Set(model.zones.map((z) => z.id)).size).toBe(25);
      signatures.add(JSON.stringify(model.zones.map((z) => z.elevationM)));
    }
    expect(signatures.size).toBe(10);
  });
});

describe("report consistency", () => {
  it("report summary and zone table match the same engine result", () => {
    const r = runSimulation(city, params({ horizonMin: 180 }));
    const recs = generateRecommendations(city, r);
    const report = buildReport(city, r, recs, new Date(0).toISOString());
    expect(report.zoneRows).toHaveLength(25);
    const totalPeak = report.zoneRows.reduce((s, z) => s + z.peak_volume_m3, 0);
    expect(totalPeak).toBeGreaterThan(0);
    const summaryRow = report.summaryRows.find((row) => row.label.startsWith("Peak accumulated"));
    expect(summaryRow?.value).toContain(Math.round(r.summary.peakTotalVolumeM3).toLocaleString("en-IN"));
    expect(report.conservation.startsWith("Passed")).toBe(true);
  });
});

describe("zone naming", () => {
  it("uses the documented preset list", () => {
    expect(RAIN_PRESETS.map((p) => p.id)).toEqual(["light", "moderate", "heavy", "extreme"]);
    expect(MODERATE.rainfallIntensityMmH).toBe(20);
  });
});
