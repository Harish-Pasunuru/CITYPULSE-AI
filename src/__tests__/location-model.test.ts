import { describe, expect, it } from "vitest";
import { countryAlias, normalizeQuery } from "@/lib/geocoding";
import { locationFromSearch } from "@/lib/location";
import { getCityModelForLocation, nearestPresetProfile } from "@/lib/simulation/zones";
import type { GeocodingResult } from "@/lib/types";

const result = (overrides: Partial<GeocodingResult>): GeocodingResult => ({
  id: "1",
  name: "Test",
  latitude: 17.385,
  longitude: 78.4867,
  country: "India",
  countryCode: "IN",
  admin1: "Telangana",
  timezone: "Asia/Kolkata",
  elevationM: 508,
  population: 1000,
  ...overrides,
});

const irkutsk = result({
  id: "irkutsk",
  name: "Irkutsk",
  latitude: 52.349,
  longitude: 104.279,
  country: "Russia",
  countryCode: "RU",
  admin1: "Irkutsk Oblast",
  timezone: "Asia/Irkutsk",
  elevationM: 447,
});

describe("location-derived simulation models", () => {
  it("relabels zones for a non-preset location instead of keeping Hyderabad's", () => {
    const location = locationFromSearch(irkutsk);
    expect(location.cityId).toBeNull();
    const model = getCityModelForLocation(location);
    expect(model.name).toBe("Irkutsk");
    expect(model.syntheticLocation).toBe(true);
    expect(model.code).not.toBe("HYD");
    expect(model.zones).toHaveLength(25);
    expect(model.zones.every((zone) => zone.id.startsWith(`${model.code}-`))).toBe(true);
    expect(model.zones.some((zone) => zone.id.startsWith("HYD-"))).toBe(false);
    expect(new Set(model.zones.map((zone) => zone.id)).size).toBe(25);
    expect(model.localities).not.toContain("Banjara Hills");
  });

  it("is deterministic for the same location", () => {
    const a = getCityModelForLocation(locationFromSearch(irkutsk));
    const b = getCityModelForLocation(locationFromSearch(irkutsk));
    expect(a.zones.map((zone) => zone.id)).toEqual(b.zones.map((zone) => zone.id));
    expect(a.zones.map((zone) => zone.elevationM)).toEqual(b.zones.map((zone) => zone.elevationM));
  });

  it("keeps bundled presets unchanged", () => {
    const location = locationFromSearch(result({ id: "hyd", name: "Hyderabad" }));
    expect(location.cityId).toBe("hyderabad");
    const model = getCityModelForLocation(location);
    expect(model.name).toBe("Hyderabad");
    expect(model.syntheticLocation).toBeFalsy();
    expect(model.zones[0].id.startsWith("HYD-")).toBe(true);
  });

  it("uses the nearest bundled profile as the assumed baseline", () => {
    const near = nearestPresetProfile(17.4, 78.5);
    expect(near.id).toBe("hyderabad");
    const far = nearestPresetProfile(52.349, 104.279);
    expect(far.id).not.toBe("hyderabad");
  });
});

describe("search normalisation", () => {
  it("recognises country abbreviations", () => {
    expect(normalizeQuery("UK")).toBe("United Kingdom");
    expect(normalizeQuery("usa")).toBe("United States");
    expect(countryAlias("UAE")).toBe("United Arab Emirates");
    expect(countryAlias("uk")).toBe("United Kingdom");
    expect(countryAlias("Hyderabad")).toBeNull();
  });

  it("handles unspaced spellings and Unicode", () => {
    expect(normalizeQuery("Newyork")).toBe("New York");
    expect(normalizeQuery("  Mahabub\u0000  nagar ")).toBe("Mahabub nagar");
    expect(normalizeQuery("Zürich")).toBe("Zürich");
  });
});

describe("spelling aliases for under-indexed places", () => {
  it("resolves the Mahabubnagar spelling that Open-Meteo indexes", () => {
    expect(normalizeQuery("Mahabubnagar")).toBe("Mahbubnagar");
  });
});
