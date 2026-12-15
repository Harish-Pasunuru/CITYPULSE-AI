// Overture Maps provider — bounded, documented retrieval of real geographic features.
//
// Overture publishes its data as GeoParquet (one part per ~500 MB, world-wide) and as
// PMTiles archives (vector tiles served over HTTP range requests). Downloading a
// whole GeoParquet part to extract one neighbourhood would transfer hundreds of
// megabytes, so the simulator's request path reads only the PMTiles that intersect the
// requested bounding box and decodes the MVT payloads. Nothing outside that box is
// fetched, and no part of the archive is cached on disk.
//
// Attribution: Overture data is published under ODbL-1.0. Building geometry is
// contributed by OpenStreetMap contributors (© OpenStreetMap contributors) and by
// Overture's partner datasets; the per-feature `@geometry_source` property is preserved
// so the UI can state which source produced a footprint.

import { createRequire } from "node:module";

import type { GeoBuilding, GeoRoad, GeoWater, RoadClass } from "@/lib/types";
import { ringAreaM2 } from "@/lib/geo/normalize";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const OVERTURE_STAC_URL = "https://stac.overturemaps.org/catalog.json";
export const OVERTURE_TILES_BASE_URL = "https://tiles.overturemaps.org";
/** Used only when the STAC catalog cannot be reached. */
export const OVERTURE_FALLBACK_RELEASE = "2026-11-18.0";

export const OVERTURE_ATTRIBUTION =
  "Building footprints © OpenStreetMap contributors / Overture Maps Foundation (ODbL-1.0). Water and land-cover data © Overture Maps Foundation (ODbL-1.0).";

/** One Overture MVT tile covers roughly 4–5 km at this zoom; a 2 km box needs ≤ 4 tiles. */
export const OVERTURE_ZOOM = 13;
export const OVERTURE_MAX_ZOOM = 14;
export const OVERTURE_MAX_TILES = 9;
export const OVERTURE_MAX_BUILDINGS = 4_000;
export const OVERTURE_MAX_ROADS = 3_000;
export const OVERTURE_MAX_WATERS = 200;
export const OVERTURE_MIN_FOOTPRINT_M2 = 25;
export const OVERTURE_MIN_WATER_M2 = 50;
export const OVERTURE_CACHE_TTL_MS = 10 * 60 * 1000;
export const OVERTURE_REQUEST_TIMEOUT_MS = 30_000;

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface OvertureBbox {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export interface OvertureLandCover {
  urbanPct: number;
  forestPct: number;
  wetlandPct: number;
  cropPct: number;
  barrenPct: number;
  shrubPct: number;
  unclassifiedPct: number;
}

export interface OvertureFeatureSet {
  buildings: GeoBuilding[];
  roads: GeoRoad[];
  waters: GeoWater[];
  landCover: OvertureLandCover | null;
  /** Overture release identifier, e.g. `2026-11-18.0`. */
  release: string;
  attribution: string;
  counts: {
    buildings: number;
    roads: number;
    waters: number;
    landCoverCells: number;
    tilesRead: number;
    featuresDropped: number;
  };
  /** True when a class hit its cap and the remainder was omitted. */
  truncated: boolean;
  notes: string[];
}

export interface OvertureRequest {
  bbox: OvertureBbox;
  signal?: AbortSignal;
  /** Override the release (mainly for tests and reproducible snapshots). */
  release?: string;
  maxBuildings?: number;
  maxRoads?: number;
  maxWaters?: number;
}

export interface DecodedFeature {
  properties: Record<string, string | number | boolean>;
  type?: number;
  lines: Array<Array<[number, number]>>;
}

export interface DecodedLayer {
  name: string;
  features: DecodedFeature[];
}

// ---------------------------------------------------------------------------
// Coordinate helpers
// ---------------------------------------------------------------------------

/** Mercator tile column/row for a WGS84 coordinate (Web-Mercator, 256 px tiles). */
export function tileXy(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(
    ((1 - Math.log(Math.tan((clampedLat * Math.PI) / 180) + 1 / Math.cos((clampedLat * Math.PI) / 180)) / Math.PI) / 2) * n,
  );
  return { x: Math.min(n - 1, Math.max(0, x)), y: Math.min(n - 1, Math.max(0, y)) };
}

/** All tiles at `zoom` whose area intersects the bounding box (plus one ring of margin). */
export function tilesForBbox(bbox: OvertureBbox, zoom: number, marginTiles = 1): Array<{ x: number; y: number }> {
  const left = tileXy(bbox.maxLat, bbox.minLon, zoom).x;
  const right = tileXy(bbox.minLat, bbox.maxLon, zoom).x;
  const top = tileXy(bbox.maxLat, bbox.minLon, zoom).y;
  const bottom = tileXy(bbox.minLat, bbox.maxLon, zoom).y;
  const anchor = tileXy((bbox.minLat + bbox.maxLat) / 2, (bbox.minLon + bbox.maxLon) / 2, zoom);
  const tiles: Array<{ x: number; y: number }> = [];
  for (let y = Math.max(0, top - marginTiles); y <= Math.min(2 ** zoom - 1, bottom + marginTiles); y += 1) {
    for (let x = Math.max(0, left - marginTiles); x <= Math.min(2 ** zoom - 1, right + marginTiles); x += 1) {
      tiles.push({ x, y });
    }
  }
  // The cap must never drop the tiles that contain the requested point: order by
  // distance from the anchor tile and keep the nearest ones.
  tiles.sort((a, b) => Math.abs(a.x - anchor.x) + Math.abs(a.y - anchor.y) - (Math.abs(b.x - anchor.x) + Math.abs(b.y - anchor.y)));
  return tiles.slice(0, OVERTURE_MAX_TILES);
}

/** Convert a pixel inside a tile to WGS84 degrees. */
export function tilePixelToLonLat(
  zoom: number,
  tileX: number,
  tileY: number,
  px: number,
  py: number,
  extent = 4096,
): [number, number] {
  // World pixels at this zoom; each tile is 256 px wide, and the tile's own column/row
  // offset is part of the conversion (omitting it shifts every footprint by whole tiles).
  const worldX = (tileX + px / extent) * 256;
  const worldY = (tileY + py / extent) * 256;
  const worldSize = 256 * 2 ** zoom;
  const lon = (worldX / worldSize) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * (worldY / worldSize)))) * 180) / Math.PI;
  return [lon, lat];
}

