import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROXIMITY_KM,
  countNearbyHazards,
  createDemoHazards,
  filterNearbyHazards,
  hazardCategoryLabel,
  hazardNotificationKey,
  hazardVerificationLabel,
  isHazardExpired,
  proximitySummary,
} from "@/lib/roadguard";
import type { HazardRecord } from "@/lib/types";

const NOW = Date.parse("2026-12-11T12:00:00.000Z");

function hazard(overrides: Partial<HazardRecord> = {}): HazardRecord {
  return {
    id: "h-1",
    category: "uncovered-drain",
    lat: 17.385,
    lon: 78.4867,
    severity: "high",
    description: "Drain cover missing.",
    source: "Test fixture",
    verification: "community",
    locality: "Test road",
    reportedAt: new Date(NOW - 3_600_000).toISOString(),
    updatedAt: new Date(NOW - 3_600_000).toISOString(),
    expiresAt: null,
    ...overrides,
  };
}

describe("geographic distance", () => {
  it("returns zero for identical points and ~111 km per degree of latitude", () => {
    expect(filterNearbyHazards([hazard()], { lat: 17.385, lon: 78.4867 }, { radiusKm: 1 })[0].distanceKm).toBe(0);
    const oneDegree = filterNearbyHazards([hazard({ lat: 18.385 })], { lat: 17.385, lon: 78.4867 }, { radiusKm: 200 });
    expect(oneDegree[0].distanceKm).toBeGreaterThan(110);
    expect(oneDegree[0].distanceKm).toBeLessThan(112);
  });

  it("sorts nearest first", () => {
    const alerts = filterNearbyHazards(
      [hazard({ id: "far", lat: 17.395 }), hazard({ id: "near", lat: 17.3852 })],
      { lat: 17.385, lon: 78.4867 },
      { radiusKm: 5 },
    );
    expect(alerts.map((a) => a.hazard.id)).toEqual(["near", "far"]);
  });
});

describe("hazard filtering", () => {
  it("excludes records outside the radius", () => {
    expect(filterNearbyHazards([hazard({ lat: 17.6 })], { lat: 17.385, lon: 78.4867 }, { radiusKm: 1 })).toEqual([]);
  });

  it("excludes expired records", () => {
    const expired = hazard({ expiresAt: new Date(NOW - 60_000).toISOString() });
    expect(filterNearbyHazards([expired], { lat: 17.385, lon: 78.4867 }, { radiusKm: 1, nowMs: NOW })).toEqual([]);
    expect(isHazardExpired(expired, NOW)).toBe(true);
    expect(isHazardExpired(hazard({ expiresAt: null }), NOW)).toBe(false);
  });

  it("honours exclusion ids and counts only distinct records", () => {
    const list = [hazard({ id: "a" }), hazard({ id: "b", lat: 17.39 })];
    expect(filterNearbyHazards(list, { lat: 17.385, lon: 78.4867 }, { radiusKm: 5, excludeIds: ["a"] }).map((a) => a.hazard.id)).toEqual(["b"]);
    expect(countNearbyHazards(list, { lat: 17.385, lon: 78.4867 }, 5)).toBe(2);
  });

  it("never invents records", () => {
    expect(filterNearbyHazards([], { lat: 17.385, lon: 78.4867 })).toEqual([]);
  });
});

describe("notification de-duplication", () => {
  it("is stable for the same record and changes only when the record changes", () => {
    const record = hazard();
    expect(hazardNotificationKey(record)).toBe(hazardNotificationKey({ ...record }));
    expect(hazardNotificationKey(record)).not.toBe(hazardNotificationKey({ ...record, updatedAt: "2026-12-11T13:00:00.000Z" }));
  });
});

describe("labels and summaries", () => {
  it("never claims safety", () => {
    expect(proximitySummary([])).toMatch(/does not confirm that the road is safe/i);
    expect(proximitySummary([{ hazard: hazard(), distanceKm: 0.42 }])).toMatch(/within 1\.5 km/);
  });

  it("distinguishes verification classes", () => {
    expect(hazardVerificationLabel("verified")).toMatch(/verified/i);
    expect(hazardVerificationLabel("community")).toMatch(/unverified/i);
    expect(hazardVerificationLabel("demonstration")).toMatch(/demonstration/i);
    expect(hazardCategoryLabel("missing-manhole")).toMatch(/manhole/i);
  });
});

describe("demonstration fixtures", () => {
  it("are synthetic, labelled and placed around the location", () => {
    const hazards = createDemoHazards({ lat: 17.385, lon: 78.4867 }, new Date(NOW));
    expect(hazards.length).toBeGreaterThan(0);
    for (const record of hazards) {
      expect(record.verification).toBe("demonstration");
      expect(record.source).toMatch(/demonstration/i);
      expect(record.expiresAt).not.toBeNull();
    }
    const distances = hazards.map((record) => filterNearbyHazards([record], { lat: 17.385, lon: 78.4867 }, { radiusKm: DEFAULT_PROXIMITY_KM }));
    expect(distances.some((list) => list.length > 0)).toBe(true);
  });
});
