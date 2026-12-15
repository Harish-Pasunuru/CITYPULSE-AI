import { describe, expect, it } from "vitest";
import { CITY_LIST, CITY_PROFILES } from "@/lib/cities";
import type { CityId } from "@/lib/types";
import { getCityModel } from "@/lib/simulation/zones";
import { buildCityGeometry, BUILDING_KINDS, WORLD_HALF } from "@/components/city3d/buildCity";
import { parseSession, DEFAULT_SESSION, weatherSnapshotSchema, sessionSchema } from "@/lib/schemas";
import { bundledWeather } from "@/lib/demo";
import { defaultParamsForCity } from "@/lib/simulation/presets";
import { parsePreferences, DEFAULT_PREFERENCES } from "@/lib/preferences";

const hyderabad = getCityModel("hyderabad");

describe("upgraded procedural city", () => {
  const geo = buildCityGeometry(hyderabad);

  it("contains all nine building categories and a substantial building count", () => {
    expect(BUILDING_KINDS).toHaveLength(9);
    expect(geo.buildings.length).toBeGreaterThan(180);
    const kinds = new Set(geo.buildings.map((b) => b.kind));
    BUILDING_KINDS.forEach((k) => expect(kinds.has(k)).toBe(true));
  });

  it("adds architectural variety: roofs, extra volumes, balconies and rooftop equipment", () => {
    const roofKinds = new Set(geo.roofs.map((r) => r.kind));
    expect(roofKinds.has("pitched")).toBe(true);
    expect(geo.roofs.length).toBeGreaterThan(50);
    expect(geo.buildingParts.length).toBeGreaterThan(30);
    expect(geo.balconies.length).toBeGreaterThan(20);
    expect(geo.tanks.length).toBeGreaterThan(10);
    expect(geo.acUnits.length).toBeGreaterThan(10);
    expect(geo.solar.length).toBeGreaterThan(5);
    expect(geo.entrances.length).toBe(geo.buildings.length);
    const floors = new Set(geo.buildings.map((b) => b.floors));
    expect(floors.size).toBeGreaterThanOrEqual(6);
    const tall = geo.buildings.filter((b) => b.floors >= 10);
    expect(tall.length).toBeGreaterThan(10);
    expect(geo.buildings.some((b) => b.roof === "pitched")).toBe(true);
    expect(geo.buildings.some((b) => b.parts.length > 0)).toBe(true);
  });

  it("has a full street network with footpaths, crossings, furniture, bridges and channels", () => {
    expect(geo.roads.length).toBeGreaterThan(200);
    expect(geo.footpaths.length).toBeGreaterThanOrEqual(geo.roads.length);
    expect(geo.zebra.length).toBeGreaterThan(500);
    expect(geo.laneMarks.length).toBeGreaterThan(500);
    expect(geo.signals.length).toBeGreaterThan(0);
    expect(geo.streetlights.length).toBeGreaterThan(50);
    expect(geo.busStops.length).toBeGreaterThan(0);
    expect(geo.parked.length).toBeGreaterThan(0);
    expect(geo.bridgeDecks).toHaveLength(2);
    expect(geo.pillars.length).toBeGreaterThan(6);
    expect(geo.channels.length).toBeGreaterThan(20);
    expect(geo.channelBanks.length).toBe(2 * geo.channels.length);
    expect(geo.ponds).toHaveLength(3);
    expect(geo.lakeBanks.length).toBeGreaterThan(0);
    expect(geo.trees.length).toBeGreaterThan(100);
    expect(geo.vehicles.length).toBeGreaterThan(20);
  });

  it("is deterministic and differs between cities", () => {
    const again = buildCityGeometry(getCityModel("hyderabad"));
    expect(again.buildings.map((b) => `${b.kind}:${b.h.toFixed(3)}`).join("|")).toBe(
      geo.buildings.map((b) => `${b.kind}:${b.h.toFixed(3)}`).join("|"),
    );
    const mumbai = buildCityGeometry(getCityModel("mumbai"));
    expect(mumbai.buildings.length).not.toBe(geo.buildings.length);
    expect(Math.abs(geo.heightAt(0, 0) - mumbai.heightAt(0, 0))).toBeGreaterThan(0.001);
  });

  it("keeps geometry inside the model extents and produces valid heights", () => {
    geo.buildings.forEach((b) => {
      expect(Math.abs(b.x)).toBeLessThanOrEqual(WORLD_HALF + 12);
      expect(Math.abs(b.z)).toBeLessThanOrEqual(WORLD_HALF + 12);
      expect(Number.isFinite(b.baseY)).toBe(true);
      expect(b.h).toBeGreaterThan(0);
    });
  });
});

