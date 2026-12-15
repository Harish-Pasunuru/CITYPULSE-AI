// Server-side proxy for Open-Meteo (no API key required). Adds validation, a 10-minute in-memory
// cache, timeouts and normalisation so the browser only ever receives our typed contract.

import { CITY_PROFILES, isCityId } from "@/lib/cities";
import { openMeteoResponseSchema } from "@/lib/schemas";
import type { CityId, WeatherSnapshot } from "@/lib/types";

export const dynamic = "force-dynamic";

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; snapshot: WeatherSnapshot }>();

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const city = params.get("city");
  const latRaw = params.get("latitude");
  const lonRaw = params.get("longitude");
  const lat = latRaw === null ? Number.NaN : Number(latRaw);
  const lon = lonRaw === null ? Number.NaN : Number(lonRaw);
  const hasCoordinates = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

  // Preset cities keep their bundled defaults; GPS / search locations are resolved by coordinates.
  const profile = city && isCityId(city) ? CITY_PROFILES[city] : null;
  if (!hasCoordinates && !profile) {
    return json({ error: "Unknown or missing city id, or invalid coordinates" }, 400);
  }
  const locationId = profile && city ? city : (city ?? `geo:${lat.toFixed(4)}:${lon.toFixed(4)}`);
  const locationLabel = params.get("location") ?? (profile ? profile.name : "Selected location");
  const cacheKey = locationId as CityId;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) return json({ ...cached.snapshot, cityId: locationId, locationName: locationLabel });

  const latitude = hasCoordinates ? lat : (profile?.lat ?? lat);
  const longitude = hasCoordinates ? lon : (profile?.lon ?? lon);
  const api = new URL("https://api.open-meteo.com/v1/forecast");
  api.searchParams.set("latitude", String(latitude));
  api.searchParams.set("longitude", String(longitude));
  api.searchParams.set("current", "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m");
  api.searchParams.set("hourly", "temperature_2m,precipitation,precipitation_probability");
  api.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max",
  );
  api.searchParams.set("forecast_days", "7");
  api.searchParams.set("timezone", "auto");

  try {
    const res = await fetch(api, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) throw new Error(`upstream HTTP ${res.status}`);
    const raw = openMeteoResponseSchema.parse(await res.json());
    const startIdx = Math.max(0, raw.hourly.time.findIndex((t) => t >= raw.current.time));
    const hourly = raw.hourly.time.slice(startIdx, startIdx + 24).map((time, k) => ({
      time,
      precipitationMm: raw.hourly.precipitation[startIdx + k] ?? 0,
      probabilityPct: raw.hourly.precipitation_probability[startIdx + k] ?? 0,
      temperatureC: raw.hourly.temperature_2m[startIdx + k] ?? raw.current.temperature_2m,
    }));
    const snapshot: WeatherSnapshot = {
      cityId: locationId,
      locationName: locationLabel,
      timezone: raw.timezone,
      source: "Open-Meteo forecast API",
      fetchedAt: new Date().toISOString(),
      observedAt: raw.current.time,
      temperatureC: raw.current.temperature_2m,
      relativeHumidityPct: raw.current.relative_humidity_2m,
      precipitationMm: raw.current.precipitation,
      windSpeedKmh: raw.current.wind_speed_10m,
      weatherCode: raw.current.weather_code,
      hourly,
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
    cache.set(cacheKey, { at: Date.now(), snapshot });
    return json(snapshot);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return json({ error: `Weather service unavailable: ${message}` }, 502);
  }
}