/** Equirectangular projection of a ring into metres around `centerLat`. */
export function projectRingToLocalMeters(ring: Array<[number, number]>, centerLat: number): Array<[number, number]> {
  const lonScale = 111_320 * Math.cos((centerLat * Math.PI) / 180);
  return ring.map(([lon, lat]) => [lon * lonScale, lat * 111_320]);
}

// ---------------------------------------------------------------------------
// Polygon utilities
// ---------------------------------------------------------------------------

/** Sutherland–Hodgman clipping of a lon/lat ring against an axis-aligned box. */
export function clipRingToBbox(ring: Array<[number, number]>, bbox: OvertureBbox): Array<[number, number]> {
  const edges: Array<(p: [number, number]) => [number, number] | null> = [
    (p) => (p[0] >= bbox.minLon ? p : null),
    (p) => (p[0] <= bbox.maxLon ? p : null),
    (p) => (p[1] >= bbox.minLat ? p : null),
    (p) => (p[1] <= bbox.maxLat ? p : null),
  ];
  const intersections: Array<(a: [number, number], b: [number, number]) => [number, number]> = [
    (a, b) => [bbox.minLon, a[1] + ((bbox.minLon - a[0]) * (b[1] - a[1])) / (b[0] - a[0])],
    (a, b) => [bbox.maxLon, a[1] + ((bbox.maxLon - a[0]) * (b[1] - a[1])) / (b[0] - a[0])],
    (a, b) => [a[0] + ((bbox.minLat - a[1]) * (b[0] - a[0])) / (b[1] - a[1]), bbox.minLat],
    (a, b) => [a[0] + ((bbox.maxLat - a[1]) * (b[0] - a[0])) / (b[1] - a[1]), bbox.maxLat],
  ];

  let output = ring;
  for (let e = 0; e < edges.length; e += 1) {
    const input = output;
    output = [];
    if (input.length === 0) break;
    for (let i = 0; i < input.length; i += 1) {
      const current = input[i];
      const next = input[(i + 1) % input.length];
      const currentInside = edges[e](current) !== null;
      const nextInside = edges[e](next) !== null;
      if (currentInside) output.push(current);
      if (currentInside !== nextInside) output.push(intersections[e](current, next));
    }
  }
  return dedupeConsecutive(output);
}