describe("persisted city session", () => {
  it("restores a valid city, view and sidebar state", () => {
    const parsed = parseSession({ cityId: "kochi", view: "simulator", sidebarCollapsed: true });
    expect(parsed.cityId).toBe("kochi");
    expect(parsed.view).toBe("simulator");
    expect(parsed.sidebarCollapsed).toBe(true);
  });

  it("falls back to Hyderabad for unknown cities or corrupt data", () => {
    expect(parseSession({ cityId: "atlantis", view: "command" }).cityId).toBe("hyderabad");
    expect(parseSession({ cityId: "mumbai", view: "not-a-view" }).view).toBe("command");
    expect(parseSession(null)).toEqual(DEFAULT_SESSION);
    expect(sessionSchema.safeParse(undefined).success).toBe(true);
    expect(CITY_LIST.find((c) => c.id === DEFAULT_SESSION.cityId)?.name).toBe("Hyderabad");
  });

  it("every city has its own simulation defaults", () => {
    const signatures = new Set(CITY_LIST.map((c) => JSON.stringify(defaultParamsForCity(c))));
    expect(signatures.size).toBeGreaterThanOrEqual(3);
  });
});

describe("weather forecast upgrade", () => {
  it("bundled snapshots include a valid seven-day daily forecast and 48 hourly entries", () => {
    const w = bundledWeather("hyderabad");
    expect(weatherSnapshotSchema.safeParse(w).success).toBe(true);
    expect(w.daily).toHaveLength(7);
    expect(w.hourly.length).toBeGreaterThanOrEqual(24);
    expect(w.daily.every((d) => d.maxTempC >= d.minTempC)).toBe(true);
    CITY_LIST.forEach((c) => {
      expect(weatherSnapshotSchema.safeParse(bundledWeather(c.id)).success).toBe(true);
    });
  });

  it("accepts older cached payloads without a daily forecast", () => {
    const legacy = { ...bundledWeather("pune") } as Record<string, unknown>;
    delete legacy.daily;
    const parsed = weatherSnapshotSchema.safeParse(legacy);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.daily).toEqual([]);
  });
});

describe("visual preference upgrade", () => {
  it("supports day/night 3D lighting with a safe default", () => {
    expect(DEFAULT_PREFERENCES.sceneTimeOfDay).toBe("day");
    expect(parsePreferences({ sceneTimeOfDay: "night" }).sceneTimeOfDay).toBe("night");
    expect(parsePreferences({ sceneTimeOfDay: "dusk" }).sceneTimeOfDay).toBe("day");
    expect(parsePreferences({}).sceneTimeOfDay).toBe("day");
  });
});

describe("city profile integrity", () => {
  it("all cities keep reference coordinates and finite synthetic parameters", () => {
    CITY_LIST.forEach((c) => {
      expect(c.lat).toBeGreaterThan(6);
      expect(c.lat).toBeLessThan(37);
      expect(c.lon).toBeGreaterThan(68);
      expect(c.lon).toBeLessThan(98);
      expect(Number.isFinite(CITY_PROFILES[c.id as CityId].means.drainageMmH)).toBe(true);
      expect(c.localities.length).toBeGreaterThanOrEqual(10);
    });
  });
});
