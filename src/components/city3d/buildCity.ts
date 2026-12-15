// Procedural, deterministic geometry for the representative 3D city. Pure TypeScript (no React,
// no Three.js objects) so it can be unit-tested and reused. All geometry is generated from the zone
// model and a seeded PRNG: no external 3D assets are downloaded.
//
// Scale: 1 scene unit = 20 m. Zone = 60 × 60 units (1.2 km). Blocks = 10 × 10 units (200 m).
// Vertical relief is exaggerated ×6 for legibility; water depth is scaled separately and labelled.

import type { CityModel, RoadClass } from "@/lib/types";
import { hashSeed, mulberry32, ZONE_WORLD_UNITS } from "@/lib/simulation/zones";
import { classifyRoadAccess } from "@/lib/risk";

export const METRES_PER_UNIT = 20;
export const FLOOR_UNITS = 3.2 / METRES_PER_UNIT;
export const RELIEF_EXAGGERATION = 6;
/** Visual water-depth scale. The true simulated depth is always shown separately in the UI. */
export const DEPTH_VISUAL_EXAGGERATION = 10;
export const WORLD_HALF = 150;
export const BLOCK = 10;
export const ARTERIAL_LINES = [-90, 0, 90] as const;

export type BuildingKind = "house" | "apartment" | "office" | "skyscraper" | "mall" | "hospital" | "school" | "public" | "parking";
export type RoofKind = "flat" | "pitched" | "dome" | "tank";

interface KindConfig {
  label: string;
  color: string;
  floors: [number, number];
  width: [number, number];
  depth: [number, number];
  tank: number;
  solar: number;
  ac: number;
  balcony: number;
  roofs: RoofKind[];
  description: string;
}

export const KIND_CONFIG: Record<BuildingKind, KindConfig> = {
  house: {
    label: "Residential house",
    color: "#e7d3bd",
    floors: [1, 2],
    width: [2, 2.9],
    depth: [2, 2.9],
    tank: 0.55,
    solar: 0.35,
    ac: 0.3,
    balcony: 0.1,
    roofs: ["pitched", "pitched", "flat", "tank"],
    description: "Low-rise individual house with a pitched roof or rooftop water tank.",
  },
  apartment: {
    label: "Multi-storey apartment",
    color: "#d8d1c4",
    floors: [4, 9],
    width: [2.8, 3.9],
    depth: [2.8, 3.9],
    tank: 0.8,
    solar: 0.25,
    ac: 0.6,
    balcony: 0.9,
    roofs: ["flat", "flat", "tank"],
    description: "Residential block with balconies and rooftop tanks.",
  },
  office: {
    label: "Commercial office",
    color: "#9bb0c6",
    floors: [7, 16],
    width: [3.1, 4.2],
    depth: [3.1, 4.2],
    tank: 0.4,
    solar: 0.3,
    ac: 0.9,
    balcony: 0,
    roofs: ["flat", "flat"],
    description: "Commercial office with rooftop plant and AC units.",
  },
  skyscraper: {
    label: "Glass skyscraper",
    color: "#5b8fb9",
    floors: [22, 40],
    width: [2.7, 3.5],
    depth: [2.7, 3.5],
    tank: 0.9,
    solar: 0,
    ac: 0.9,
    balcony: 0,
    roofs: ["flat", "dome"],
    description: "High-rise glass facade tower with a stepped crown.",
  },
  mall: {
    label: "Shopping complex",
    color: "#f1efe9",
    floors: [2, 3],
    width: [5, 6.4],
    depth: [5, 6.4],
    tank: 0.3,
    solar: 0.5,
    ac: 1,
    balcony: 0,
    roofs: ["flat"],
    description: "Large-footprint retail complex with rooftop solar array.",
  },
  hospital: {
    label: "Hospital",
    color: "#eef4f7",
    floors: [5, 8],
    width: [4.5, 6.2],
    depth: [4.5, 6.2],
    tank: 0.9,
    solar: 0.3,
    ac: 1,
    balcony: 0,
    roofs: ["flat"],
    description: "Hospital block (representative; not a verified facility).",
  },
  school: {
    label: "School",
    color: "#e8c36a",
    floors: [2, 3],
    width: [3.8, 5.2],
    depth: [3.2, 4.6],
    tank: 0.6,
    solar: 0.6,
    ac: 0.2,
    balcony: 0,
    roofs: ["pitched", "flat"],
    description: "School building (representative; not a verified facility).",
  },
  public: {
    label: "Public infrastructure",
    color: "#b8b3a7",
    floors: [2, 4],
    width: [3.2, 4.6],
    depth: [3.2, 4.6],
    tank: 0.2,
    solar: 0.2,
    ac: 0.4,
    balcony: 0,
    roofs: ["dome", "flat", "pitched"],
    description: "Civic or utility building with a civic roof form.",
  },
  parking: {
    label: "Parking structure",
    color: "#7d8796",
    floors: [4, 6],
    width: [4.2, 6.0],
    depth: [4.2, 6.0],
    tank: 0,
    solar: 0.4,
    ac: 0,
    balcony: 0,
    roofs: ["flat"],
    description: "Open-deck multi-level parking structure.",
  },
};