function dedupeConsecutive(ring: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const point of ring) {
    const previous = out[out.length - 1];
    if (previous && Math.abs(previous[0] - point[0]) < 1e-9 && Math.abs(previous[1] - point[1]) < 1e-9) continue;
    out.push(point);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-9 && Math.abs(first[1] - last[1]) < 1e-9) out.pop();
  }
  return out;
}

/** Douglas–Peucker simplification on a lon/lat ring (tolerance in metres). */
export function simplifyRing(ring: Array<[number, number]>, toleranceMeters = 1.5, centerLat?: number): Array<[number, number]> {
  if (ring.length <= 3) return ring;
  const lat = centerLat ?? ring.reduce((sum, point) => sum + point[1], 0) / ring.length;
  const scale = 111_320 * Math.cos((lat * Math.PI) / 180);
  const projected = ring.map(([lon, y]) => [lon * scale, y * 111_320] as [number, number]);
  const tolerance = toleranceMeters;

  const keep = new Array<boolean>(projected.length).fill(false);
  keep[0] = true;
  keep[projected.length - 1] = true;
  const stack: Array<[number, number]> = [[0, projected.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop() as [number, number];
    let maxDistance = -1;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const [x1, y1] = projected[first];
      const [x2, y2] = projected[last];
      const [x, y] = projected[i];
      const cross = Math.abs((x2 - x1) * (y - y1) - (x - x1) * (y2 - y1));
      const distance = (cross * cross) / (Math.hypot(x2 - x1, y2 - y1) || 1e-9);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }
    if (index >= 0 && maxDistance > tolerance * tolerance) {
      keep[index] = true;
      stack.push([first, index], [index, last]);
    }
  }
  const simplified = projected.filter((_, i) => keep[i]).map(([x, y]) => [x / scale, y / 111_320] as [number, number]);
  return dedupeConsecutive(simplified);
}

// ---------------------------------------------------------------------------
// MVT decoding
// ---------------------------------------------------------------------------

type PbfReaderCtor = new (buffer: Uint8Array) => { pos: number; length: number };

let decoderModules: Promise<{ PMTiles: new (source: unknown) => any; VectorTile: new (pbf: unknown) => any; PbfReader: PbfReaderCtor; FetchSource: FetchSourceCtor }> | null = null;

/** Lazily load the decoder modules so the client bundle never includes them. */
function loadDecoder() {
  if (!decoderModules) {
    decoderModules = (async () => {
      const [pmtilesModule, vectorTileModule, pbfModule] = await Promise.all([
        import("pmtiles"),
        import("@mapbox/vector-tile"),
        import("pbf"),
      ]);
      const pbf = (pbfModule as unknown as { PbfReader: PbfReaderCtor }).PbfReader;
      return {
        PMTiles: (pmtilesModule as unknown as { PMTiles: new (source: unknown) => any }).PMTiles,
        VectorTile: (vectorTileModule as unknown as { VectorTile: new (pbf: unknown) => any }).VectorTile,
        PbfReader: pbf,
        FetchSource: (pmtilesModule as unknown as { FetchSource: FetchSourceCtor }).FetchSource,
      };
    })();
  }
  return decoderModules;
}

interface TileReader {
  getZxy(zoom: number, x: number, y: number): Promise<{ data: ArrayBuffer | Uint8Array } | null>;
}

type FetchSourceCtor = new (url: string) => {
  getBytes: (offset: number, length: number, signal?: AbortSignal, etag?: string) => Promise<Uint8Array>;
  getKey: () => string;
};

const readerCache = new Map<string, Promise<TileReader>>();

