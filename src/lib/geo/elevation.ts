// Coarse terrain sampling for a bounded neighbourhood.
//
// The Open-Meteo elevation endpoint answers one point per request, so a grid is assembled
// from a small number of parallel samples (6×6 by default). Any failed sample simply
// leaves a hole in the grid; the renderer interpolates over it rather than inventing
// values. Elevation is metres above sea level.

import type { ElevationGrid } from "@/lib/types";
import type { BoundingBox } from "./overpass";

const REQUEST_TIMEOUT_MS = 6_000;
const DEFAULT_COLS = 6;
const DEFAULT_ROWS = 6;
const MAX_CONCURRENCY = 3;

export interface ElevationOptions {
  cols?: number;
  rows?: number;
  signal?: AbortSignal;
}

function lonLatAt(box: BoundingBox, col: number, row: number, cols: number, rows: number) {
  const lon = box.minLon + ((box.maxLon - box.minLon) * col) / Math.max(1, cols - 1);
  const lat = box.maxLat - ((box.maxLat - box.minLat) * row) / Math.max(1, rows - 1);
  return { lat, lon };
}

/** Sample a regular grid of elevations; failed samples become NaN. */
export async function fetchElevationGrid(box: BoundingBox, options: ElevationOptions = {}): Promise<ElevationGrid> {
  const cols = Math.max(2, Math.min(12, options.cols ?? DEFAULT_COLS));
  const rows = Math.max(2, Math.min(12, options.rows ?? DEFAULT_ROWS));
  const values = new Array<number>(cols * rows).fill(Number.NaN);
  const jobs: Array<{ index: number; lat: number; lon: number }> = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const point = lonLatAt(box, col, row, cols, rows);
      jobs.push({ index: row * cols + col, lat: point.lat, lon: point.lon });
    }
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      if (options.signal?.aborted) return;
      try {
        const url = `https://api.open-meteo.com/v1/elevation?latitude=${job.lat.toFixed(5)}&longitude=${job.lon.toFixed(5)}`;
        const response = await fetch(url, { signal: AbortSignal.any([options.signal ?? new AbortController().signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]), cache: "no-store" });
        if (!response.ok) continue;
        const body = (await response.json()) as { elevation?: number | number[] };
        // The elevation endpoint returns an array even for a single point.
        const raw = Array.isArray(body.elevation) ? body.elevation[0] : body.elevation;
        if (typeof raw === "number" && Number.isFinite(raw)) values[job.index] = raw;
      } catch {
        // leave NaN — partial grids are labelled as such by the caller
      }
    }
  };
  const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, jobs.length) }, () => worker());
  await Promise.all(workers);

  return {
    originLat: box.maxLat,
    originLon: box.minLon,
    cellSizeM: Math.max(1, Math.abs(box.maxLon - box.minLon) * 111_320 * Math.cos((((box.minLat + box.maxLat) / 2) * Math.PI) / 180) / Math.max(1, cols - 1)),
    cols,
    rows,
    values,
  };
}

/** True when at least one sample was obtained. */
export function elevationGridIsUsable(grid: ElevationGrid): boolean {
  return grid.values.some((value) => Number.isFinite(value));
}
