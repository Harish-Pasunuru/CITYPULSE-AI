// Centralised client API service. Responsibilities:
//  - timeout + request cancellation (superseded requests are aborted and ignored)
//  - response validation with zod
//  - honest connection status: "connected" only after a successful, validated response
//  - graceful fallback: cached live data → bundled offline snapshot, never a silent blank

import { z } from "zod";
import { useAppStore } from "@/store/appStore";
import { CITY_PROFILES } from "@/lib/cities";
import { quakeFeedSchema, weatherSnapshotSchema } from "@/lib/schemas";
import { BUNDLED_QUAKE_SNAPSHOT_AT, BUNDLED_WEATHER_SNAPSHOT_AT, bundledQuakeFeed, bundledWeather } from "@/lib/demo";
import type { CityId, ConnectionStatus } from "@/lib/types";

const inFlight = new Map<string, AbortController>();

/** Abort any earlier request for the same cache key, then register the new one. */
function beginRequest(key: string): AbortController {
  inFlight.get(key)?.abort();
  const controller = new AbortController();
  inFlight.set(key, controller);
  return controller;
}

function endRequest(key: string, controller: AbortController): void {
  if (inFlight.get(key) === controller) inFlight.delete(key);
}

export const WEATHER_SOURCE_LABEL = "Open-Meteo forecast API";
export const QUAKE_SOURCE_LABEL = "USGS Earthquake Hazards Program (M4.5+, 7 days)";

import { ApiError, REQUEST_TIMEOUT_MS, fetchValidated } from "@/lib/validatedFetch";

