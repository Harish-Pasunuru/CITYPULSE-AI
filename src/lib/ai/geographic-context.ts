import type { GeographicDataset } from "@/lib/types";
import type { AnalysisInput } from "./validation";

type AnalysisDataset = NonNullable<AnalysisInput["dataset"]>;

export function toAnalysisDataset(dataset: GeographicDataset): AnalysisDataset {
  const mappedHeights = dataset.buildings.filter((building) => building.heightSource === "mapped").length;
  const estimatedHeights = dataset.buildings.length - mappedHeights;
  const elevations = dataset.elevation?.values.filter(Number.isFinite) ?? [];
  const elevation =
    elevations.length > 0
      ? {
          minM: Math.min(...elevations),
          maxM: Math.max(...elevations),
          meanM: elevations.reduce((total, value) => total + value, 0) / elevations.length,
          gridSize: Math.max(dataset.elevation?.cols ?? 0, dataset.elevation?.rows ?? 0),
        }
      : null;

  return {
    status: dataset.status,
    provider: dataset.provider,
    release: dataset.release,
    counts: {
      buildings: dataset.counts.buildings,
      roads: dataset.counts.roads,
      waters: dataset.counts.waters,
      mappedHeights,
      estimatedHeights,
    },
    landCover: dataset.landCover ?? null,
    elevation,
  };
}
