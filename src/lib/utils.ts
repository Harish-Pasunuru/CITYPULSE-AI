// Small browser utilities shared by modules: file downloads and geographic filtering.

export function downloadText(filename: string, text: string, mime = "text/plain"): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface GeoBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/** Approximate India-and-surroundings box used to filter the USGS feed for regional monitoring. */
export const INDIA_REGION_BOX: GeoBox = { minLat: 6, maxLat: 37, minLon: 68, maxLon: 98 };
export const GLOBAL_BOX: GeoBox = { minLat: -60, maxLat: 75, minLon: -180, maxLon: 180 };

export function inBox(lat: number, lon: number, box: GeoBox): boolean {
  return lat >= box.minLat && lat <= box.maxLat && lon >= box.minLon && lon <= box.maxLon;
}

export function clampNumber(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
