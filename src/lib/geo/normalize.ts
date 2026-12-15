// Conversion of raw Overpass elements into the simulator's geographic model.
//
// Only facts present in the source are kept: a building without a height tag gets an
// explicitly *estimated* height (flagged by `levels === null`), never a fabricated
// measurement. Invalid polygons are dropped rather than rendered as artefacts.

import type { GeoBuilding, GeoRoad, GeoWater, RoadClass } from "@/lib/types";

export interface RawOverpassElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: Array<{ lat: number; lon: number }>;
}

export interface NormalizeResult {
  buildings: GeoBuilding[];
  roads: GeoRoad[];
  waters: GeoWater[];
  skipped: number;
}

const DEFAULT_BUILDING_HEIGHT_M = 6;
const LEVEL_HEIGHT_M = 3.5;
const MIN_FOOTPRINT_M2 = 25;
const ROAD_WIDTH_M: Record<RoadClass, number> = { main: 14, secondary: 10, residential: 7 };

/** Local equirectangular scale used to turn degrees into metres. */
function metresPerDegree(lat: number): { lon: number; lat: number } {
  return { lon: 111_320 * Math.cos((lat * Math.PI) / 180), lat: 111_320 };
}

/** Shoelace area of a ring given as [lon, lat] pairs, in square metres. */
export function ringAreaM2(ring: Array<[number, number]>): number {
  if (ring.length < 3) return 0;
  const centreLat = ring.reduce((sum, point) => sum + point[1], 0) / ring.length;
  const scale = metresPerDegree(centreLat);
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2 * scale.lon * scale.lat;
}

function classifyRoad(highway: string | undefined): RoadClass {
  switch (highway) {
    case "motorway":
    case "trunk":
    case "primary":
      return "main";
    case "secondary":
    case "tertiary":
      return "secondary";
    default:
      return "residential";
  }
}

function parseHeightMeters(tags: Record<string, string> | undefined): { heightM: number; levels: number | null } {
  const height = tags?.height;
  if (height) {
    const parsed = Number.parseFloat(height);
    if (Number.isFinite(parsed) && parsed > 0) return { heightM: parsed, levels: null };
  }
  const levels = tags?.["building:levels"];
  if (levels) {
    const parsed = Number.parseInt(levels, 10);
    if (Number.isFinite(parsed) && parsed > 0) return { heightM: parsed * LEVEL_HEIGHT_M, levels: parsed };
  }
  return { heightM: DEFAULT_BUILDING_HEIGHT_M, levels: null };
}

/** Normalise one Overpass element; returns null when the geometry is unusable. */
export function normalizeElement(element: RawOverpassElement): GeoBuilding | GeoRoad | GeoWater | null {
  const tags = element.tags ?? {};
  const geometry = element.geometry ?? [];

  if (tags.building) {
    if (geometry.length < 3) return null;
    const ring = geometry.map((point) => [point.lon, point.lat] as [number, number]);
    if (ringAreaM2(ring) < MIN_FOOTPRINT_M2) return null;
    const { heightM, levels } = parseHeightMeters(tags);
    return {
      id: `b${element.id}`,
      ring,
      heightM,
      levels,
      footprintAreaM2: ringAreaM2(ring),
      heightSource: tags.height || tags["building:levels"] ? "mapped" : "estimated",
      geometrySource: "overpass",
    };
  }
  if (tags.highway) {
    if (geometry.length < 2) return null;
    const points = geometry
      .map((point) => [point.lon, point.lat] as [number, number])
      .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat));
    if (points.length < 2) return null;
    const widthRaw = Number.parseFloat(tags.width ?? "");
    const widthM = Number.isFinite(widthRaw) && widthRaw > 0 ? widthRaw : ROAD_WIDTH_M[classifyRoad(tags.highway)];
    return { id: `r${element.id}`, points, class: classifyRoad(tags.highway), widthM };
  }
  if (tags.waterway || tags.natural === "water") {
    if (geometry.length < 3) return null;
    const ring = geometry.map((point) => [point.lon, point.lat] as [number, number]);
    if (ringAreaM2(ring) < MIN_FOOTPRINT_M2) return null;
    const kind = tags.waterway === "river" || tags.waterway === "canal" ? tags.waterway : tags.natural === "water" ? "lake" : "pond";
    return { id: `w${element.id}`, ring, kind };
  }
  return null;
}

export function normalizeElements(elements: RawOverpassElement[]): NormalizeResult {
  const buildings: GeoBuilding[] = [];
  const roads: GeoRoad[] = [];
  const waters: GeoWater[] = [];
  let skipped = 0;
  for (const element of elements) {
    const normalized = normalizeElement(element);
    if (!normalized) {
      skipped += 1;
      continue;
    }
    if (normalized.id.startsWith("b")) buildings.push(normalized as GeoBuilding);
    else if (normalized.id.startsWith("r")) roads.push(normalized as GeoRoad);
    else waters.push(normalized as GeoWater);
  }
  return { buildings, roads, waters, skipped };
}
