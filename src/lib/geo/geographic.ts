// Client-side loader for a bounded geographic dataset.
//
// Requests go to /api/geographic (which proxies Overpass + elevation), are cached in
// memory for the session, and are cancellable so rapid city switching cannot leave a
// stale dataset rendered under the new city's name.

import type { GeographicDataset } from "@/lib/types";

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; dataset: GeographicDataset }>();

export interface LoadGeographicOptions {
  radiusM?: number;
  signal?: AbortSignal;
  /** Skip the session cache (used by the retry button). */
  force?: boolean;
}

export function isGeographicDataset(value: unknown): value is GeographicDataset {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<GeographicDataset>;
  return (
    typeof candidate.locationId === "string" &&
    Array.isArray(candidate.buildings) &&
    Array.isArray(candidate.roads) &&
    Array.isArray(candidate.waters) &&
    typeof candidate.bounds === "object" &&
    candidate.bounds !== null
  );
}

/** Load (or reuse) the geographic dataset for a location and radius. */
export async function loadGeographicDataset(
  location: { lat: number; lon: number },
  options: LoadGeographicOptions = {},
): Promise<GeographicDataset> {
  const radiusM = Math.max(100, Math.min(3000, options.radiusM ?? 500));
  const key = `${location.lat.toFixed(3)},${location.lon.toFixed(3)},${Math.round(radiusM / 50) * 50}`;
  const cached = cache.get(key);
  if (!options.force && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.dataset;

  const params = new URLSearchParams({
    lat: location.lat.toFixed(5),
    lon: location.lon.toFixed(5),
    radius: String(radiusM),
  });
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) throw new DOMException("Aborted", "AbortError");
    options.signal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    const response = await fetch(`/api/geographic?${params.toString()}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Geographic service responded with HTTP ${response.status}`);
    const payload: unknown = await response.json();
    if (!isGeographicDataset(payload)) throw new Error("Geographic service returned an unexpected payload");
    cache.set(key, { at: Date.now(), dataset: payload });
    return payload;
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
  }
}
