// Operator-hosted extraction service provider.
//
// Some deployments cannot (or should not) decode PMTiles inside the Next.js process:
// a dedicated worker may hold an Overture release snapshot, or a GIS team may expose a
// curated extractor. Setting `GEO_SERVICE_URL` and `GEO_PROVIDER=service` routes requests
// to that service. The service must return the same normalised contract as
// `src/lib/geo/providers/types.ts`; the response is validated with zod before anything is
// rendered, so a malformed payload can never be mistaken for real geometry.

import type { GeoBuilding, GeoRoad, GeoWater, LandCoverSummary } from "@/lib/types";
import { z } from "zod";
import type { BoundingBox } from "@/lib/geo/bounds";
import type { GeographicProvider, ProviderCounts, ProviderFeatureSet } from "./types";

const pointSchema = z.tuple([z.number(), z.number()]);
const ringSchema = z.array(pointSchema);
const buildingSchema = z.object({
  id: z.string(),
  ring: ringSchema.min(3),
  heightM: z.number().positive().max(200),
  levels: z.number().nullable().optional(),
  footprintAreaM2: z.number().positive().optional(),
  heightSource: z.enum(["mapped", "estimated"]).optional(),
  geometrySource: z.string().nullable().optional(),
});
const roadSchema = z.object({
  id: z.string(),
  points: z.array(pointSchema).min(2),
  class: z.enum(["main", "secondary", "residential"]),
  widthM: z.number().positive().optional(),
});
const waterSchema = z.object({
  id: z.string(),
  ring: ringSchema.min(3),
  kind: z.enum(["river", "lake", "canal", "pond"]),
});
const landCoverSchema = z.object({
  urbanPct: z.number(),
  forestPct: z.number(),
  wetlandPct: z.number(),
  cropPct: z.number(),
  barrenPct: z.number(),
  shrubPct: z.number(),
  unclassifiedPct: z.number(),
});
const countsSchema = z.object({
  buildings: z.number().int().nonnegative(),
  roads: z.number().int().nonnegative(),
  waters: z.number().int().nonnegative(),
  tilesRead: z.number().int().nonnegative().optional(),
  featuresDropped: z.number().int().nonnegative().optional(),
  landCoverCells: z.number().int().nonnegative().optional(),
});

const serviceResponseSchema = z.object({
  buildings: z.array(buildingSchema).default([]),
  roads: z.array(roadSchema).default([]),
  waters: z.array(waterSchema).default([]),
  landCover: landCoverSchema.nullable().default(null),
  release: z.string().nullable().default(null),
  attribution: z.string().nullable().default(null),
  counts: countsSchema.optional(),
  truncated: z.boolean().optional().default(false),
  notes: z.array(z.string()).default([]),
});

export type ServiceResponse = z.infer<typeof serviceResponseSchema>;

export function parseServiceResponse(value: unknown): ServiceResponse {
  return serviceResponseSchema.parse(value);
}

export class GeoServiceProvider implements GeographicProvider {
  readonly id = "service" as const;
  readonly label = "Configured extraction service";
  readonly attribution: string | null;

  constructor(
    private readonly endpoint: string,
    private readonly attributionFallback: string | null = null,
  ) {
    this.attribution = this.attributionFallback;
  }

  async fetch(request: { bbox: BoundingBox; radiusM: number; signal?: AbortSignal }): Promise<ProviderFeatureSet> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 40_000);
    const onAbort = () => controller.abort();
    request.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          lat: request.bbox.minLat,
          lon: request.bbox.minLon,
          minLat: request.bbox.minLat,
          minLon: request.bbox.minLon,
          maxLat: request.bbox.maxLat,
          maxLon: request.bbox.maxLon,
          radiusM: request.radiusM,
          source: "citypulse-ai",
        }),
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Extraction service responded with HTTP ${response.status}`);
      const parsed = parseServiceResponse(await response.json());
      const buildings: GeoBuilding[] = parsed.buildings.map((building) => ({
        ...building,
        heightM: building.heightM,
        levels: building.levels ?? null,
        footprintAreaM2: building.footprintAreaM2 ?? 0,
        heightSource: building.heightSource ?? "estimated",
        geometrySource: building.geometrySource ?? null,
      }));
      const roads: GeoRoad[] = parsed.roads.map((road) => ({
        id: road.id,
        points: road.points,
        class: road.class,
        widthM: road.widthM ?? 8,
      }));
      const waters: GeoWater[] = parsed.waters;
      const counts: ProviderCounts = parsed.counts ?? { buildings: buildings.length, roads: roads.length, waters: waters.length };
      return {
        buildings,
        roads,
        waters,
        landCover: parsed.landCover as LandCoverSummary | null,
        release: parsed.release,
        attribution: parsed.attribution ?? this.attribution ?? "",
        counts,
        truncated: parsed.truncated,
        notes: parsed.notes,
      };
    } finally {
      clearTimeout(timeout);
      request.signal?.removeEventListener("abort", onAbort);
    }
  }
}

/** Build a provider from `GEO_SERVICE_URL`, or null when the variable is absent. */
export function serviceProviderFromEnv(): GeoServiceProvider | null {
  const endpoint = process.env.GEO_SERVICE_URL?.trim();
  if (!endpoint) return null;
  return new GeoServiceProvider(endpoint);
}