function readerFor(url: string, signal?: AbortSignal): Promise<TileReader> {
  const cached = readerCache.get(url);
  if (cached) return cached;
  const promise = loadDecoder().then(({ PMTiles, FetchSource }) => {
    const source = new FetchSource(url);
    const originalGetBytes = source.getBytes.bind(source);
    (source as unknown as { getBytes: (offset: number, length: number, signal?: AbortSignal, etag?: string) => Promise<Uint8Array> }).getBytes = (
      offset: number,
      length: number,
      requestSignal?: AbortSignal,
      etag?: string,
    ) => {
      const merged = requestSignal && signal ? AbortSignal.any([requestSignal, signal]) : requestSignal ?? signal;
      return originalGetBytes(offset, length, merged, etag);
    };
    return new PMTiles(source) as unknown as TileReader;
  });
  readerCache.set(url, promise);
  return promise;
}

function decodeLayer(reader: TileReader, url: string, zoom: number, x: number, y: number): Promise<DecodedLayer[]> {
  return reader.getZxy(zoom, x, y).then((tile) => {
    if (!tile) return [];
    return loadDecoder().then(({ VectorTile, PbfReader }) => {
      const bytes = tile.data instanceof Uint8Array ? tile.data : new Uint8Array(tile.data);
      const pbf = new PbfReader(bytes);
      const parsed = new VectorTile(pbf);
      return Object.entries(parsed.layers as Record<string, any>).map(([name, layer]) => {
        const features: DecodedFeature[] = [];
        for (let i = 0; i < layer.length; i += 1) {
          const feature = layer.feature(i);
          const geometry = feature.loadGeometry();
          features.push({
            properties: feature.properties ?? {},
            type: feature.type,
            lines: geometry.map((line: Array<{ x: number; y: number }>) => line.map((point) => [point.x, point.y] as [number, number])),
          });
        }
        return { name, features };
      });
    });
  });
}

/** Decode one Overture MVT tile (used by tests and by diagnostics). */
export async function decodeOvertureTile(url: string, zoom: number, x: number, y: number, signal?: AbortSignal): Promise<DecodedLayer[]> {
  return decodeLayer(await readerFor(url, signal), url, zoom, x, y);
}

// ---------------------------------------------------------------------------
// Release resolution
// ---------------------------------------------------------------------------

const releaseCache = new Map<string, { at: number; release: string }>();

