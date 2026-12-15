// Overture Maps provider (preferred default).
//
// Real footprints, road segments and water polygons are read from Overture's published
// PMTiles archives for the tiles that intersect the request box. Heights are labelled
// `mapped` only when the dataset carries them; otherwise a deterministic estimate is
// used and flagged `estimated` (see `overture.ts`).

import type { GeoBuilding, GeoRoad, GeoWater, LandCoverSummary } from "@/lib/types";
import type { BoundingBox } from "@/lib/geo/bounds";
import type { GeographicProvider, ProviderCounts, ProviderFeatureSet } from "./types";
import {
  fetchOvertureFeatures,
  OVERTURE_ATTRIBUTION,
  OVERTURE_MAX_BUILDINGS,
  OVERTURE_MAX_ROADS,
  OVERTURE_MAX_WATERS,
  OVERTURE_ZOOM,
} from "@/lib/geo/overture";

export class OvertureProvider implements GeographicProvider {
  readonly id = "overture" as const;
  readonly label = "Overture Maps";
  readonly attribution = OVERTURE_ATTRIBUTION;

  async fetch(request: { bbox: BoundingBox; radiusM: number; signal?: AbortSignal }): Promise<ProviderFeatureSet> {
    const features = await fetchOvertureFeatures({
      bbox: request.bbox,
      signal: request.signal,
      maxBuildings: OVERTURE_MAX_BUILDINGS,
      maxRoads: OVERTURE_MAX_ROADS,
      maxWaters: OVERTURE_MAX_WATERS,
    });
    return {
      buildings: features.buildings,
      roads: features.roads,
      waters: features.waters,
      landCover: features.landCover,
      release: features.release,
      attribution: features.attribution,
      counts: features.counts,
      truncated: features.truncated,
      notes: features.notes,
    };
  }
}

/** The zoom level used for Overture reads; exported for documentation and tests. */
export const OVERTURE_READ_ZOOM = OVERTURE_ZOOM;

/** Re-exported so callers can surface the caps in UI copy without importing internals. */
export const OVERTURE_CAPS = { buildings: OVERTURE_MAX_BUILDINGS, roads: OVERTURE_MAX_ROADS, waters: OVERTURE_MAX_WATERS };

/** Type guards used by the UI to distinguish real geometry from placeholders. */
export function isRealFootprint(building: GeoBuilding): boolean {
  return building.ring.length >= 3 && building.footprintAreaM2 > 0;
}
