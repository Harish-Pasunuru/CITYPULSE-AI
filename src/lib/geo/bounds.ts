// Bounding-box geometry shared by the geographic providers.
//
// A bounding box is always expressed in WGS84 degrees and, for provider requests, in
// metres. Keeping the helpers in one place means every provider applies the same
// safety cap and the same antimeridian/polar clamping.

export interface BoundingBox {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

/** Largest bounding-box span (in kilometres) any provider request may ask for. */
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
  const dLat = safeRadius / 111_320;
  const dLon = dLat / Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  const box: BoundingBox = {
    minLat: Math.max(-85, lat - dLat),
    maxLat: Math.min(85, lat + dLat),
    minLon: lon - dLon,
    maxLon: lon + dLon,
  };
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

/** Reject non-finite or out-of-range coordinates before any provider call. */
export function validateCoordinate(lat: number, lon: number): { ok: true } | { ok: false; reason: string } {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, reason: "Coordinates must be finite numbers." };
  if (Math.abs(lat) > 90) return { ok: false, reason: "Latitude must be between -90 and 90 degrees." };
  if (Math.abs(lon) > 180) return { ok: false, reason: "Longitude must be between -180 and 180 degrees." };
  return { ok: true };
}
