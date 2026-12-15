// Bounded geographic-data proxy.
//
// The browser never talks to Overture directly: this route validates the request,
// resolves a bounded bounding box, asks the configured provider for real features,
// samples elevation best-effort and normalises everything into the simulator's
// `GeographicDataset`. The response always carries an explicit `status`, so a slow,
// empty or partially covered area renders as an honest state instead of a blank city.
//
// Provider selection is deliberately explicit and configuration-driven:
//   GEO_PROVIDER=overture (default) → Overture Maps PMTiles
//   GEO_PROVIDER=service           → an operator-hosted extractor (GEO_SERVICE_URL)
//   GEO_PROVIDER=none              → disabled; the simulator keeps its procedural city
//
// The previously used public Overpass endpoint is no longer contacted. Rotating
// endpoints or identities to evade a provider ban is not acceptable, so the request
// path was replaced rather than retried.

import { bboxAround, validateCoordinate } from "@/lib/geo/bounds";
import { collectGeographicDataset, getGeographicProvider, resolveProviderId } from "@/lib/geo/providers/chain";
import type { GeographicDataset } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_RADIUS_M = 500;
const MAX_RADIUS_M = 3_000;
const cache = new Map<string, { at: number; dataset: GeographicDataset }>();

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  const radiusM = Math.max(100, Math.min(MAX_RADIUS_M, Number(params.get("radius")) || DEFAULT_RADIUS_M));

  const validation = validateCoordinate(lat, lon);
  if (!validation.ok) return json({ error: validation.reason }, 400);

  const box = bboxAround(lat, lon, radiusM);
  const cacheKey = `${resolveProviderId()}|${lat.toFixed(5)},${lon.toFixed(5)},${Math.round(radiusM / 50) * 50}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return json(cached.dataset);

  const { dataset } = await collectGeographicDataset({ lat, lon, radiusM, provider: getGeographicProvider() });
  // Re-round the bounds so the payload is stable and compact.
  dataset.bounds = {
    minLat: round(dataset.bounds.minLat, 6),
    minLon: round(dataset.bounds.minLon, 6),
    maxLat: round(dataset.bounds.maxLat, 6),
    maxLon: round(dataset.bounds.maxLon, 6),
  };
  cache.set(cacheKey, { at: Date.now(), dataset });
  return json(dataset);
}