/** Resolve the newest Overture release from the public STAC catalog. */
export async function resolveOvertureRelease(signal?: AbortSignal): Promise<string> {
  const cached = releaseCache.get("latest");
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.release;
  try {
    const response = await fetch(OVERTURE_STAC_URL, {
      headers: { Accept: "application/json" },
      signal: signal ?? AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const catalog = (await response.json()) as { links?: Array<{ rel?: string; href?: string }> };
    const children = (catalog.links ?? []).filter((link) => link.rel === "child" && link.href);
    const newest = children.map((link) => link.href).sort().at(-1) ?? "";
    const match = newest.match(/(\d{4}-\d{2}-\d{2}\.\d+)/);
    const release = match?.[1] ?? OVERTURE_FALLBACK_RELEASE;
    releaseCache.set("latest", { at: Date.now(), release });
    return release;
  } catch {
    // The catalog is an optimisation (it tells us which release to read); a failure
    // must not prevent the pinned fallback release from being queried.
    return OVERTURE_FALLBACK_RELEASE;
  }
}

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------

const ROAD_WIDTH_M: Record<RoadClass, number> = { main: 14, secondary: 10, residential: 8 };

function classifyRoad(properties: Record<string, string | number | boolean>): RoadClass {
  const raw = String(properties.highway ?? properties.class ?? properties["@class"] ?? "").toLowerCase();
  if (raw === "motorway" || raw === "trunk" || raw === "primary") return "main";
  if (raw === "secondary" || raw === "tertiary") return "secondary";
  return "residential";
}

function waterKind(raw: string): GeoWater["kind"] {
  switch (raw.toLowerCase()) {
    case "river":
    case "stream":
      return "river";
    case "lake":
      return "lake";
    case "canal":
      return "canal";
    case "pond":
    case "swimming_pool":
    default:
      return "pond";
  }
}

/** Deterministic, clearly-estimated height for a footprint with no mapped height. */
export function estimateBuildingHeightM(areaM2: number): number {
  const clamped = Math.min(400, Math.max(30, areaM2));
  return Math.round((3 + Math.sqrt(clamped) * 0.9) * 10) / 10;
}

function mappedHeight(properties: Record<string, string | number | boolean>): number | null {
  for (const key of ["height", "min_height", "levels"]) {
    const raw = properties[key];
    if (raw === undefined || raw === null || raw === "") continue;
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0 || value > 200) continue;
    if (key === "levels") return Math.round(value * 3.5 * 10) / 10;
    return Math.round(value * 10) / 10;
  }
  return null;
}

function buildingFromRing(
  id: string,
  ring: Array<[number, number]>,
  properties: Record<string, string | number | boolean>,
): GeoBuilding | null {
  const simplified = simplifyRing(ring);
  if (simplified.length < 3) return null;
  const areaM2 = ringAreaM2(simplified);
  if (!Number.isFinite(areaM2) || areaM2 < OVERTURE_MIN_FOOTPRINT_M2) return null;
  const mapped = mappedHeight(properties);
  return {
    id,
    ring: simplified,
    heightM: mapped ?? estimateBuildingHeightM(areaM2),
    levels: mapped ? Math.max(1, Math.round((mapped / 3.5) * 10) / 10) : null,
    footprintAreaM2: Math.round(areaM2 * 10) / 10,
    heightSource: mapped ? "mapped" : "estimated",
    geometrySource: typeof properties["@geometry_source"] === "string" ? String(properties["@geometry_source"]) : null,
  };
}

interface AdjacencyEntry {
  segmentIndex: number;
  otherPoint: [number, number];
}

/** Stitch touching road segments into longer polylines so the renderer draws few lines. */
export function mergePolylineChains(segments: Array<Array<[number, number]>>): Array<Array<[number, number]>> {
  const key = (point: [number, number]) => `${point[0].toFixed(6)},${point[1].toFixed(6)}`;
  const adjacency = new Map<string, AdjacencyEntry[]>();
  const push = (node: string, entry: AdjacencyEntry) => {
    const list = adjacency.get(node);
    if (list) list.push(entry);
    else adjacency.set(node, [entry]);
  };
  segments.forEach((segment, segmentIndex) => {
    for (let i = 0; i < segment.length - 1; i += 1) {
      const a = segment[i];
      const b = segment[i + 1];
      push(key(a), { segmentIndex, otherPoint: b });
      push(key(b), { segmentIndex, otherPoint: a });
    }
  });

  const used = new Set<number>();
  const chains: Array<Array<[number, number]>> = [];
  for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
    if (used.has(segmentIndex)) continue;
    const segment = segments[segmentIndex];
    if (segment.length < 2) continue;
    used.add(segmentIndex);
    const chain: Array<[number, number]> = [segment[0], segment[segment.length - 1]];
    // Walk forward from the tail, then backward from the head, so chains grow in both
    // directions instead of stopping at the first junction.
    let guard = 0;
    let current = chain[chain.length - 1];
    while (guard < 2_000) {
      guard += 1;
      const entry = (adjacency.get(key(current)) ?? []).find((candidate) => !used.has(candidate.segmentIndex));
      if (!entry) break;
      used.add(entry.segmentIndex);
      chain.push(entry.otherPoint);
      current = entry.otherPoint;
    }
    guard = 0;
    let head = chain[0];
    while (guard < 2_000) {
      guard += 1;
      const entry = (adjacency.get(key(head)) ?? []).find((candidate) => !used.has(candidate.segmentIndex));
      if (!entry) break;
      used.add(entry.segmentIndex);
      chain.unshift(entry.otherPoint);
      head = entry.otherPoint;
    }
    const cleaned = dedupeConsecutive(chain);
    if (cleaned.length > 1) chains.push(cleaned.slice(0, 1_200));
  }
  return chains;
}

