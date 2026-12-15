import { describe, expect, it } from "vitest";
import { createScenario, summariseScenario } from "@/lib/scenarios";
import { defaultParamsForCity } from "@/lib/simulation/presets";
import { CITY_PROFILES } from "@/lib/cities";
import { locationFromSearch } from "@/lib/location";
import type { GeocodingResult } from "@/lib/types";

const noInterventions = {
  drainageCapacityIncreasePct: 0,
  blockageReductionPct: 0,
  greenIncreasePct: 0,
  permeabilityIncreasePct: 0,
  additionalStorageM3PerZone: 0,
  harvestingM3PerHourPerZone: 0,
};

const irkutsk = {
  id: "irkutsk",
  name: "Irkutsk",
  latitude: 52.349,
  longitude: 104.279,
  country: "Russia",
  countryCode: "RU",
  admin1: "Irkutsk Oblast",
  timezone: "Asia/Irkutsk",
  elevationM: 447,
  population: 600000,
} as GeocodingResult;

describe("scenario location snapshots", () => {
  it("stores the full location so a non-preset scenario can be restored", () => {
    const location = locationFromSearch(irkutsk);
    const scenario = createScenario({
      name: "Irkutsk test",
      cityId: location.cityId,
      location,
      params: { ...defaultParamsForCity(CITY_PROFILES.hyderabad), rainfallIntensityMmH: 50, rainfallDurationMin: 120 },
      interventions: noInterventions,
    });
    expect(scenario.cityId).toBeNull();
    expect(scenario.location?.name).toBe("Irkutsk");
    expect(scenario.location?.lat).toBeCloseTo(52.349, 3);
    expect(scenario.location?.source).toBe("search");
  });

  it("summarises with the location-derived model rather than the preset fallback", () => {
    const location = locationFromSearch(irkutsk);
    const scenario = createScenario({
      name: "Irkutsk test",
      cityId: location.cityId,
      location,
      params: { ...defaultParamsForCity(CITY_PROFILES.hyderabad), rainfallIntensityMmH: 50, rainfallDurationMin: 120 },
      interventions: noInterventions,
    });
    const summary = summariseScenario(scenario);
    expect(summary.cityName).toBe("Irkutsk");
    expect(summary.affectedZones).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(summary.peakTotalVolumeM3)).toBe(true);
    expect(summary.peakTotalVolumeM3).toBeGreaterThan(0);
  });

  it("still summarises legacy scenarios that only carry a preset id", () => {
    const scenario = createScenario({
      name: "Legacy",
      cityId: "chennai",
      params: { ...defaultParamsForCity(CITY_PROFILES.chennai), rainfallIntensityMmH: 20, rainfallDurationMin: 60 },
      interventions: noInterventions,
    });
    const summary = summariseScenario(scenario);
    expect(summary.cityName).toBe("Chennai");
    expect(Number.isFinite(summary.maxDepthM)).toBe(true);
  });
});