export { ApiError, REQUEST_TIMEOUT_MS, fetchValidated };
function failureKind(error: unknown): ConnectionStatus {
  if (error instanceof ApiError) return error.kind;
  return "api-unavailable";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

interface WeatherTarget {
  key: string;
  lat: number;
  lon: number;
  cityId: string;
  label: string;
}

function resolveWeatherTarget(target?: string): WeatherTarget {
  const store = useAppStore.getState();
  const location = store.activeLocation;
  if (target && CITY_PROFILES[target as CityId]) {
    const profile = CITY_PROFILES[target as CityId];
    return { key: target, lat: profile.lat, lon: profile.lon, cityId: target, label: profile.name };
  }
  if (target && target === location.id) {
    return {
      key: target,
      lat: location.lat,
      lon: location.lon,
      cityId: location.cityId ?? target,
      label: location.name,
    };
  }
  return {
    key: location.id,
    lat: location.lat,
    lon: location.lon,
    cityId: location.cityId ?? location.id,
    label: location.name,
  };
}

/**
 * Refresh the weather for the active location (or an explicit location key).
 * `cityId` arguments keep working for bundled presets; non-preset locations are
 * fetched by their actual coordinates and never silently relabelled.
 */
export async function refreshWeather(target?: string): Promise<void> {
  const store = useAppStore.getState();
  const resolved = resolveWeatherTarget(target);
  const key = `weather:${resolved.key}`;
  const prev = store.weather[resolved.key];
  store.setWeather(resolved.key, {
    status: "loading",
    origin: prev?.origin ?? "none",
    data: prev?.data ?? null,
    source: WEATHER_SOURCE_LABEL,
    lastSuccessAt: prev?.lastSuccessAt ?? null,
    error: null,
  });

  const presetCity = resolved.cityId in CITY_PROFILES ? (resolved.cityId as CityId) : null;
  if (store.prefs.demoMode) {
    if (!presetCity) {
      store.setWeather(resolved.key, {
        status: "demo",
        origin: "none",
        data: null,
        source: WEATHER_SOURCE_LABEL,
        lastSuccessAt: null,
        error: "Demonstration mode is on and no bundled snapshot exists for this location; live requests are disabled.",
      });
      return;
    }
    const snapshot = bundledWeather(presetCity);
    store.setWeather(resolved.key, {
      status: "demo",
      origin: "bundled",
      data: { ...snapshot, cityId: resolved.key, locationName: resolved.label },
      source: `Bundled Open-Meteo snapshot (${BUNDLED_WEATHER_SNAPSHOT_AT.slice(0, 10)})`,
      lastSuccessAt: null,
      error: "Demonstration mode is on, so live requests are disabled.",
    });
    return;
  }

  const controller = beginRequest(key);
  try {
    const params = new URLSearchParams({
      latitude: String(resolved.lat),
      longitude: String(resolved.lon),
      location: resolved.label,
      city: resolved.cityId,
    });
    const snapshot = await fetchValidated(`/api/weather?${params.toString()}`, weatherSnapshotSchema, controller.signal);
    if (controller.signal.aborted) return;
    store.setWeather(resolved.key, {
      status: "connected",
      origin: "live",
      data: { ...snapshot, cityId: resolved.key, locationName: resolved.label },
      source: WEATHER_SOURCE_LABEL,
      lastSuccessAt: new Date().toISOString(),
      error: null,
    });
    store.cacheWeather(resolved.key, { ...snapshot, cityId: resolved.key, locationName: resolved.label });
  } catch (error) {
    if (controller.signal.aborted) return;
    const message = errorMessage(error);
    const cached = useAppStore.getState().cache.weather[resolved.key];
    if (cached) {
      store.setWeather(resolved.key, {
        status: "cached",
        origin: "cached",
        data: cached,
        source: `${WEATHER_SOURCE_LABEL} (cached ${cached.fetchedAt.slice(0, 16).replace("T", " ")})`,
        lastSuccessAt: cached.fetchedAt,
        error: message,
      });
    } else if (presetCity) {
      const snapshot = bundledWeather(presetCity);
      store.setWeather(resolved.key, {
        status: failureKind(error),
        origin: "bundled",
        data: { ...snapshot, cityId: resolved.key, locationName: resolved.label },
        source: `Bundled Open-Meteo snapshot (${BUNDLED_WEATHER_SNAPSHOT_AT.slice(0, 10)})`,
        lastSuccessAt: null,
        error: message,
      });
    } else {
      // No bundled snapshot exists for an arbitrary location: never present another
      // city's numbers as this place's weather.
      store.setWeather(resolved.key, {
        status: failureKind(error),
        origin: "none",
        data: null,
        source: WEATHER_SOURCE_LABEL,
        lastSuccessAt: null,
        error: message,
      });
    }
    store.notify({
      category: "data",
      title: "Weather request did not complete",
      message: cached ? "Showing the last cached live forecast." : presetCity ? "Showing the bundled offline snapshot for this city." : "No data available for this location yet.",
      source: "Open-Meteo via CITYPULSE API",
    });
  } finally {
    endRequest(key, controller);
  }
}

export async function refreshEarthquakes(): Promise<void> {
  const store = useAppStore.getState();
  const key = "quakes";
  const prev = store.quakes;
  store.setQuakes({
    status: "loading",
    origin: prev.origin,
    data: prev.data,
    source: QUAKE_SOURCE_LABEL,
    lastSuccessAt: prev.lastSuccessAt,
    error: null,
  });

  if (store.prefs.demoMode) {
    const feed = bundledQuakeFeed();
    store.setQuakes({
      status: "demo",
      origin: "bundled",
      data: feed,
      source: `Bundled USGS snapshot (${BUNDLED_QUAKE_SNAPSHOT_AT.slice(0, 10)})`,
      lastSuccessAt: null,
      error: "Demonstration mode is on, so live requests are disabled.",
    });
    return;
  }

  const controller = beginRequest(key);
  try {
    const feed = await fetchValidated("/api/earthquakes", quakeFeedSchema, controller.signal);
    if (controller.signal.aborted) return;
    store.setQuakes({
      status: "connected",
      origin: "live",
      data: feed,
      source: QUAKE_SOURCE_LABEL,
      lastSuccessAt: new Date().toISOString(),
      error: null,
    });
    store.cacheQuakes(feed);
  } catch (error) {
    if (controller.signal.aborted) return;
    const message = errorMessage(error);
    const cached = useAppStore.getState().cache.quakes;
    if (cached) {
      store.setQuakes({
        status: "cached",
        origin: "cached",
        data: cached,
        source: `${QUAKE_SOURCE_LABEL} (cached)`,
        lastSuccessAt: cached.fetchedAt,
        error: message,
      });
    } else {
      store.setQuakes({
        status: failureKind(error),
        origin: "bundled",
        data: bundledQuakeFeed(),
        source: `Bundled USGS snapshot (${BUNDLED_QUAKE_SNAPSHOT_AT.slice(0, 10)})`,
        lastSuccessAt: null,
        error: message,
      });
    }
    store.notify({
      category: "data",
      title: "Earthquake feed did not update",
      message: "Recorded USGS data is shown with its source and date. This is not an early-warning service.",
      source: "USGS via CITYPULSE API",
    });
  } finally {
    endRequest(key, controller);
  }
}