function summarizeLandCover(
  features: DecodedFeature[],
  bboxAreaM2: number,
  bbox: OvertureBbox,
): OvertureLandCover | null {
  const weights: Record<string, number> = { urban: 0, forest: 0, wetland: 0, crop: 0, barren: 0, shrub: 0 };
  let unclassifiedArea = 0;
  for (const feature of features) {
    const subtype = String(feature.properties.subtype ?? "").toLowerCase();
    const ring = feature.lines[0];
    if (!ring || ring.length < 3) continue;
    const clipped = clipRingToBbox(ring, bbox);
    const area = ringAreaM2(clipped);
    if (clipped.length < 3 || !Number.isFinite(area) || area <= 0) continue;
    if (subtype in weights) weights[subtype] += area;
    else unclassifiedArea += area;
  }
  if (bboxAreaM2 <= 0) return null;
  const pct = (value: number) => Math.min(100, Math.round((value / bboxAreaM2) * 1000) / 10);
  return {
    urbanPct: pct(weights.urban),
    forestPct: pct(weights.forest),
    wetlandPct: pct(weights.wetland),
    cropPct: pct(weights.crop),
    barrenPct: pct(weights.barren),
    shrubPct: pct(weights.shrub),
    unclassifiedPct: pct(unclassifiedArea),
  };
}

// ---------------------------------------------------------------------------
// Layer → model conversion (exported for deterministic tests)
// ---------------------------------------------------------------------------

export interface BuildingsFromLayer {
  buildings: GeoBuilding[];
  dropped: number;
  ignoredParts: number;
}

/** Convert a decoded `building` layer into normalised footprints, clipped to the box. */
export function buildingsFromLayer(
  layer: DecodedLayer | null,
  bbox: OvertureBbox,
  release: string,
  tileX = 0,
  tileY = 0,
  startIndex = 0,
  maxBuildings = OVERTURE_MAX_BUILDINGS,
): BuildingsFromLayer {
  const buildings: GeoBuilding[] = [];
  let dropped = 0;
  let ignoredParts = 0;
  if (!layer) return { buildings, dropped, ignoredParts };
  for (let i = 0; i < layer.features.length; i += 1) {
    if (buildings.length >= maxBuildings) break;
    const feature = layer.features[i];
    if (layer.name === "building_part") {
      ignoredParts += 1;
      continue;
    }
    const ring = feature.lines[0];
    if (!ring || ring.length < 3) {
      dropped += 1;
      continue;
    }
    const lonLatRing = ring.map(([px, py]) => tilePixelToLonLat(OVERTURE_ZOOM, tileX, tileY, px, py));
    const clipped = clipRingToBbox(lonLatRing, bbox);
    if (clipped.length < 3) {
      dropped += 1;
      continue;
    }
    const building = buildingFromRing(`obt-${release}-${tileX}-${tileY}-${startIndex}-${buildings.length}`, clipped, feature.properties);
    if (building) buildings.push(building);
    else dropped += 1;
  }
  return { buildings, dropped, ignoredParts };
}

export interface RoadsFromLayer {
  roads: GeoRoad[];
  segments: number;
  truncated: boolean;
}

/** Convert a decoded `segment` layer into stitched road polylines. */
export function roadsFromLayer(layer: DecodedLayer | null, bbox: OvertureBbox, tileX = 0, tileY = 0, maxRoads = OVERTURE_MAX_ROADS): RoadsFromLayer {
  if (!layer) return { roads: [], segments: 0, truncated: false };
  const segments: Array<Array<[number, number]>> = [];
  for (const feature of layer.features) {
    const line = feature.lines[0];
    if (!line || line.length < 2) continue;
    const lonLat = line.map(([px, py]) => tilePixelToLonLat(OVERTURE_ZOOM, tileX, tileY, px, py));
    if (!lonLat.some(([lon, lat]) => lon >= bbox.minLon && lon <= bbox.maxLon && lat >= bbox.minLat && lat <= bbox.maxLat)) continue;
    segments.push(lonLat);
    if (segments.length >= maxRoads * 2) break;
  }
  const roads: GeoRoad[] = [];
  for (const chain of mergePolylineChains(segments)) {
    if (roads.length >= maxRoads) break;
    if (chain.length < 2) continue;
    const simplified = simplifyRing(chain, 2.5);
    if (simplified.length < 2) continue;
    roads.push({ id: `obt-road-${roads.length}`, points: simplified, class: "residential", widthM: ROAD_WIDTH_M.residential });
  }
  return { roads, segments: segments.length, truncated: roads.length >= maxRoads };
}