export const BUILDING_KINDS = Object.keys(KIND_CONFIG) as BuildingKind[];

export interface BuildingPart {
  ox: number;
  oy: number;
  oz: number;
  w: number;
  h: number;
  d: number;
}

export interface BuildingSpec {
  index: number;
  zoneIndex: number;
  kind: BuildingKind;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  baseY: number;
  floors: number;
  color: string;
  hasTank: boolean;
  hasSolar: boolean;
  hasAC: boolean;
  hasBalcony: boolean;
  roof: RoofKind;
  /** extra volumes: L-shaped wings, podiums and stepped tower crowns */
  parts: BuildingPart[];
}

export interface InstanceItem {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx?: number;
  ry?: number;
  color?: string;
}

export interface RoadSegment {
  index: number;
  zoneIndex: number;
  x: number;
  z: number;
  len: number;
  horizontal: boolean;
  width: number;
  cls: RoadClass;
  arterial: boolean;
}

export interface TreeSpec {
  x: number;
  y: number;
  z: number;
  trunkH: number;
  crownR: number;
  tint: string;
}

export interface VehicleSpec {
  axis: "x" | "z";
  fixed: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  color: string;
}

export interface PondSpec {
  zoneIndex: number;
  x: number;
  y: number;
  z: number;
  r: number;
  kind: "lake" | "pond";
}

