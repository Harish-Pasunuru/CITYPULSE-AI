// Zod schemas for every external response and persisted cache. Nothing from the network or
// LocalStorage reaches the UI without passing through one of these.

import { z } from "zod";
import { CITY_IDS, type CacheShape, type CityId, type GeocodingResult, type LocationSource, type QuakeFeed, type WeatherSnapshot } from "@/lib/types";

// ---- Active location (persisted inside scenarios) ----
export const activeLocationSchema = z.object({
  id: z.string().min(1).max(120),
  cityId: z.enum(CITY_IDS).nullable(),
  name: z.string().min(1).max(120),
  state: z.string().max(120),
  country: z.string().max(120),
  countryCode: z.string().max(8),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  timezone: z.string().max(80),
  elevationM: z.number().finite().nullable(),
  source: z.enum(["preset", "search", "gps"]),
  accuracyM: z.number().finite().nullable(),
  updatedAt: z.string().min(1),
});

// ---- Open-Meteo raw response (subset actually used) ----
export const openMeteoResponseSchema = z.object({
  timezone: z.string(),
  elevation: z.number().optional(),
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    relative_humidity_2m: z.number(),
    precipitation: z.number(),
    weather_code: z.number(),
    wind_speed_10m: z.number(),
  }),
  hourly: z.object({
    time: z.array(z.string()),
    precipitation: z.array(z.number().nullable()),
    precipitation_probability: z.array(z.number().nullable()),
    temperature_2m: z.array(z.number().nullable()),
  }),
  daily: z
    .object({
      time: z.array(z.string()),
      weather_code: z.array(z.number()),
      temperature_2m_max: z.array(z.number()),
      temperature_2m_min: z.array(z.number()),
      precipitation_sum: z.array(z.number()),
      precipitation_probability_max: z.array(z.number()).optional(),
      wind_speed_10m_max: z.array(z.number()).optional(),
    })
    .optional(),
});

// ---- Open-Meteo geocoding (worldwide place search) ----
const geocodingHitSchema = z.object({
  id: z.number().int(),
  name: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  country: z.string().min(1),
  country_code: z.string().length(2),
  admin1: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
  elevation: z.number().nullable().optional(),
  population: z.number().nullable().optional(),
});

/** Parses and normalises the geocoding payload into our domain shape. */
export const geocodingResponseSchema: z.ZodType<GeocodingResult[]> = z
  .object({ results: z.array(geocodingHitSchema).default([]) })
  .transform(({ results }) =>
    results.map((hit) => ({
      id: String(hit.id),
      name: hit.name,
      latitude: hit.latitude,
      longitude: hit.longitude,
      country: hit.country,
      countryCode: hit.country_code,
      admin1: hit.admin1 ?? null,
      timezone: hit.timezone ?? null,
      elevationM: typeof hit.elevation === "number" ? hit.elevation : null,
      population: typeof hit.population === "number" ? hit.population : null,
    })),
  );

// ---- Normalised weather snapshot (our API contract) ----
export const weatherSnapshotSchema: z.ZodType<WeatherSnapshot> = z.object({
  cityId: z.string().min(1),
  timezone: z.string(),
  source: z.string(),
  fetchedAt: z.string(),
  observedAt: z.string(),
  temperatureC: z.number(),
  relativeHumidityPct: z.number(),
  precipitationMm: z.number(),
  windSpeedKmh: z.number(),
  weatherCode: z.number(),
  hourly: z.array(
    z.object({
      time: z.string(),
      precipitationMm: z.number(),
      probabilityPct: z.number(),
      temperatureC: z.number(),
    }),
  ),
  // Older cached snapshots may not contain a daily forecast; those decode to an empty list.
  daily: z
    .array(
      z.object({
        date: z.string(),
        weatherCode: z.number(),
        maxTempC: z.number(),
        minTempC: z.number(),
        precipitationMm: z.number(),
        probabilityPct: z.number(),
        windMaxKmh: z.number(),
      }),
    )
    .default([]),
});

// ---- USGS GeoJSON summary feed (subset) ----
export const usgsFeedSchema = z.object({
  type: z.literal("FeatureCollection"),
  metadata: z.object({ generated: z.number(), title: z.string().optional(), count: z.number().optional() }).optional(),
  features: z.array(
    z.object({
      id: z.string(),
      properties: z.object({
        mag: z.number().nullable(),
        place: z.string().nullable(),
        time: z.number(),
        url: z.string(),
      }),
      geometry: z.object({
        type: z.literal("Point"),
        coordinates: z.tuple([z.number(), z.number(), z.number()]),
      }),
    }),
  ),
});

// ---- Normalised quake feed (our API contract, also used for bundled snapshot & cache) ----
export const quakeEventSchema = z.object({
  id: z.string(),
  mag: z.number(),
  place: z.string(),
  timeIso: z.string(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  depthKm: z.number(),
  url: z.string(),
});

export const quakeFeedSchema: z.ZodType<QuakeFeed> = z.object({
  events: z.array(quakeEventSchema),
  feedGeneratedAt: z.string().nullable(),
  sourceLabel: z.string(),
  fetchedAt: z.string(),
});

export function parseCache(raw: unknown): CacheShape {
  const empty: CacheShape = { weather: {}, quakes: null };
  const envelope = z.object({ weather: z.record(z.string(), z.unknown()), quakes: z.unknown() }).safeParse(raw);
  if (!envelope.success) return empty;
  const weather: CacheShape["weather"] = {};
  for (const [key, value] of Object.entries(envelope.data.weather)) {
    if ((CITY_IDS as readonly string[]).includes(key)) {
      const parsed = weatherSnapshotSchema.safeParse(value);
      if (parsed.success) weather[key as CityId] = parsed.data;
    }
  }
  const quakes = quakeFeedSchema.safeParse(envelope.data.quakes);
  return { weather, quakes: quakes.success ? quakes.data : null };
}

// ---- Persisted session (selected city and last view) ----
export const sessionSchema = z
  .object({
    cityId: z.enum(CITY_IDS).nullable().catch("hyderabad"),
    location: activeLocationSchema.nullable().optional(),
    view: z
      .enum(["command", "simulator", "comparison", "advisor", "earthquakes", "cities", "scenarios", "reports", "model"])
      .catch("command"),
    sidebarCollapsed: z.boolean().catch(false),
  })
  .catch({ cityId: "hyderabad" as const, location: null, view: "command" as const, sidebarCollapsed: false });

export type PersistedSession = z.infer<typeof sessionSchema>;

export const DEFAULT_SESSION: PersistedSession = { cityId: "hyderabad", location: null, view: "command", sidebarCollapsed: false };

export function parseSession(raw: unknown): PersistedSession {
  const parsed = sessionSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_SESSION;
}
