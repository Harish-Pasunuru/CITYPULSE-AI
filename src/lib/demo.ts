// Bundled offline datasets. These are REAL snapshots captured at build time from:
//  - Open-Meteo forecast API (weather-snapshot.json, one call per city)
//  - USGS Earthquake Hazards Program M4.5+ past-7-days GeoJSON feed (usgs-snapshot.json)
// They are labelled as bundled snapshots everywhere they are shown, with their capture date.

import weatherSnapshot from "@/data/weather-snapshot.json";
import usgsSnapshot from "@/data/usgs-snapshot.json";
import type { CityId, QuakeFeed, WeatherSnapshot } from "@/lib/types";

interface RawCitySnapshot {
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  hourly: {
    time: string[];
    precipitation: number[];
    precipitation_probability: Array<number | null>;
    temperature_2m: Array<number | null>;
  };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    precipitation_probability_max?: number[];
    wind_speed_10m_max?: number[];
  };
  elevation?: number;
}

const rawWeather = weatherSnapshot as unknown as {
  snapshotGeneratedAt: string;
  source: string;
  cities: Record<string, RawCitySnapshot>;
};

const rawQuakes = usgsSnapshot as unknown as {
  source: string;
  snapshotGeneratedAt: string;
  generatedFrom: { generated: number } | null;
  events: Array<{
    id: string;
    mag: number;
    place: string | null;
    timeMs: number;
    url: string;
    lon: number;
    lat: number;
    depthKm: number;
  }>;
};

export const BUNDLED_WEATHER_SNAPSHOT_AT: string = rawWeather.snapshotGeneratedAt;
export const BUNDLED_QUAKE_SNAPSHOT_AT: string = rawQuakes.snapshotGeneratedAt;

export function bundledWeather(cityId: CityId): WeatherSnapshot {
  const raw = rawWeather.cities[cityId];
  const timezone = "Asia/Kolkata";
  if (!raw) {
    return {
      cityId,
      timezone,
      source: "Bundled snapshot unavailable for this city",
      fetchedAt: BUNDLED_WEATHER_SNAPSHOT_AT,
      observedAt: BUNDLED_WEATHER_SNAPSHOT_AT,
      temperatureC: 0,
      relativeHumidityPct: 0,
      precipitationMm: 0,
      windSpeedKmh: 0,
      weatherCode: 0,
      hourly: [],
      daily: [],
    };
  }
  return {
    cityId,
    timezone,
    source: `${rawWeather.source} (bundled snapshot)`,
    fetchedAt: BUNDLED_WEATHER_SNAPSHOT_AT,
    observedAt: raw.current.time,
    temperatureC: raw.current.temperature_2m,
    relativeHumidityPct: raw.current.relative_humidity_2m,
    precipitationMm: raw.current.precipitation,
    windSpeedKmh: raw.current.wind_speed_10m,
    weatherCode: raw.current.weather_code,
    hourly: raw.hourly.time.map((time, i) => ({
      time,
      precipitationMm: raw.hourly.precipitation[i] ?? 0,
      probabilityPct: raw.hourly.precipitation_probability[i] ?? 0,
      temperatureC: raw.hourly.temperature_2m[i] ?? raw.current.temperature_2m,
    })),
    daily: (raw.daily?.time ?? []).slice(0, 7).map((date, i) => ({
      date,
      weatherCode: raw.daily?.weather_code[i] ?? 0,
      maxTempC: raw.daily?.temperature_2m_max[i] ?? raw.current.temperature_2m,
      minTempC: raw.daily?.temperature_2m_min[i] ?? raw.current.temperature_2m,
      precipitationMm: raw.daily?.precipitation_sum[i] ?? 0,
      probabilityPct: raw.daily?.precipitation_probability_max?.[i] ?? 0,
      windMaxKmh: raw.daily?.wind_speed_10m_max?.[i] ?? raw.current.wind_speed_10m,
    })),
  };
}

export function bundledQuakeFeed(): QuakeFeed {
  return {
    events: rawQuakes.events
      .map((e) => ({
        id: e.id,
        mag: e.mag,
        place: e.place ?? "Unspecified location",
        timeIso: new Date(e.timeMs).toISOString(),
        lat: e.lat,
        lon: e.lon,
        depthKm: e.depthKm,
        url: e.url,
      }))
      .sort((a, b) => b.timeIso.localeCompare(a.timeIso)),
    feedGeneratedAt: rawQuakes.generatedFrom ? new Date(rawQuakes.generatedFrom.generated).toISOString() : null,
    sourceLabel: `${rawQuakes.source} (bundled snapshot)`,
    fetchedAt: BUNDLED_QUAKE_SNAPSHOT_AT,
  };
}
