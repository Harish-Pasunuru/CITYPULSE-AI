import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/geographic/route";
import { collectGeographicDataset } from "@/lib/geo/providers/chain";

vi.mock("@/lib/geo/providers/chain", () => ({
  collectGeographicDataset: vi.fn(),
  getGeographicProvider: vi.fn(() => ({ id: "overture", label: "Overture Maps", attribution: "ODbL-1.0" })),
  resolveProviderId: vi.fn(() => "overture"),
}));

const collectMock = vi.mocked(collectGeographicDataset);

beforeEach(() => {
  collectMock.mockReset();
});

describe("GET /api/geographic", () => {
  it("returns a normalised provider dataset", async () => {
    collectMock.mockResolvedValue({
      dataset: {
        locationId: "geo:17.3850:78.4860",
        bounds: { minLat: 17.3805, minLon: 78.4815, maxLat: 17.3895, maxLon: 78.4905 },
        buildings: [{ id: "building-1", ring: [[78.4813, 17.3806], [78.4816, 17.3806], [78.4816, 17.3809]], heightM: 16, levels: 5, footprintAreaM2: 250, heightSource: "mapped", geometrySource: "test" }],
        roads: [{ id: "road-1", points: [[78.4813, 17.3806], [78.4816, 17.3809]], class: "main", widthM: 14 }],
        waters: [{ id: "water-1", ring: [[78.482, 17.3811], [78.4824, 17.3811], [78.4824, 17.3814]], kind: "lake" }],
        elevation: { originLat: 17.3805, originLon: 78.4815, cellSizeM: 100, cols: 2, rows: 2, values: [512, 512, 512, 512] },
        provider: "Overture Maps · 2026-11-18.0",
        fetchedAt: "2026-12-11T00:00:00.000Z",
        partial: false,
        status: "ok",
        release: "2026-11-18.0",
        attribution: "ODbL-1.0",
        counts: { buildings: 1, roads: 1, waters: 1 },
        notes: null,
      },
    });
    const response = await GET(new Request("http://localhost/api/geographic?lat=17.385&lon=78.486&radius=500"));
    expect(response.status).toBe(200);
    const payload = (await response.json()) as Record<string, unknown>;
    const dataset = payload as unknown as import("@/lib/types").GeographicDataset;
    expect(dataset.buildings).toHaveLength(1);
    expect(dataset.buildings[0].heightM).toBeCloseTo(16);
    expect(dataset.roads).toHaveLength(1);
    expect(dataset.roads[0].class).toBe("main");
    expect(dataset.waters).toHaveLength(1);
    expect(dataset.waters[0].kind).toBe("lake");
    expect(dataset.partial).toBe(false);
    expect(dataset.notes).toBeNull();
    expect(dataset.provider).toContain("Overture");
    expect(dataset.fetchedAt).toBeTruthy();
    expect(dataset.elevation?.values.every((value) => value === 512)).toBe(true);
  });

  it("returns a partial dataset with an explanatory note when the provider fails", async () => {
    collectMock.mockResolvedValue({
      dataset: {
        locationId: "geo:17.3900:78.4950",
        bounds: { minLat: 17.3855, minLon: 78.4905, maxLat: 17.3945, maxLon: 78.4995 },
        buildings: [],
        roads: [],
        waters: [],
        elevation: null,
        provider: "Overture Maps (unavailable)",
        fetchedAt: "2026-12-11T00:00:00.000Z",
        partial: true,
        status: "unavailable",
        release: null,
        attribution: "ODbL-1.0",
        counts: { buildings: 0, roads: 0, waters: 0 },
        notes: "Geographic data could not be retrieved: provider unavailable.",
      },
      error: "provider unavailable",
    });
    const response = await GET(new Request("http://localhost/api/geographic?lat=17.390&lon=78.495&radius=500"));
    expect(response.status).toBe(200);
    const dataset = (await response.json()) as import("@/lib/types").GeographicDataset;
    expect(dataset.buildings).toHaveLength(0);
    expect(dataset.partial).toBe(true);
    expect(dataset.notes).toContain("provider unavailable");
  });

  it("rejects invalid coordinates", async () => {
    const response = await GET(new Request("http://localhost/api/geographic?lat=999&lon=0&radius=500"));
    expect(response.status).toBe(400);
  });

  it("returns real geometry when elevation is unavailable", async () => {
    collectMock.mockResolvedValue({
      dataset: {
        locationId: "geo:17.3750:78.4800",
        bounds: { minLat: 17.3705, minLon: 78.4755, maxLat: 17.3795, maxLon: 78.4845 },
        buildings: [{ id: "building-1", ring: [[78.4813, 17.3806], [78.4816, 17.3806], [78.4816, 17.3809]], heightM: 16, levels: 5, footprintAreaM2: 250, heightSource: "mapped", geometrySource: "test" }],
        roads: [],
        waters: [],
        elevation: null,
        provider: "Overture Maps",
        fetchedAt: "2026-12-11T00:00:00.000Z",
        partial: true,
        status: "partial",
        release: "2026-11-18.0",
        attribution: "ODbL-1.0",
        counts: { buildings: 1, roads: 0, waters: 0 },
        notes: "Elevation samples were unavailable for this area.",
      },
    });
    const response = await GET(new Request("http://localhost/api/geographic?lat=17.375&lon=78.480&radius=500"));
    const dataset = (await response.json()) as import("@/lib/types").GeographicDataset;
    expect(dataset.buildings).toHaveLength(1);
    expect(dataset.elevation).toBeNull();
    expect(dataset.notes).toContain("Elevation");
  });
});