export interface WatersFromLayer {
  waters: GeoWater[];
  dropped: number;
}

/** Convert a decoded `water` layer into normalised water polygons. */
export function watersFromLayer(layer: DecodedLayer | null, bbox: OvertureBbox, tileX = 0, tileY = 0, maxWaters = OVERTURE_MAX_WATERS): WatersFromLayer {
  const waters: GeoWater[] = [];
  let dropped = 0;
  if (!layer) return { waters, dropped };
  for (const feature of layer.features) {
    if (waters.length >= maxWaters) break;
    const ring = feature.lines[0];
    if (!ring || ring.length < 3) {
      dropped += 1;
      continue;
    }
    const lonLatRing = ring.map(([px, py]) => tilePixelToLonLat(OVERTURE_ZOOM, tileX, tileY, px, py));
    const clipped = clipRingToBbox(lonLatRing, bbox);
    const area = ringAreaM2(clipped);
    if (clipped.length < 3 || !Number.isFinite(area) || area < OVERTURE_MIN_WATER_M2) {
      dropped += 1;
      continue;
    }
    const rawClass = String(feature.properties.class ?? feature.properties.subtype ?? "water");
    waters.push({ id: `obt-water-${waters.length}`, ring: simplifyRing(clipped, 1.5), kind: waterKind(rawClass) });
  }
  return { waters, dropped };
}

// ---------------------------------------------------------------------------
// Public fetch
// ---------------------------------------------------------------------------

const datasetCache = new Map<string, { at: number; value: OvertureFeatureSet }>();

function bboxKey(bbox: OvertureBbox): string {
  return `${bbox.minLat.toFixed(5)},${bbox.minLon.toFixed(5)},${bbox.maxLat.toFixed(5)},${bbox.maxLon.toFixed(5)}`;
}

/** Clear the in-memory release/dataset caches (tests and explicit refreshes). */
export function clearOvertureCache(): void {
  datasetCache.clear();
  releaseCache.clear();
  readerCache.clear();
}

/**
 * Fetch real building footprints, road segments and water polygons for one bounded area.
 * Only the tiles intersecting the box are read; the result is cached for ten minutes.
 */
