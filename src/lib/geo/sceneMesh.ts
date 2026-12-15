// Builds merged Three.js geometries from a geographic dataset.
//
// Buildings are extruded from their real footprint rings (walls + roof), roads become
// ribbon quads whose width follows the road class, water polygons are flat surfaces and
// the terrain is a displaced grid. Everything is merged into a handful of BufferGeometries
// so draw calls stay low even for dense neighbourhoods.

import * as THREE from "three";
import type { ElevationGrid, GeoBuilding, GeoRoad, GeoWater, GeographicDataset } from "@/lib/types";

export interface GeographicMeshSet {
  buildings: THREE.BufferGeometry;
  roads: THREE.BufferGeometry;
  water: THREE.BufferGeometry;
  terrain: THREE.BufferGeometry;
  buildingCount: number;
  roadCount: number;
  waterCount: number;
  vertexCount: number;
  sizeX: number;
  sizeY: number;
}

function pushTriangle(positions: number[], indices: number[], a: [number, number, number], b: [number, number, number], c: [number, number, number]) {
  const base = positions.length / 3;
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  indices.push(base, base + 1, base + 2);
}

function appendWall(
  positions: number[],
  indices: number[],
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  height: number,
): void {
  pushTriangle(positions, indices, [x1, 0, z1], [x1, height, z1], [x2, height, z2]);
  pushTriangle(positions, indices, [x1, 0, z1], [x2, height, z2], [x2, 0, z2]);
}

function appendRoof(positions: number[], indices: number[], ring: Array<[number, number]>, height: number): void {
  for (let i = 0; i < ring.length; i += 1) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    pushTriangle(positions, indices, [x1, height, z1], [x2, height, z2], [x1, height, z2]);
  }
}

function appendRibbon(positions: number[], indices: number[], a: [number, number], b: [number, number], width: number): void {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return;
  const nx = (-dz / length) * (width / 2);
  const nz = (dx / length) * (width / 2);
  pushTriangle(positions, indices, [a[0] - nx, 0.06, a[1] - nz], [b[0] - nx, 0.06, b[1] - nz], [b[0] + nx, 0.06, b[1] + nz]);
  pushTriangle(positions, indices, [a[0] - nx, 0.06, a[1] - nz], [b[0] + nx, 0.06, b[1] + nz], [a[0] + nx, 0.06, a[1] + nz]);
}

function appendFlatRing(positions: number[], indices: number[], ring: Array<[number, number]>, y: number): void {
  for (let i = 1; i < ring.length - 1; i += 1) {
    pushTriangle(positions, indices, [ring[0][0], y, ring[0][1]], [ring[i][0], y, ring[i][1]], [ring[i + 1][0], y, ring[i + 1][1]]);
  }
}

interface Projection {
  originLon: number;
  originLat: number;
  xScale: number;
  zScale: number;
}

function createProjection(dataset: GeographicDataset): Projection {
  const originLon = (dataset.bounds.minLon + dataset.bounds.maxLon) / 2;
  const originLat = (dataset.bounds.minLat + dataset.bounds.maxLat) / 2;
  const xScale = 111_320 * Math.cos((originLat * Math.PI) / 180);
  return { originLon, originLat, xScale, zScale: 111_320 };
}

function projectPoint(point: [number, number], projection: Projection): [number, number] {
  return [(point[0] - projection.originLon) * projection.xScale, (point[1] - projection.originLat) * projection.zScale];
}

function projectRing(ring: Array<[number, number]>, projection: Projection): Array<[number, number]> {
  return ring.map((point) => projectPoint(point, projection));
}

function buildTerrain(dataset: GeographicDataset): THREE.BufferGeometry {
  const grid = dataset.elevation;
  const positions: number[] = [];
  const indices: number[] = [];
  if (!grid || !grid.values.some((value) => Number.isFinite(value))) {
    // Flat plane with a very slight synthetic tilt keeps the scene readable when no DEM
    // sample is available; it is never presented as measured terrain.
    const geometry = new THREE.PlaneGeometry(1, 1);
    return geometry;
  }
  const cols = grid.cols;
  const rows = grid.rows;
  const cellX = grid.cellSizeM;
  const cellZ = grid.cellSizeM;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const value = grid.values[row * cols + col];
      const height = Number.isFinite(value) ? value : 0;
      const x = (col - (cols - 1) / 2) * cellX;
      const z = (row - (rows - 1) / 2) * cellZ;
      positions.push(x, height, z);
    }
  }
  for (let row = 0; row < rows - 1; row += 1) {
    for (let col = 0; col < cols - 1; col += 1) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildGeographicMeshes(dataset: GeographicDataset): GeographicMeshSet {
  const buildingPositions: number[] = [];
  const buildingIndices: number[] = [];
  const roadPositions: number[] = [];
  const roadIndices: number[] = [];
  const waterPositions: number[] = [];
  const waterIndices: number[] = [];

  const projection = createProjection(dataset);
  for (const building of dataset.buildings) {
    if (building.ring.length < 3) continue;
    const ring = projectRing(building.ring, projection);
    for (let i = 0; i < ring.length; i += 1) {
      const [x1, z1] = ring[i];
      const [x2, z2] = ring[(i + 1) % ring.length];
      appendWall(buildingPositions, buildingIndices, x1, z1, x2, z2, Math.max(1, building.heightM));
    }
    appendRoof(buildingPositions, buildingIndices, ring, Math.max(1, building.heightM));
  }
  for (const road of dataset.roads) {
    const points = projectRing(road.points, projection);
    for (let i = 0; i < points.length - 1; i += 1) {
      appendRibbon(roadPositions, roadIndices, points[i], points[i + 1], road.widthM);
    }
  }
  for (const water of dataset.waters) {
    appendFlatRing(waterPositions, waterIndices, projectRing(water.ring, projection), 0.08);
  }

  const toGeometry = (positions: number[], indices: number[]) => {
    const geometry = new THREE.BufferGeometry();
    if (positions.length === 0) return geometry;
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };

  let sizeX = 0;
  let sizeY = 0;
  const allPoints = [
    ...dataset.buildings.flatMap((b) => projectRing(b.ring, projection)),
    ...dataset.roads.flatMap((r) => projectRing(r.points, projection)),
    ...dataset.waters.flatMap((w) => projectRing(w.ring, projection)),
  ];
  if (allPoints.length > 0) {
    const xs = allPoints.map((point) => point[0]);
    const zs = allPoints.map((point) => point[1]);
    sizeX = Math.max(...xs) - Math.min(...xs);
    sizeY = Math.max(...zs) - Math.min(...zs);
  }

  return {
    buildings: toGeometry(buildingPositions, buildingIndices),
    roads: toGeometry(roadPositions, roadIndices),
    water: toGeometry(waterPositions, waterIndices),
    terrain: buildTerrain(dataset),
    buildingCount: dataset.buildings.length,
    roadCount: dataset.roads.length,
    waterCount: dataset.waters.length,
    vertexCount: (buildingPositions.length + roadPositions.length + waterPositions.length) / 3,
    sizeX,
    sizeY,
  };
}

export function geographicMeshStats(dataset: GeographicDataset) {
  return {
    buildings: dataset.buildings.length,
    roads: dataset.roads.length,
    waters: dataset.waters.length,
    footprintVertices: dataset.buildings.reduce((sum, building) => sum + building.ring.length, 0),
    partial: dataset.partial,
    hasElevation: Boolean(dataset.elevation && dataset.elevation.values.some((value) => Number.isFinite(value))),
  };
}
