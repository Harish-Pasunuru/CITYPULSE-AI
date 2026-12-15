// Server-side proxy for the USGS Earthquake Hazards Program GeoJSON feed (no key required).
// Recorded catalogue data only: this is NOT an early-warning or official alert service.

import { usgsFeedSchema } from "@/lib/schemas";
import type { QuakeFeed } from "@/lib/types";

export const dynamic = "force-dynamic";

const USGS_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson";
const TTL_MS = 5 * 60 * 1000;
let cached: { at: number; feed: QuakeFeed } | null = null;

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(): Promise<Response> {
  if (cached && Date.now() - cached.at < TTL_MS) return json(cached.feed);
  try {
    const res = await fetch(USGS_URL, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) throw new Error(`upstream HTTP ${res.status}`);
    const feed = usgsFeedSchema.parse(await res.json());
    const events = feed.features
      .filter((f) => f.properties.mag !== null)
      .map((f) => ({
        id: f.id,
        mag: f.properties.mag as number,
        place: f.properties.place ?? "Unspecified location",
        timeIso: new Date(f.properties.time).toISOString(),
        lat: f.geometry.coordinates[1],
        lon: f.geometry.coordinates[0],
        depthKm: f.geometry.coordinates[2],
        url: f.properties.url,
      }))
      .sort((a, b) => b.timeIso.localeCompare(a.timeIso));
    const payload: QuakeFeed = {
      events,
      feedGeneratedAt: feed.metadata ? new Date(feed.metadata.generated).toISOString() : null,
      sourceLabel: "USGS Earthquake Hazards Program — M4.5+ past 7 days (live GeoJSON feed)",
      fetchedAt: new Date().toISOString(),
    };
    cached = { at: Date.now(), feed: payload };
    return json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return json({ error: `Earthquake service unavailable: ${message}` }, 502);
  }
}