export interface CityGeometry {
  heightAt: (x: number, z: number) => number;
  greenAt: (x: number, z: number) => number;
  zoneIndexAt: (x: number, z: number) => number;
  zoneCenters: Array<{ x: number; y: number; z: number }>;
  basinZoneIndex: number;
  buildings: BuildingSpec[];
  buildingParts: InstanceItem[];
  roofs: Array<{ x: number; y: number; z: number; w: number; d: number; h: number; color: string; kind: RoofKind }>;
  tanks: InstanceItem[];
  acUnits: InstanceItem[];
  solar: InstanceItem[];
  balconies: InstanceItem[];
  entrances: InstanceItem[];
  roads: RoadSegment[];
  roadItems: InstanceItem[];
  footpaths: InstanceItem[];
  laneMarks: InstanceItem[];
  zebra: InstanceItem[];
  signals: InstanceItem[];
  streetlights: InstanceItem[];
  busStops: InstanceItem[];
  parked: InstanceItem[];
  bridgeDecks: InstanceItem[];
  pillars: InstanceItem[];
  bridgeRails: InstanceItem[];
  parkTiles: InstanceItem[];
  parkPaths: InstanceItem[];
  trees: TreeSpec[];
  ponds: PondSpec[];
  lakeBanks: InstanceItem[];
  channels: InstanceItem[];
  channelBanks: InstanceItem[];
  vehicles: VehicleSpec[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function zoneIndexAtWorld(x: number, z: number): number {
  const c = clamp(Math.floor((x + WORLD_HALF) / ZONE_WORLD_UNITS), 0, 4);
  const r = clamp(Math.floor((z + WORLD_HALF) / ZONE_WORLD_UNITS), 0, 4);
  return r * 5 + c;
}

export function buildCityGeometry(city: CityModel): CityGeometry {
  const n = city.zones.length;
  const meanElev = city.zones.reduce((s, z) => s + z.elevationM, 0) / n;
  const heightGrid = city.zones.map((z) => ((z.elevationM - meanElev) / METRES_PER_UNIT) * RELIEF_EXAGGERATION);
  const greenGrid = city.zones.map((z) => z.greenCoverage);

  const bilinear = (grid: number[], x: number, z: number): number => {
    const u = clamp(x / ZONE_WORLD_UNITS + 2, 0, 3.9999);
    const v = clamp(z / ZONE_WORLD_UNITS + 2, 0, 3.9999);
    const c0 = Math.floor(u);
    const r0 = Math.floor(v);
    const tu = u - c0;
    const tv = v - r0;
    const g = (r: number, c: number) => grid[r * 5 + c];
    return lerp(lerp(g(r0, c0), g(r0, c0 + 1), tu), lerp(g(r0 + 1, c0), g(r0 + 1, c0 + 1), tu), tv);
  };
  const heightAt = (x: number, z: number) => bilinear(heightGrid, x, z);
  const greenAt = (x: number, z: number) => bilinear(greenGrid, x, z);

  const zoneCenters = city.zones.map((z) => ({ x: z.x, z: z.z, y: heightAt(z.x, z.z) }));
  const basinZoneIndex = city.zones.reduce((best, z, i) => (z.elevationM < city.zones[best].elevationM ? i : best), 0);
  const basin = city.zones[basinZoneIndex];
  const seed = hashSeed(city.id);

  const buildings: BuildingSpec[] = [];
  const buildingParts: InstanceItem[] = [];
  const roofs: CityGeometry["roofs"] = [];
  const tanks: InstanceItem[] = [];
  const acUnits: InstanceItem[] = [];
  const solar: InstanceItem[] = [];
  const balconies: InstanceItem[] = [];
  const entrances: InstanceItem[] = [];
  const trees: TreeSpec[] = [];
  const parkTiles: InstanceItem[] = [];
  const parkPaths: InstanceItem[] = [];
  const landscape = ["#2f7d4a", "#3d8b52", "#357a46", "#4b9b5e", "#2c6f43"];

  const placeBuilding = (
    rng: () => number,
    kind: BuildingKind,
    zoneIndex: number,
    cx: number,
    cz: number,
    slot: 0 | 1 | 2,
  ) => {
    const cfg = KIND_CONFIG[kind];
    const maxW = slot === 0 ? 7.0 : 3.4;
    const offX = slot === 0 ? 0 : slot === 1 ? -1.95 : 1.95;
    const w = Math.min(maxW, lerp(cfg.width[0], cfg.width[1], rng()));
    const d = Math.min(7.0, lerp(cfg.depth[0], cfg.depth[1], rng()));
    const x = cx + offX;
    const z = cz + (rng() - 0.5) * 0.5;
    const floors = cfg.floors[0] + Math.floor(rng() * (cfg.floors[1] - cfg.floors[0] + 1));
    const h = floors * FLOOR_UNITS;
    const baseY = heightAt(x, z);
    const roofY = baseY + h;
    const colorJitter = 0.97 + rng() * 0.06;
    const color = cfg.color;
    const hasTank = rng() < cfg.tank;
    const hasSolar = rng() < cfg.solar;
    const hasAC = rng() < cfg.ac;
    const hasBalcony = rng() < cfg.balcony;
    const roof = cfg.roofs[Math.floor(rng() * cfg.roofs.length)];
    const index = buildings.length;
    const parts: BuildingPart[] = [];

    // Podium for large civic / retail footprints
    if ((kind === "hospital" || kind === "mall" || kind === "public") && rng() < 0.7) {
      parts.push({ ox: 0, oy: 0, oz: 0, w: w * 1.16, h: FLOOR_UNITS * 0.9, d: d * 1.16 });
    }
    // Stepped crown on towers
    if ((kind === "skyscraper" || kind === "office") && rng() < 0.65) {
      const tierH = h * (0.1 + rng() * 0.1);
      parts.push({ ox: 0, oy: h - tierH / 2 + 0.0001, oz: 0, w: w * 0.72, h: tierH, d: d * 0.72 });
    }
    // L-shaped wing
    if (rng() < 0.28) {
      const wingW = w * (0.42 + rng() * 0.2);
      const wingD = d * (0.55 + rng() * 0.3);
      const dir = rng() < 0.5 ? -1 : 1;
      parts.push({ ox: (dir * (w + wingW)) / 2, oy: 0, oz: d * 0.2, w: wingW, h: h * (0.6 + rng() * 0.35), d: wingD });
    }

    buildings.push({
      index,
      zoneIndex,
      kind,
      x,
      z,
      w,
      d,
      h,
      baseY,
      floors,
      color,
      hasTank,
      hasSolar,
      hasAC,
      hasBalcony,
      roof,
      parts,
    });
    parts.forEach((p) => {
      buildingParts.push({ x: x + p.ox, y: baseY + p.oy + p.h / 2, z: z + p.oz, sx: p.w, sy: p.h, sz: p.d, color });
    });

    if (roof === "pitched" || roof === "dome" || roof === "tank") {
      roofs.push({
        x,
        y: roofY,
        z,
        w,
        d,
        h: roof === "pitched" ? 0.7 + rng() * 0.5 : roof === "dome" ? 0.9 + rng() * 0.4 : 0.28,
        color: kind === "house" ? "#a9542f" : kind === "school" ? "#b45309" : "#8f6b4a",
        kind: roof,
      });
    }
    if (hasTank) tanks.push({ x: x + w * 0.24, y: roofY + 0.34, z: z - d * 0.18, sx: 0.2, sy: 0.5, sz: 0.2, color: "#94a3b8" });
    if (hasAC) {
      const count = rng() < 0.5 ? 1 : 2;
      for (let a = 0; a < count; a++) {
        acUnits.push({ x: x - w * 0.22 + a * 0.55, y: roofY + 0.09, z: z + d * 0.2, sx: 0.28, sy: 0.16, sz: 0.24, color: "#cbd5e1" });
      }
    }
    if (hasSolar) solar.push({ x, y: roofY + 0.14, z, sx: w * 0.62, sy: 0.03, sz: d * 0.4, rx: -0.5, color: "#1e3a8a" });
    if (hasBalcony && (kind === "apartment" || kind === "office")) {
      const rows = Math.min(6, Math.max(2, Math.floor(floors / 2)));
      for (let b = 1; b <= rows; b++) {
        balconies.push({
          x,
          y: baseY + (h * b) / (rows + 1),
          z: z + d / 2 + 0.11,
          sx: w * 0.86,
          sy: 0.045,
          sz: 0.22,
          color: "#e2e8f0",
        });
      }
    }
    entrances.push({ x, y: baseY + 0.13, z: z + d / 2 + 0.03, sx: 0.6, sy: 0.26, sz: 0.05, color: "#111c2b" });
  };

  // --- Blocks: park, special building, ordinary lots, or empty plot ---
  const blockCount = (WORLD_HALF * 2) / BLOCK;
  for (let bz = 0; bz < blockCount; bz++) {
    for (let bx = 0; bx < blockCount; bx++) {
      const cx = -WORLD_HALF + BLOCK / 2 + bx * BLOCK;
      const cz = -WORLD_HALF + BLOCK / 2 + bz * BLOCK;
      const zoneIndex = zoneIndexAtWorld(cx, cz);
      const zone = city.zones[zoneIndex];
      const rng = mulberry32((seed ^ Math.imul(bx * 131 + bz * 977 + 7, 0x85ebca6b)) >>> 0);

      if (rng() < zone.greenCoverage * 0.95) {
        parkTiles.push({ x: cx, y: heightAt(cx, cz) + 0.03, z: cz, sx: 9.2, sy: 0.05, sz: 9.2, color: landscape[Math.floor(rng() * landscape.length)] });
        parkPaths.push({ x: cx, y: heightAt(cx, cz) + 0.06, z: cz, sx: 9.2, sy: 0.02, sz: 0.7, color: "#c9b58c" });
        parkPaths.push({ x: cx, y: heightAt(cx, cz) + 0.06, z: cz, sx: 0.7, sy: 0.02, sz: 9.2, color: "#c9b58c" });
        const count = 4 + Math.floor(rng() * 5);
        for (let t = 0; t < count; t++) {
          trees.push({
            x: cx + (rng() - 0.5) * 7.4,
            y: heightAt(cx, cz),
            z: cz + (rng() - 0.5) * 7.4,
            trunkH: 0.3 + rng() * 0.35,
            crownR: 0.32 + rng() * 0.32,
            tint: landscape[Math.floor(rng() * landscape.length)],
          });
        }
        continue;
      }

      if (rng() < 0.055) {
        const specials: BuildingKind[] = ["hospital", "school", "public", "parking", "mall"];
        placeBuilding(rng, specials[Math.floor(rng() * specials.length)], zoneIndex, cx, cz, 0);
        continue;
      }

      const central = Math.abs(zone.row - 2) + Math.abs(zone.col - 2) <= 1;
      const lots = rng() < zone.buildingDensity ? (rng() < 0.45 ? 1 : 2) : 0;
      for (let k = 0; k < lots; k++) {
        const pick = rng();
        let kind: BuildingKind;
        if (central && zone.buildingDensity > 0.7) {
          kind = pick < 0.16 ? "skyscraper" : pick < 0.52 ? "office" : "apartment";
        } else if (zone.buildingDensity > 0.78) {
          kind = pick < 0.3 ? "office" : pick < 0.85 ? "apartment" : "house";
        } else {
          kind = pick < 0.46 ? "house" : pick < 0.84 ? "apartment" : "office";
        }
        placeBuilding(rng, kind, zoneIndex, cx, cz, lots === 1 ? 0 : k === 0 ? 1 : 2);
      }

      if (rng() < 0.4 + zone.greenCoverage * 0.5) {
        trees.push({
          x: cx + 4.2,
          y: heightAt(cx, cz),
          z: cz + 4.2,
          trunkH: 0.3 + rng() * 0.22,
          crownR: 0.28 + rng() * 0.22,
          tint: landscape[Math.floor(rng() * landscape.length)],
        });
      }
      if (rng() < 0.25) {
        trees.push({ x: cx - 4.2, y: heightAt(cx, cz), z: cz - 4.2, trunkH: 0.28 + rng() * 0.2, crownR: 0.26 + rng() * 0.2, tint: landscape[Math.floor(rng() * landscape.length)] });
      }
    }
  }

  // --- Street network: lines every 10 units, arterials at ±90 and 0 ---
  const roads: RoadSegment[] = [];
  const roadItems: InstanceItem[] = [];
  const footpaths: InstanceItem[] = [];
  const laneMarks: InstanceItem[] = [];
  const zebra: InstanceItem[] = [];
  const signals: InstanceItem[] = [];
  const streetlights: InstanceItem[] = [];
  const busStops: InstanceItem[] = [];
  const parked: InstanceItem[] = [];
  const bridgeDecks: InstanceItem[] = [];
  const pillars: InstanceItem[] = [];
  const bridgeRails: InstanceItem[] = [];
  const channels: InstanceItem[] = [];
  const channelBanks: InstanceItem[] = [];
  const vehicles: VehicleSpec[] = [];
  const carPalette = ["#e2e8f0", "#1e293b", "#94a3b8", "#f97316", "#38bdf8", "#fca5a5", "#fde68a"];
  const roadRng = mulberry32((seed ^ 0x51ed270b) >>> 0);

  const isArterial = (v: number) => (ARTERIAL_LINES as readonly number[]).includes(v);
  const lineWidth = (v: number) => (isArterial(v) ? 1.7 : v % 30 === 0 ? 1.05 : 0.62);
  const lineClass = (v: number): RoadClass => (isArterial(v) ? "main" : v % 30 === 0 ? "secondary" : "residential");
  const lines: number[] = [];
  for (let k = 0; k <= (WORLD_HALF * 2) / BLOCK; k++) lines.push(-WORLD_HALF + k * BLOCK);

  for (const line of lines) {
    const width = lineWidth(line);
    for (let j = 0; j < blockCount; j++) {
      const mid = -WORLD_HALF + BLOCK / 2 + j * BLOCK;
      // horizontal segment (along x) at z = line
      {
        const zoneIndex = zoneIndexAtWorld(mid, line + 0.01);
        roads.push({ index: roads.length, zoneIndex, x: mid, z: line, len: BLOCK, horizontal: true, width, cls: lineClass(line), arterial: isArterial(line) });
        roadItems.push({ x: mid, y: heightAt(mid, line) + 0.02, z: line, sx: BLOCK, sy: 0.04, sz: width, color: "#2c3646" });
        const walkY = heightAt(mid, line) + 0.055;
        footpaths.push({ x: mid, y: walkY, z: line + width / 2 + 0.28, sx: BLOCK, sy: 0.06, sz: 0.4, color: "#7c8ea5" });
        footpaths.push({ x: mid, y: walkY, z: line - width / 2 - 0.28, sx: BLOCK, sy: 0.06, sz: 0.4, color: "#7c8ea5" });
        if (!isArterial(line) && roadRng() < 0.16) {
          for (const side of [-1, 1] as const) {
            if (roadRng() < 0.6) {
              parked.push({
                x: mid + (roadRng() - 0.5) * 6,
                y: heightAt(mid, line) + 0.14,
                z: line + side * (width / 2 + 0.32),
                sx: 1.0,
                sy: 0.28,
                sz: 0.45,
                color: carPalette[Math.floor(roadRng() * carPalette.length)],
              });
            }
          }
        }
      }
      // vertical segment (along z) at x = line
      {
        const zoneIndex = zoneIndexAtWorld(line + 0.01, mid);
        roads.push({ index: roads.length, zoneIndex, x: line, z: mid, len: BLOCK, horizontal: false, width, cls: lineClass(line), arterial: isArterial(line) });
        roadItems.push({ x: line, y: heightAt(line, mid) + 0.02, z: mid, sx: width, sy: 0.04, sz: BLOCK, color: "#2c3646" });
        const walkY = heightAt(line, mid) + 0.055;
        footpaths.push({ x: line + width / 2 + 0.28, y: walkY, z: mid, sx: 0.4, sy: 0.06, sz: BLOCK, color: "#7c8ea5" });
        footpaths.push({ x: line - width / 2 - 0.28, y: walkY, z: mid, sx: 0.4, sy: 0.06, sz: BLOCK, color: "#7c8ea5" });
        if (!isArterial(line) && roadRng() < 0.16) {
          for (const side of [-1, 1] as const) {
            if (roadRng() < 0.6) {
              parked.push({
                x: line + side * (width / 2 + 0.32),
                y: heightAt(line, mid) + 0.14,
                z: mid + (roadRng() - 0.5) * 6,
                sx: 0.45,
                sy: 0.28,
                sz: 1.0,
                color: carPalette[Math.floor(roadRng() * carPalette.length)],
              });
            }
          }
        }
      }
    }
  }

  // Lane markings on every road, streetlights and bus stops along arterials
  for (const line of lines) {
    const arterial = isArterial(line);
    for (let t = -WORLD_HALF + 2; t < WORLD_HALF; t += arterial ? 4 : 5) {
      laneMarks.push({ x: t, y: heightAt(t, line) + 0.075, z: line, sx: arterial ? 2 : 1.1, sy: 0.03, sz: 0.1, color: "#e2e8f0" });
      laneMarks.push({ x: line, y: heightAt(line, t) + 0.075, z: t, sx: 0.1, sy: 0.03, sz: arterial ? 2 : 1.1, color: "#e2e8f0" });
    }
    if (!arterial) continue;
    for (let t = -WORLD_HALF + 5; t < WORLD_HALF; t += 20) {
      for (const side of [-1, 1] as const) {
        streetlights.push({ x: t, y: heightAt(t, line + side * 1.3) + 0.65, z: line + side * 1.3, sx: 0.05, sy: 0.65, sz: 0.05, color: "#cbd5e1" });
        streetlights.push({ x: line + side * 1.3, y: heightAt(line + side * 1.3, t) + 0.65, z: t, sx: 0.05, sy: 0.65, sz: 0.05, color: "#cbd5e1" });
      }
    }
    for (let t = -WORLD_HALF + 15; t < WORLD_HALF; t += 30) {
      busStops.push({ x: t, y: heightAt(t, line - 2.0) + 0.26, z: line - 2.0, sx: 1.0, sy: 0.32, sz: 0.32, color: "#38bdf8" });
    }
  }

  // Intersections: signals, zebra crossings on all four approaches
  for (const ax of lines) {
    for (const az of lines) {
      const y = heightAt(ax, az);
      const main = isArterial(ax) || isArterial(az);
      if (main) {
        signals.push({ x: ax + 1.3, y: y + 0.88, z: az + 1.3, sx: 0.2, sy: 0.42, sz: 0.2, color: "#fde047" });
        streetlights.push({ x: ax + 1.3, y: y + 0.5, z: az + 1.3, sx: 0.06, sy: 1.0, sz: 0.06, color: "#64748b" });
      }
      for (let o = -1.2; o <= 1.21; o += 0.6) {
        zebra.push({ x: ax + o, y: y + 0.075, z: az + 2.6, sx: 0.24, sy: 0.02, sz: 1.4, color: "#f8fafc" });
        zebra.push({ x: ax + o, y: y + 0.075, z: az - 2.6, sx: 0.24, sy: 0.02, sz: 1.4, color: "#f8fafc" });
        zebra.push({ x: ax + 2.6, y: y + 0.075, z: az + o, sx: 1.4, sy: 0.02, sz: 0.24, color: "#f8fafc" });
        zebra.push({ x: ax - 2.6, y: y + 0.075, z: az + o, sx: 1.4, sy: 0.02, sz: 0.24, color: "#f8fafc" });
      }
    }
  }

  // Two flyovers on the east-west arterial, with rails
  for (const [x0, x1] of [[-72, -38], [38, 72]] as const) {
    const cx = (x0 + x1) / 2;
    const deckY = heightAt(cx, 0) + 1.35;
    bridgeDecks.push({ x: cx, y: deckY, z: 0, sx: x1 - x0, sy: 0.24, sz: 2.7, color: "#64748b" });
    bridgeRails.push({ x: cx, y: deckY + 0.2, z: 1.4, sx: x1 - x0, sy: 0.12, sz: 0.08, color: "#cbd5e1" });
    bridgeRails.push({ x: cx, y: deckY + 0.2, z: -1.4, sx: x1 - x0, sy: 0.12, sz: 0.08, color: "#cbd5e1" });
    for (let t = x0 + 3; t < x1; t += 6) {
      pillars.push({ x: t, y: (heightAt(t, 0) + deckY) / 2, z: 0, sx: 0.32, sy: Math.max(0.5, deckY - heightAt(t, 0)), sz: 0.32, color: "#475569" });
    }
  }

  // Open stormwater channels follow the two lowest arterial corridors toward the basin.
  for (const line of [-30, 30]) {
    const isLow = city.zones.some((z) => Math.abs(z.z - line) < 31 && z.index === basinZoneIndex + 1);
    void isLow;
    for (let t = -WORLD_HALF + 4; t < WORLD_HALF; t += 8) {
      const y = heightAt(line, t);
      channels.push({ x: line, y: y + 0.035, z: t, sx: 0.9, sy: 0.05, sz: 7.6, color: "#1d4ed8" });
      channelBanks.push({ x: line + 0.58, y: y + 0.09, z: t, sx: 0.26, sy: 0.16, sz: 7.6, color: "#8b9aab" });
      channelBanks.push({ x: line - 0.58, y: y + 0.09, z: t, sx: 0.26, sy: 0.16, sz: 7.6, color: "#8b9aab" });
    }
  }

  // Ambient moving vehicles on arterials (decorative, performance-limited by the renderer)
  const vehRng = mulberry32((seed ^ 0x2545f491) >>> 0);
  for (let i = 0; i < 40; i++) {
    const line = ARTERIAL_LINES[Math.floor(vehRng() * ARTERIAL_LINES.length)];
    vehicles.push({
      axis: i % 2 === 0 ? "x" : "z",
      fixed: line + (vehRng() < 0.5 ? -0.4 : 0.4),
      dir: vehRng() < 0.5 ? 1 : -1,
      speed: 1.4 + vehRng() * 2.2,
      phase: vehRng(),
      color: carPalette[Math.floor(vehRng() * carPalette.length)],
    });
  }

  // Representative existing water bodies in the lowest zones (not built by the model)
  const order = city.zones.map((z, i) => ({ i, e: z.elevationM })).sort((a, b) => a.e - b.e);
  const lakeZone = order[0].i;
  const ponds: PondSpec[] = [
    { zoneIndex: lakeZone, x: basin.x + 7, y: heightAt(basin.x + 7, basin.z), z: basin.z, r: 4.4, kind: "lake" },
    { zoneIndex: order[1].i, x: city.zones[order[1].i].x - 8, y: heightAt(city.zones[order[1].i].x - 8, city.zones[order[1].i].z), z: city.zones[order[1].i].z + 4, r: 2.2, kind: "pond" },
    { zoneIndex: order[2].i, x: city.zones[order[2].i].x, y: heightAt(city.zones[order[2].i].x, city.zones[order[2].i].z - 7), z: city.zones[order[2].i].z - 7, r: 2.0, kind: "pond" },
  ];
  const lakeBanks: InstanceItem[] = [];
  ponds.forEach((p) => {
    lakeBanks.push({ x: p.x, y: p.y + 0.05, z: p.z + p.r * 0.98, sx: p.r * 2.1, sy: 0.18, sz: 0.42, color: "#7d8a72" });
    lakeBanks.push({ x: p.x, y: p.y + 0.05, z: p.z - p.r * 0.98, sx: p.r * 2.1, sy: 0.18, sz: 0.42, color: "#7d8a72" });
    lakeBanks.push({ x: p.x + p.r * 0.98, y: p.y + 0.05, z: p.z, sx: 0.42, sy: 0.18, sz: p.r * 2.1, color: "#7d8a72" });
    lakeBanks.push({ x: p.x - p.r * 0.98, y: p.y + 0.05, z: p.z, sx: 0.42, sy: 0.18, sz: p.r * 2.1, color: "#7d8a72" });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      trees.push({
        x: p.x + Math.cos(a) * (p.r + 1.1),
        y: heightAt(p.x + Math.cos(a) * (p.r + 1.1), p.z + Math.sin(a) * (p.r + 1.1)),
        z: p.z + Math.sin(a) * (p.r + 1.1),
        trunkH: 0.3,
        crownR: 0.34,
        tint: "#2f7d4a",
      });
    }
  });

  return {
    heightAt,
    greenAt,
    zoneIndexAt: zoneIndexAtWorld,
    zoneCenters,
    basinZoneIndex,
    buildings,
    buildingParts,
    roofs,
    tanks,
    acUnits,
    solar,
    balconies,
    entrances,
    roads,
    roadItems,
    footpaths,
    laneMarks,
    zebra,
    signals,
    streetlights,
    busStops,
    parked,
    bridgeDecks,
    pillars,
    bridgeRails,
    parkTiles,
    parkPaths,
    trees,
    ponds,
    lakeBanks,
    channels,
    channelBanks,
    vehicles,
  };
}

/** Road access class of each segment at a given per-zone depth vector (used for road colouring). */
export function roadAccessForStep(geo: CityGeometry, zoneDepthM: number[], roadOffsets: number[]) {
  return geo.roads.map((seg) => classifyRoadAccess(Math.max(0, (zoneDepthM[seg.zoneIndex] ?? 0) + (roadOffsets[seg.zoneIndex] ?? 0))));
}

const geometryCache = new Map<string, CityGeometry>();

export function getCityGeometry(city: CityModel): CityGeometry {
  let geo = geometryCache.get(city.id);
  if (!geo) {
    geo = buildCityGeometry(city);
    geometryCache.set(city.id, geo);
  }
  return geo;
}
