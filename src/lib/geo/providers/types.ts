// Provider abstraction for geographic data.
//
// The simulator only needs a small, normalised contract: real footprints, real road
// polylines and real water polygons for one bounded area, plus the dataset release and
// the attribution the upstream licence requires. Providers differ in how they obtain
// that data (Overture PMTiles, an operator-run extraction service, or none); everything
// downstream of `fetch` is provider-agnostic.

import type { GeoBuilding, GeoRoad, GeoWater, LandCoverSummary } from "@/lib/types";
import type { BoundingBox } from "@/lib/geo/bounds";

export interface ProviderCounts {
  buildings: number;
  roads: number;
  waters: number;
  tilesRead?: number;
  featuresDropped?: number;
  landCoverCells?: number;
}

export interface ProviderFeatureSet {
  buildings: GeoBuilding[];
  roads: GeoRoad[];
  waters: GeoWater[];
  landCover: LandCoverSummary | null;
  /** Dataset release identifier, e.g. an Overture release date. */
  release: string | null;
  /** Attribution string required by the upstream licence. */
  attribution: string;
  counts: ProviderCounts;
  /** True when a class hit its cap and the remainder was omitted. */
  truncated?: boolean;
  notes: string[];
}

export interface GeographicProviderRequest {
  bbox: BoundingBox;
  radiusM: number;
  signal?: AbortSignal;
}

export interface GeographicProvider {
  readonly id: "overture" | "service" | "none";
  readonly label: string;
  readonly attribution: string | null;
  fetch(request: GeographicProviderRequest): Promise<ProviderFeatureSet>;
}
