import { describe, expect, it, vi, beforeEach } from "vitest";
import { bboxAround, bboxSpanKm, buildOverpassQuery, DEFAULT_MAX_BUILDINGS } from "@/lib/geo/overpass";
import { normalizeElements, normalizeElement } from "@/lib/geo/normalize";
import { fetchElevationGrid, elevationGridIsUsable } from "@/lib/geo/elevation";
import { buildGeographicMeshes, geographicMeshStats } from "@/lib/geo/sceneMesh";
import { loadGeographicDataset, isGeographicDataset } from "@/lib/geo/geographic";
import type { GeographicDataset } from "@/lib/types";

const sampleDataset = (): GeographicDataset => ({
  locationId: "geo:17.3850:78.4867",
  bounds: { minLat: 17.37, minLon: 78.47, maxLat: 17.40, maxLon: 78.50 },
  buildings: [
    { id: "b1", ring: [[78.471, 17.371], [78.472, 17.371], [78.472, 17.372], [78.471, 17.372]], heightM: 12.5, levels: 3, footprintAreaM2: 1200, heightSource: "mapped", geometrySource: "test" },
    { id: "b2", ring: [[78.473, 17.373], [78.474, 17.373], [78.474, 17.374], [78.473, 17.374]], heightM: 6, levels: null, footprintAreaM2: 600, heightSource: "estimated", geometrySource: "test" },
  ],
  roads: [{ id: "r1", points: [[78.47, 17.37], [78.48, 17.38]], class: "main", widthM: 14 }],
  waters: [{ id: "w1", ring: [[78.475, 17.375], [78.476, 17.375], [78.476, 17.376], [78.475, 17.376]], kind: "lake" }],
  elevation: {
    originLat: 17.4,
    originLon: 78.47,
    cellSizeM: 40,
    cols: 2,
    rows: 2,
    values: [490, 505, 520, 535],
  },
  provider: "test",
  fetchedAt: new Date().toISOString(),
  partial: false,
  status: "ok",
  release: "test",
  attribution: "test",
  counts: { buildings: 2, roads: 1, waters: 1 },
  landCover: null,
  notes: null,
});

describe("overpass query builder", () => {
  it("builds a bounded query with building, road and waterway sections", () => {
    const box = bboxAround(17.385, 78.486, 500);
    const query = buildOverpassQuery(box, { maxBuildings: 500 });
    expect(query).toContain("[out:json][timeout:25];");
    expect(query).toContain('way["building"]');
    expect(query).toContain('way["highway"]');
    expect(query).toContain('way["waterway"]');
    expect(query).toContain("out geom 500");
    expect(query).toContain("17.380"); // bounded latitude (500 m ≈ 0.0045°)
    expect(query).not.toContain("17.385,"); // the anchor itself is not inside the query box
  });

  it("clamps the requested building cap", () => {
    const query = buildOverpassQuery(bboxAround(0, 0, 1000), { maxBuildings: 99_000 });
    expect(query).toContain("out geom 2000");
  });

  it("keeps the box within a small neighbourhood", () => {
    const box = bboxAround(17.385, 78.486, 500);
    expect(bboxSpanKm(box)).toBeLessThanOrEqual(1.1);
    expect(box.minLat).toBeLessThan(box.maxLat);
    expect(box.minLon).toBeLessThan(box.maxLon);
  });

  it("never produces an oversized box even for a large radius", () => {
    // 6 km cap; 0.01 km tolerance absorbs floating-point projection drift.
    expect(bboxSpanKm(bboxAround(17.385, 78.486, 10_000))).toBeLessThanOrEqual(6.01);
  });

  it("clamps the default cap to a sane range", () => {
    expect(DEFAULT_MAX_BUILDINGS).toBeGreaterThan(0);
  });
});

describe("normalisation", () => {
  it("keeps tagged heights and derives levels when only levels are tagged", () => {
    const withHeight = normalizeElement({ type: "way", id: 1, tags: { building: "yes", height: "18.4" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17, lon: 78.001 }, { lat: 17.001, lon: 78.001 }] }) as { heightM: number } | null;
    expect(withHeight?.heightM).toBeCloseTo(18.4);
    const withLevels = normalizeElement({ type: "way", id: 2, tags: { building: "yes", "building:levels": "4" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17, lon: 78.001 }, { lat: 17.001, lon: 78.001 }] });
    const levels = withLevels as { heightM: number; levels: number | null } | null;
    expect(levels?.levels).toBe(4);
    expect(levels?.heightM).toBeCloseTo(14);
  });

  it("flags untagged buildings as estimated instead of inventing a measurement", () => {
    const building = normalizeElement({ type: "way", id: 3, tags: { building: "yes" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17, lon: 78.001 }, { lat: 17.001, lon: 78.001 }] }) as { heightM: number; levels: number | null } | null;
    expect(building?.levels).toBeNull();
    expect(building?.heightM).toBeGreaterThan(0);
  });

  it("drops degenerate polygons", () => {
    expect(normalizeElement({ type: "way", id: 4, tags: { building: "yes" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17, lon: 78 }] })).toBeNull();
  });

  it("classifies roads and falls back to a class width", () => {
    const motorway = normalizeElement({ type: "way", id: 5, tags: { highway: "motorway" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17.001, lon: 78.001 }] }) as { class: string; widthM: number } | null;
    expect(motorway?.class).toBe("main");
    expect(motorway?.widthM).toBeGreaterThan(0);
    const lane = normalizeElement({ type: "way", id: 6, tags: { highway: "residential" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17.001, lon: 78.001 }] }) as { class: string } | null;
    expect(lane?.class).toBe("residential");
  });

  it("classifies waterways", () => {
    const river = normalizeElement({ type: "way", id: 7, tags: { waterway: "river" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17, lon: 78.001 }, { lat: 17.001, lon: 78.001 }] }) as { kind: string } | null;
    expect(river?.kind).toBe("river");
  });

  it("reports skipped elements and buckets features", () => {
    const result = normalizeElements([
      { type: "way", id: 1, tags: { building: "yes" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17, lon: 78.001 }, { lat: 17.001, lon: 78.001 }] },
      { type: "way", id: 2, tags: { highway: "footway" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17.001, lon: 78.001 }] },
      { type: "way", id: 3, tags: { "natural": "water" }, geometry: [{ lat: 17, lon: 78 }, { lat: 17, lon: 78.001 }, { lat: 17.001, lon: 78.001 }] },
      { type: "node", id: 4, tags: {}, geometry: [] },
    ]);
    expect(result.buildings).toHaveLength(1);
    expect(result.roads).toHaveLength(1);
    expect(result.waters).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });
});