export async function fetchOvertureFeatures(request: OvertureRequest): Promise<OvertureFeatureSet> {
  const bbox = request.bbox;
  const release = request.release ?? (await resolveOvertureRelease(request.signal));
  const cacheKey = `${release}|${OVERTURE_ZOOM}|${bboxKey(bbox)}`;
  const cached = datasetCache.get(cacheKey);
  if (cached && Date.now() - cached.at < OVERTURE_CACHE_TTL_MS) return cached.value;

  const tiles = tilesForBbox(bbox, OVERTURE_ZOOM);
  const buildingsUrl = `${OVERTURE_TILES_BASE_URL}/${release}/buildings.pmtiles`;
  const transportationUrl = `${OVERTURE_TILES_BASE_URL}/${release}/transportation.pmtiles`;
  const baseUrl = `${OVERTURE_TILES_BASE_URL}/${release}/base.pmtiles`;

  const buildings: GeoBuilding[] = [];
  const roadList: GeoRoad[] = [];
  const waters: GeoWater[] = [];
  const landCoverFeatures: DecodedFeature[] = [];
  const notes: string[] = [];
  let featuresDropped = 0;
  let tilesRead = 0;
  let truncated = false;
  let ignoredParts = 0;

  for (const tile of tiles) {
    if (request.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const buildingLayers = await decodeLayer(await readerFor(buildingsUrl, request.signal), buildingsUrl, OVERTURE_ZOOM, tile.x, tile.y);
    tilesRead += 1;
    const buildingLayer = buildingLayers.find((layer) => layer.name === "building") ?? null;
    if (buildingLayer) {
      const converted = buildingsFromLayer(buildingLayer, bbox, release, tile.x, tile.y, 0, request.maxBuildings ?? OVERTURE_MAX_BUILDINGS);
      buildings.push(...converted.buildings);
      featuresDropped += converted.dropped;
      ignoredParts += converted.ignoredParts;
      if (converted.buildings.length >= (request.maxBuildings ?? OVERTURE_MAX_BUILDINGS)) truncated = true;
    }
  }

  // Roads: transportation segments, stitched into longer polylines.
  for (const tile of tiles) {
    const transportationLayers = await decodeLayer(await readerFor(transportationUrl, request.signal), transportationUrl, OVERTURE_ZOOM, tile.x, tile.y);
    const transportationLayer = transportationLayers.find((layer) => layer.name === "segment") ?? null;
    if (!transportationLayer) continue;
    const convertedRoads = roadsFromLayer(transportationLayer, bbox, tile.x, tile.y, request.maxRoads ?? OVERTURE_MAX_ROADS);
    roadList.push(...convertedRoads.roads);
    if (convertedRoads.truncated) truncated = true;
  }

  // Water bodies and land-cover summaries come from the base theme. They are read for
  // every intersecting tile (not just the first), otherwise a river crossing the box
  // boundary would disappear.
  for (const tile of tiles) {
    const [waterLayer, landCoverLayer] = await Promise.all([
      decodeLayer(await readerFor(baseUrl, request.signal), baseUrl, OVERTURE_ZOOM, tile.x, tile.y).then((layers) => layers.find((layer) => layer.name === "water") ?? null),
      decodeLayer(await readerFor(baseUrl, request.signal), baseUrl, OVERTURE_ZOOM, tile.x, tile.y).then((layers) => layers.find((layer) => layer.name === "land_cover") ?? null),
    ]);
    if (waterLayer) {
      const convertedWaters = watersFromLayer(waterLayer, bbox, tile.x, tile.y, request.maxWaters ?? OVERTURE_MAX_WATERS);
      waters.push(...convertedWaters.waters);
      if (convertedWaters.waters.length >= (request.maxWaters ?? OVERTURE_MAX_WATERS)) truncated = true;
    }
    if (landCoverLayer) {
      for (const feature of landCoverLayer.features) {
        const ring = feature.lines[0];
        if (!ring || ring.length < 3) continue;
        const lonLatRing = ring.map(([px, py]) => tilePixelToLonLat(OVERTURE_ZOOM, tile.x, tile.y, px, py));
        landCoverFeatures.push({ properties: feature.properties, type: feature.type, lines: [lonLatRing] });
      }
    }
  }

  const bboxAreaM2 =
    (bbox.maxLat - bbox.minLat) * 111_320 * Math.abs((bbox.maxLon - bbox.minLon) * 111_320 * Math.cos((((bbox.minLat + bbox.maxLat) / 2) * Math.PI) / 180));

  const roads = roadList.slice(0, request.maxRoads ?? OVERTURE_MAX_ROADS).map((road, index) => ({
    ...road,
    id: `obt-road-${index}`,
  }));
  if (roadList.length > roads.length) truncated = true;

  if (ignoredParts > 0) notes.push(`${ignoredParts} building-part fragments were ignored; they are pieces of multi-part buildings already represented in the main building layer.`);
  if (roadList.length === 0) notes.push("No road segments were returned for this area in the Overture transportation theme.");
  if (waters.length === 0) notes.push("No water polygons were returned for this area in the Overture base theme.");

  const result: OvertureFeatureSet = {
    buildings,
    roads,
    waters,
    landCover: summarizeLandCover(landCoverFeatures, bboxAreaM2, bbox),
    release,
    attribution: OVERTURE_ATTRIBUTION,
    counts: {
      buildings: buildings.length,
      roads: roads.length,
      waters: waters.length,
      landCoverCells: landCoverFeatures.length,
      tilesRead,
      featuresDropped,
    },
    truncated,
    notes,
  };
  datasetCache.set(cacheKey, { at: Date.now(), value: result });
  return result;
}