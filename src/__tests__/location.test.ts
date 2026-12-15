import { describe, expect, it } from "vitest";
import {
  haversineKm,
  locationFromProfile,
  locationFromReading,
  locationFromSearch,
  locationLabel,
  nearestPresetId,
  sameCoordinates,
} from "@/lib/location";
import { CITY_PROFILES } from "@/lib/cities";
import { normalizeQuery, dedupeResults, isSearchableQuery } from "@/lib/geocoding";
import { parseTourProgress, clampStep, markTourCompleted, markTourSkipped, shouldAutoStart } from "@/lib/tour/tourEngine";

describe("worldwide search helpers", () => {
  it("normalises whitespace, unicode and control characters", () => {
    expect(normalizeQuery("  Mahabub\u0000  nagar ")).toBe("Mahabub nagar");
    expect(normalizeQuery("  Mahabub\n nagar  ")).toBe("Mahabub nagar");
    expect(normalizeQuery("São Paulo")).toBe("São Paulo");
    expect(isSearchableQuery("ab")).toBe(true);
    expect(isSearchableQuery("a")).toBe(false);
  });

  it("deduplicates repeated ids", () => {
    const result = { id: "1", name: "X", latitude: 1, longitude: 2, country: "Y", countryCode: "YY", admin1: null, timezone: null, elevationM: null, population: null };
    expect(dedupeResults([result, { ...result }])).toHaveLength(1);
  });
});

describe("active location helpers", () => {
  it("builds a preset location with the preset id as key", () => {
    const location = locationFromProfile(CITY_PROFILES.hyderabad);
    expect(location.id).toBe("hyderabad");
    expect(location.cityId).toBe("hyderabad");
    expect(location.source).toBe("preset");
    expect(locationLabel(location)).toContain("Hyderabad");
  });

  it("matches nearby coordinates to the Hyderabad preset and rejects distant ones", () => {
    expect(nearestPresetId(17.39, 78.49)).toBe("hyderabad");
    expect(nearestPresetId(-33.87, 151.21)).toBeNull();
  });

  it("falls back to UTC when no preset or provider timezone exists", () => {
    const location = locationFromSearch({
      id: "99",
      name: "Testville",
      latitude: 10,
      longitude: 20,
      country: "Nowhere",
      countryCode: "ZZ",
      admin1: null,
      timezone: null,
      elevationM: null,
      population: null,
    });
    expect(location.timezone).toBe("UTC");
    expect(location.cityId).toBeNull();
    expect(location.id).toMatch(/^geo:/);
  });

  it("keeps GPS accuracy and uses the preset name when inside one", () => {
    const location = locationFromReading({ lat: 17.385, lon: 78.4867, accuracyM: 12 });
    expect(location.source).toBe("gps");
    expect(location.accuracyM).toBe(12);
    expect(location.cityId).toBe("hyderabad");
    expect(locationLabel(location)).toContain("Hyderabad");
  });

  it("compares coordinates with a tolerance", () => {
    expect(sameCoordinates({ lat: 1, lon: 2 }, { lat: 1.005, lon: 2.005 })).toBe(true);
    expect(sameCoordinates({ lat: 1, lon: 2 }, { lat: 1.02, lon: 2 })).toBe(false);
  });

  it("computes great-circle distance", () => {
    expect(haversineKm({ lat: 17.385, lon: 78.4867 }, { lat: 17.385, lon: 78.4867 })).toBe(0);
    expect(haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111.2, 1);
  });
});

describe("tour progress", () => {
  it("validates stored progress and ignores unknown views", () => {
    const progress = parseTourProgress({ completed: ["command", "nope"], skipped: ["simulator"] });
    expect(progress.completed).toEqual(["command"]);
    expect(progress.skipped).toEqual(["simulator"]);
    expect(parseTourProgress(null).completed).toEqual([]);
  });

  it("auto-starts only once and never after a skip", () => {
    const empty = parseTourProgress(null);
    expect(shouldAutoStart("command", empty)).toBe(true);
    const done = markTourCompleted(empty, "command");
    expect(shouldAutoStart("command", done)).toBe(false);
    const skipped = markTourSkipped(empty, "command");
    expect(shouldAutoStart("command", skipped)).toBe(false);
  });

  it("clamps step indexes", () => {
    expect(clampStep(-3, 5)).toBe(0);
    expect(clampStep(99, 5)).toBe(4);
    expect(clampStep(2, 5)).toBe(2);
  });
});