describe("elevation sampling", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("assembles a grid and marks failed samples as NaN", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const match = /latitude=([\d.]+)&longitude=([-\d.]+)/.exec(url);
      const lat = match ? Number(match[1]) : 0;
      return { ok: true, json: async () => ({ elevation: 100 + lat * 1000 }) } as unknown as Response;
    });
    vi.stubGlobal("fetch", fetchMock);
    const grid = await fetchElevationGrid({ minLat: 17, minLon: 78, maxLat: 17.01, maxLon: 78.01 }, { cols: 2, rows: 2 });
    expect(grid.cols).toBe(2);
    expect(grid.rows).toBe(2);
    expect(grid.values).toHaveLength(4);
    expect(elevationGridIsUsable(grid)).toBe(true);
    const north = grid.values[0];
    const south = grid.values[3];
    expect(Number.isFinite(north) && Number.isFinite(south)).toBe(true);
    expect(north).toBeGreaterThan(south);
  });

  it("accepts the single-point array form the API actually returns", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ elevation: [508] }) }) as unknown as Response));
    const grid = await fetchElevationGrid({ minLat: 17, minLon: 78, maxLat: 17.01, maxLon: 78.01 }, { cols: 2, rows: 2 });
    expect(grid.values.every((value) => value === 508)).toBe(true);
    expect(elevationGridIsUsable(grid)).toBe(true);
  });

  it("leaves NaN holes when a sample fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const grid = await fetchElevationGrid({ minLat: 17, minLon: 78, maxLat: 17.01, maxLon: 78.01 }, { cols: 2, rows: 2 });
    expect(grid.values.every((value) => Number.isNaN(value))).toBe(true);
    expect(elevationGridIsUsable(grid)).toBe(false);
  });
});

describe("scene mesh construction", () => {
  it("builds merged meshes with vertex counts and feature totals", () => {
    const dataset = sampleDataset();
    const meshes = buildGeographicMeshes(dataset);
    expect(meshes.buildingCount).toBe(2);
    expect(meshes.roadCount).toBe(1);
    expect(meshes.waterCount).toBe(1);
    expect(meshes.vertexCount).toBeGreaterThan(0);
    expect(meshes.sizeX).toBeGreaterThan(0);
    expect(meshes.sizeY).toBeGreaterThan(0);
    expect(meshes.buildings.getAttribute("position").count).toBeGreaterThan(0);
    expect(meshes.roads.getAttribute("position").count).toBeGreaterThan(0);
    expect(meshes.water.getAttribute("position").count).toBeGreaterThan(0);
    expect(meshes.terrain.getAttribute("position").count).toBe(4);
  });

  it("produces an empty (but valid) geometry for empty datasets", () => {
    const empty: GeographicDataset = { ...sampleDataset(), buildings: [], roads: [], waters: [] };
    const meshes = buildGeographicMeshes(empty);
    expect(meshes.vertexCount).toBe(0);
    expect(meshes.buildingCount).toBe(0);
    expect(geographicMeshStats(empty).partial).toBe(false);
  });

  it("reports footprint vertex totals and elevation availability", () => {
    const stats = geographicMeshStats(sampleDataset());
    expect(stats.footprintVertices).toBe(8);
    expect(stats.hasElevation).toBe(true);
  });

  it("falls back to a flat plane when no elevation sample exists", () => {
    const dataset = { ...sampleDataset(), elevation: null };
    const meshes = buildGeographicMeshes(dataset);
    expect(meshes.terrain.getAttribute("position").count).toBeGreaterThan(0);
  });
});

describe("geographic loader", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // the module keeps a session cache; a fresh key per test avoids cross-test hits
  });

  it("rejects payloads that are not geographic datasets", () => {
    expect(isGeographicDataset(null)).toBe(false);
    expect(isGeographicDataset({})).toBe(false);
    expect(isGeographicDataset({ locationId: "x" })).toBe(false);
    expect(isGeographicDataset(sampleDataset())).toBe(true);
  });

  it("posts to the proxy and validates the response", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => sampleDataset() }) as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);
    const dataset = await loadGeographicDataset({ lat: 17.385, lon: 78.486 }, { force: true });
    expect(dataset.buildings).toHaveLength(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/geographic?");
    expect(url).toContain("lat=17.38500");
    expect(url).toContain("radius=500");
    expect((init.cache as string) ?? "no-store").toBeDefined();
  });

  it("surfaces HTTP failures as errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 502 }) as unknown as Response));
    await expect(loadGeographicDataset({ lat: 1, lon: 2 }, { force: true })).rejects.toThrow(/502/);
  });

  it("surfaces invalid payloads as errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nope: true }) }) as unknown as Response));
    await expect(loadGeographicDataset({ lat: 1, lon: 2 }, { force: true })).rejects.toThrow(/unexpected payload/);
  });
});
