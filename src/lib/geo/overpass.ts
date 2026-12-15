// Bounded OpenStreetMap queries through the Overpass API.
//
// A single metropolitan area can contain hundreds of thousands of buildings, so every
// query is (a) limited to a small bounding box, (b) capped in returned element count and
// (c) given a hard time budget. The builder is pure and unit-tested; the client adds
// cancellation, caching and partial-result handling.

export interface BoundingBox {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export interface OverpassQueryOptions {
  /** Maximum number of building ways requested (Overpass `out count` style cap). */
  maxBuildings?: number;
  includeRoads?: boolean;
  includeWater?: boolean;
}

export const DEFAULT_MAX_BUILDINGS = 1200;
export const MAX_QUERY_BBOX_SPAN_KM = 6;

/** Approximate span of the box in kilometres (used to reject oversized requests). */
export function bboxSpanKm(box: BoundingBox): number {
  const latSpan = Math.abs(box.maxLat - box.minLat) * 111.32;
  const lonSpan = Math.abs(box.maxLon - box.minLon) * 111.32 * Math.cos((((box.minLat + box.maxLat) / 2) * Math.PI) / 180);
  return Math.max(latSpan, lonSpan);
}

/** Haversine-based box around an anchor point (never exceeds MAX_QUERY_BBOX_SPAN_KM). */
export function bboxAround(lat: number, lon: number, radiusM: number): BoundingBox {
  // The cap describes the box span, so the radius is half of it.
  const safeRadius = Math.max(100, Math.min(radiusM, (MAX_QUERY_BBOX_SPAN_KM * 1000) / 2));
  // Degrees of latitude per metre: 111,320 m ≈ one degree.
  const dLat = safeRadius / 111_320;
  const dLon = dLat / Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  const box: BoundingBox = {
    minLat: Math.max(-85, lat - dLat),
    maxLat: Math.min(85, lat + dLat),
    minLon: lon - dLon,
    maxLon: lon + dLon,
  };
  // Guard against floating-point drift pushing the span just past the cap.
  const span = bboxSpanKm(box);
  if (span > MAX_QUERY_BBOX_SPAN_KM) {
    const scale = MAX_QUERY_BBOX_SPAN_KM / span;
    box.minLat = lat - (lat - box.minLat) * scale;
    box.maxLat = lat + (box.maxLat - lat) * scale;
    box.minLon = lon - (lon - box.minLon) * scale;
    box.maxLon = lon + (box.maxLon - lon) * scale;
  }
  return box;
}

/** Overpass QL for the feature classes the simulator can render. */
export function buildOverpassQuery(box: BoundingBox, options: OverpassQueryOptions = {}): string {
  const cap = Math.max(50, Math.min(2000, options.maxBuildings ?? DEFAULT_MAX_BUILDINGS));
  const parts = [`way["building"](${box.minLat},${box.minLon},${box.maxLat},${box.maxLon});`];
  if (options.includeRoads !== false) parts.push(`way["highway"](${box.minLat},${box.minLon},${box.maxLat},${box.maxLon});`);
  if (options.includeWater !== false) parts.push(`way["waterway"](${box.minLat},${box.minLon},${box.maxLat},${box.maxLon});`, `way["natural"="water"](${box.minLat},${box.minLon},${box.maxLat},${box.maxLon});`);
  return `[out:json][timeout:25];\n(\n${parts.join("\n")}\n);\nout geom ${cap};`;
}
