// Provider selection and dataset assembly.
//
// One function (`collectGeographicDataset`) is used by the HTTP route and by tests, so
// the fallback rules are identical everywhere: a valid coordinate is resolved to a
// bounded box, the selected provider is asked for real features, elevation is sampled
// best-effort, and the result always carries an explicit `status`. Failures never throw
// into the UI: they produce `status: "unavailable"` with a human-readable note.

import type { ElevationGrid, GeographicDataset, LandCoverSummary } from "@/lib/types";
import type { BoundingBox } from "@/lib/geo/bounds";
import { bboxAround, validateCoordinate } from "@/lib/geo/bounds";
import { elevationGridIsUsable, fetchElevationGrid } from "@/lib/geo/elevation";
import { OvertureProvider } from "./overture";
import { serviceProviderFromEnv } from "./service";
import type { GeographicProvider, ProviderFeatureSet } from "./types";

export type GeographicProviderId = "overture" | "service" | "none";

export interface CollectGeographicOptions {
  lat: number;
  lon: number;
  radiusM?: number;
  signal?: AbortSignal;
  /** Override provider selection (tests). */
  provider?: GeographicProvider | null;
  /** Skip the elevation sampler (tests). */
  withElevation?: boolean;
}

export interface CollectResult {
  dataset: GeographicDataset;
  /** Machine-readable failure reason when status is "unavailable". */
  error?: string;
}

const NO_FEATURES_NOTE = "No mapped features were returned for this area.";

function providerStatus(features: ProviderFeatureSet, elevation: ElevationGrid | null): "ok" | "partial" {
  const hasGeometry = features.buildings.length > 0 || features.roads.length > 0 || features.waters.length > 0;
  if (!hasGeometry) return "partial";
  if (features.truncated) return "partial";
  if (elevation === null) return "partial";
  return "ok";
}

/** Select the provider named by `GEO_PROVIDER` (default: `overture`). */
export function resolveProviderId(env: Record<string, string | undefined> = process.env): GeographicProviderId {
  const raw = (env.GEO_PROVIDER ?? "overture").trim().toLowerCase();
  if (raw === "service") return "service";
  if (raw === "none" || raw === "off" || raw === "disabled") return "none";
  return "overture";
}

/** Build the configured provider, or null when the requested one is unavailable. */
export function getGeographicProvider(): GeographicProvider | null {
  const id = resolveProviderId();
  if (id === "service") return serviceProviderFromEnv();
  if (id === "none") return null;
  return new OvertureProvider();
}

function unavailableDataset(
  lat: number,
  lon: number,
  radiusM: number,
  providerLabel: string,
  reason: string,
  providerId: GeographicProviderId,
): GeographicDataset {
  const box = bboxAround(lat, lon, radiusM);
  return {
    locationId: `geo:${lat.toFixed(4)}:${lon.toFixed(4)}`,
    bounds: box,
    buildings: [],
    roads: [],
    waters: [],
    elevation: null,
    provider: `${providerLabel} (unavailable)`,
    fetchedAt: new Date().toISOString(),
    partial: true,
    status: "unavailable",
    release: null,
    attribution: providerId === "overture" ? "Overture Maps Foundation (ODbL-1.0)" : null,
    counts: { buildings: 0, roads: 0, waters: 0 },
    notes: reason,
  };
}

/**
 * Collect one bounded geographic dataset. Never throws for provider/network failures;
 * invalid coordinates throw only when the caller passes values that cannot be real.
 */
export async function collectGeographicDataset(options: CollectGeographicOptions): Promise<CollectResult> {
  const radiusM = Math.max(100, Math.min(3_000, options.radiusM ?? 500));
  const validation = validateCoordinate(options.lat, options.lon);
  if (!validation.ok) {
    return {
      dataset: {
        locationId: `geo:${options.lat}:${options.lon}`,
        bounds: { minLat: options.lat, minLon: options.lon, maxLat: options.lat, maxLon: options.lon },
        buildings: [],
        roads: [],
        waters: [],
        elevation: null,
        provider: "Invalid coordinates",
        fetchedAt: new Date().toISOString(),
        partial: true,
        status: "unavailable",
        release: null,
        attribution: null,
        counts: { buildings: 0, roads: 0, waters: 0 },
        notes: validation.reason,
      },
      error: validation.reason,
    };
  }

  const box: BoundingBox = bboxAround(options.lat, options.lon, radiusM);
  const provider = options.provider !== undefined ? options.provider : getGeographicProvider();
  const providerId = provider?.id ?? "none";

  if (!provider) {
    return {
      dataset: unavailableDataset(options.lat, options.lon, radiusM, "No geographic provider configured", "Geographic provider is disabled (GEO_PROVIDER=none).", providerId),
      error: "No geographic provider configured",
    };
  }

  let features: ProviderFeatureSet;
  try {
    features = await provider.fetch({ bbox: box, radiusM, signal: options.signal });
  } catch (error) {
    const reason = error instanceof Error && error.name === "AbortError"
      ? "The geographic request was cancelled."
      : `Geographic data could not be retrieved: ${error instanceof Error ? error.message : "unknown error"}.`;
    return { dataset: unavailableDataset(options.lat, options.lon, radiusM, provider.label, reason, providerId), error: reason };
  }

  let elevation: ElevationGrid | null = null;
  if (options.withElevation !== false) {
    try {
      const grid = await fetchElevationGrid(box, { cols: 6, rows: 6, signal: options.signal });
      elevation = elevationGridIsUsable(grid) ? grid : null;
    } catch {
      elevation = null;
    }
  }

  const notes = [...features.notes];
  if (!features.buildings.length && !features.roads.length && !features.waters.length) notes.push(NO_FEATURES_NOTE);
  if (elevation === null) notes.push("Elevation samples were unavailable for this area.");

  const dataset: GeographicDataset = {
    locationId: `geo:${options.lat.toFixed(4)}:${options.lon.toFixed(4)}`,
    bounds: {
      minLat: round(box.minLat, 6),
      minLon: round(box.minLon, 6),
      maxLat: round(box.maxLat, 6),
      maxLon: round(box.maxLon, 6),
    },
    buildings: features.buildings,
    roads: features.roads,
    waters: features.waters,
    elevation,
    provider: features.release ? `${provider.label} · ${features.release}` : provider.label,
    fetchedAt: new Date().toISOString(),
    partial: providerStatus(features, elevation) !== "ok",
    status: providerStatus(features, elevation),
    release: features.release,
    attribution: features.attribution || provider.attribution,
    counts: features.counts,
    landCover: features.landCover as LandCoverSummary | null,
    notes: notes.length > 0 ? notes.join(" ") : null,
  };
  return { dataset };
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
