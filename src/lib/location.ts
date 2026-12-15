// Helpers for the single authoritative active location.
//
// A location can be one of three things: a bundled preset (the simulation engine has
// city-specific defaults for it), a worldwide search result, or a GPS reading. All
// three normalise to the same ActiveLocation shape so views never branch on origin.

import { CITY_PROFILES } from "@/lib/cities";
import type { ActiveLocation, CityId, CityProfile, GeocodingResult, LocationSource } from "@/lib/types";

const EARTH_RADIUS_KM = 6371.0088;
/** Locations closer than this to a preset are treated as that preset (e.g. "Hyderabad" neighbourhoods). */
export const PRESET_MATCH_RADIUS_KM = 60;

export function locationFromProfile(profile: CityProfile): ActiveLocation {
  const presetId = CITY_PROFILES[profile.id as CityId] ? (profile.id as CityId) : null;
  return {
    id: profile.id,
    cityId: presetId,
    name: profile.name,
    state: profile.state,
    country: "India",
    countryCode: "IN",
    lat: profile.lat,
    lon: profile.lon,
    timezone: profile.timezone,
    elevationM: profile.demElevationM,
    source: "preset",
    accuracyM: null,
    updatedAt: new Date().toISOString(),
  };
}

export const locationFromPreset = locationFromProfile;

export function locationFromSearch(result: GeocodingResult, source: "search" | "gps" = "search"): ActiveLocation {
  const preset = nearestPresetId(result.latitude, result.longitude);
  return {
    id: preset ?? `geo:${result.latitude.toFixed(4)}:${result.longitude.toFixed(4)}`,
    cityId: preset,
    name: result.name,
    state: result.admin1 ?? "",
    country: result.country,
    countryCode: result.countryCode,
    lat: result.latitude,
    lon: result.longitude,
    timezone: result.timezone ?? (preset ? CITY_PROFILES[preset].timezone : "UTC"),
    elevationM: result.elevationM,
    source,
    accuracyM: null,
    updatedAt: new Date().toISOString(),
  };
}

export function locationFromReading(reading: { lat: number; lon: number; accuracyM: number }, source: LocationSource = "gps"): ActiveLocation {
  const preset = nearestPresetId(reading.lat, reading.lon);
  return {
    id: preset ?? `gps:${reading.lat.toFixed(4)}:${reading.lon.toFixed(4)}`,
    cityId: preset,
    name: preset ? CITY_PROFILES[preset].name : "Unresolved location",
    state: preset ? CITY_PROFILES[preset].state : "",
    country: preset ? "India" : "Detected coordinates",
    countryCode: preset ? "IN" : "",
    lat: reading.lat,
    lon: reading.lon,
    timezone: preset ? CITY_PROFILES[preset].timezone : "UTC",
    elevationM: preset ? CITY_PROFILES[preset].demElevationM : null,
    source,
    accuracyM: reading.accuracyM,
    updatedAt: new Date().toISOString(),
  };
}

/** Haversine great-circle distance in kilometres. */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Nearest bundled preset within PRESET_MATCH_RADIUS_KM, or null. */
export function nearestPresetId(lat: number, lon: number, maxKm = PRESET_MATCH_RADIUS_KM): CityId | null {
  let best: CityId | null = null;
  let bestDistance = maxKm;
  for (const id of Object.keys(CITY_PROFILES) as CityId[]) {
    const profile = CITY_PROFILES[id];
    const distance = haversineKm({ lat, lon }, { lat: profile.lat, lon: profile.lon });
    if (distance < bestDistance) {
      bestDistance = distance;
      best = id;
    }
  }
  return best;
}

export function locationLabel(location: ActiveLocation): string {
  return [location.name, location.state, location.country].filter((part) => part && part.trim().length > 0).join(", ");
}

export function locationSubtitle(location: ActiveLocation): string {
  const accuracy = location.accuracyM === null ? null : `±${Math.round(location.accuracyM)} m accuracy`;
  const sourceLabel = {
    preset: "Bundled city profile",
    search: "Worldwide search result",
    gps: accuracy ? `Device GPS · ${accuracy}` : "Device GPS",
    fallback: "Approximate location",
  }[location.source];
  return `${location.lat.toFixed(4)}, ${location.lon.toFixed(4)} · ${sourceLabel}`;
}

export function sameCoordinates(a: { lat: number; lon: number }, b: { lat: number; lon: number }, tolerance = 0.01): boolean {
  return Math.abs(a.lat - b.lat) <= tolerance && Math.abs(a.lon - b.lon) <= tolerance;
}
