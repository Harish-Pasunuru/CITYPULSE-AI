// Deterministic procedural generation of the 5×5 representative zone model for each city.
// Same city id always yields identical zones (seeded PRNG, no Math.random).
// Zone parameters are SYNTHETIC; only the city centre and DEM elevation are reference data.

import { CITY_PROFILES } from "@/lib/cities";
import { haversineKm } from "@/lib/location";
import type { ActiveLocation, CityId, CityModel, CityModelProfile, CityProfile, LocationCityProfile, RoadClass, ZoneBase } from "@/lib/types";

export const GRID_SIZE = 5;
export const ZONE_AREA_M2 = 1_000_000; // 1 km × 1 km representative cell
export const ZONE_WORLD_UNITS = 60; // 3D scene size of one zone (1 unit = 20 m)
const LAT_STEP_DEG = 0.009; // ≈ 1 km

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Small, fast, deterministic PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

export function buildCityModel(profile: CityModelProfile): CityModel {
  const seed = hashSeed(profile.id);
  const lonStep = LAT_STEP_DEG / Math.cos((profile.lat * Math.PI) / 180);
  const zones: ZoneBase[] = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const index = r * GRID_SIZE + c;
      const rng = mulberry32((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
      const n = Array.from({ length: 9 }, () => rng());

      // Low-lying basin centred south-centre of the grid; plus noise.
      const basin = Math.exp(-((r - 3) ** 2 + (c - 2) ** 2) / 3);
      const elevationM = profile.demElevationM + profile.reliefM * (0.6 * (0.5 - basin) + 0.4 * (n[0] - 0.5));

      const roadClass: RoadClass = r === 2 || c === 2 ? "main" : (r + c) % 2 === 0 ? "secondary" : "residential";
      const localities = profile.localities;
      const nameBase = localities[index % localities.length];
      const locality = index < localities.length ? nameBase : `${nameBase} ${Math.floor(index / localities.length) + 1}`;

      zones.push({
        id: `${profile.code}-R${r + 1}C${c + 1}`,
        row: r,
        col: c,
        index,
        locality,
        lat: round3(profile.lat + (2 - r) * LAT_STEP_DEG),
        lon: round3(profile.lon + (c - 2) * lonStep),
        x: (c - 2) * ZONE_WORLD_UNITS,
        z: (r - 2) * ZONE_WORLD_UNITS,
        elevationM: round3(elevationM),
        areaM2: ZONE_AREA_M2,
        buildingDensity: round3(clamp(profile.means.density + (n[1] - 0.5) * 0.5, 0.2, 0.98)),
        greenCoverage: round3(clamp(profile.means.green + (n[2] - 0.5) * 0.2, 0.02, 0.6)),
        surfacePermeability: round3(clamp(profile.means.permeability + (n[3] - 0.5) * 0.3, 0.02, 0.9)),
        drainageCapacityMmH: round3(clamp(profile.means.drainageMmH + (n[4] - 0.5) * 4, 2, 20)),
        drainageBlockage: round3(clamp(profile.means.blockage + (n[5] - 0.5) * 0.3, 0, 0.9)),
        storageCapacityMm: round3(clamp(profile.means.storageMm + (n[6] - 0.5) * 6, 1, 30)),
        roadClass,
        roadOffsetM: round3((n[7] - 0.5) * 0.2),
      });
    }
  }

  return { ...profile, zones };
}

const modelCache = new Map<string, CityModel>();

/** Returns the (memoised) zone model for a bundled city. */
export function getCityModel(id: CityId): CityModel {
  let model = modelCache.get(id);
  if (!model) {
    model = buildCityModel(CITY_PROFILES[id]);
    modelCache.set(id, model);
  }
  return model;
}

/** Generic locality labels used when a location has no bundled profile. */
const GENERIC_LOCALITIES = [
  "Central", "Riverside", "North Quarter", "Eastfield", "Southbank", "West End",
  "Market", "Old Town", "Garden", "Industrial", "Hillcrest", "Lakeside",
];

/** Nearest bundled profile, used as the assumed-parameter baseline. */
export function nearestPresetProfile(lat: number, lon: number): CityProfile {
  let best = CITY_PROFILES.hyderabad;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const id of Object.keys(CITY_PROFILES) as CityId[]) {
    const profile = CITY_PROFILES[id];
    const distance = haversineKm({ lat, lon }, { lat: profile.lat, lon: profile.lon });
    if (distance < bestDistance) {
      bestDistance = distance;
      best = profile;
    }
  }
  return best;
}

/**
 * Builds the zone model for an arbitrary location. Presets keep their own measured
 * parameters; every other location reuses the nearest bundled profile's *assumed*
 * parameters and is explicitly labelled as representative, never as measured.
 */
export function profileForLocation(location: ActiveLocation): CityModelProfile {
  if (location.cityId) return CITY_PROFILES[location.cityId];
  const base = nearestPresetProfile(location.lat, location.lon);
  const slug =
    location.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 5) || "loc";
  return {
    id: `loc:${location.id}`,
    code: slug.toUpperCase(),
    name: location.name,
    state: location.state || "Worldwide location",
    country: location.country || "Unknown",
    lat: location.lat,
    lon: location.lon,
    timezone: location.timezone || "UTC",
    demElevationM: location.elevationM ?? base.demElevationM,
    reliefM: base.reliefM,
    means: base.means,
    localities: GENERIC_LOCALITIES,
    notes: `Representative model for ${location.name}. Hydraulic parameters are assumed from the nearest bundled profile (${base.name}); they are not measured for this location.`,
    syntheticLocation: true,
  } as LocationCityProfile;
}

/** Returns the (memoised) zone model for an arbitrary active location. */
export function getCityModelForLocation(location: ActiveLocation): CityModel {
  const key = location.cityId ?? `loc:${location.id}`;
  let model = modelCache.get(key);
  if (!model) {
    model = buildCityModel(profileForLocation(location));
    modelCache.set(key, model);
  }
  return model;
}
