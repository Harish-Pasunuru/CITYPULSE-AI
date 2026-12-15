// Illustrative risk classification. Thresholds are CONFIGURABLE MODEL ASSUMPTIONS, not
// official warning levels, and must never be presented as verified safety or evacuation guidance.

import type { DepthClass, RoadAccessClass, VulnerabilityClass } from "@/lib/types";

export const DEPTH_THRESHOLDS_M = { moderate: 0.1, high: 0.25, severe: 0.5 } as const;

export const ROAD_THRESHOLDS_M = { moderate: 0.05, high: 0.15, inaccessible: 0.3 } as const;

export const VULNERABILITY_MODEL = {
  depthReferenceM: 0.5,
  depthWeight: 0.7,
  densityWeight: 0.3,
  moderate: 0.25,
  high: 0.5,
  severe: 0.75,
} as const;

export const DEPTH_CLASS_COLORS: Record<DepthClass, string> = {
  Low: "#22d3ee",
  Moderate: "#fbbf24",
  High: "#f97316",
  Severe: "#ef4444",
};

export const ROAD_ACCESS_COLORS: Record<RoadAccessClass, string> = {
  low: "#34d399",
  moderate: "#fbbf24",
  high: "#f97316",
  inaccessible: "#ef4444",
};

export const ROAD_ACCESS_LABELS: Record<RoadAccessClass, string> = {
  low: "Low simulated depth",
  moderate: "Moderate simulated depth",
  high: "High simulated depth",
  inaccessible: "Potentially inaccessible (model)",
};

export const DEPTH_CLASS_DESCRIPTIONS: Record<DepthClass, string> = {
  Low: `< ${DEPTH_THRESHOLDS_M.moderate} m simulated ponding`,
  Moderate: `${DEPTH_THRESHOLDS_M.moderate}–${DEPTH_THRESHOLDS_M.high} m simulated ponding`,
  High: `${DEPTH_THRESHOLDS_M.high}–${DEPTH_THRESHOLDS_M.severe} m simulated ponding`,
  Severe: `≥ ${DEPTH_THRESHOLDS_M.severe} m simulated ponding`,
};

function assertDepth(depthM: number): void {
  if (!Number.isFinite(depthM) || depthM < 0) {
    throw new RangeError(`Water depth must be a finite, non-negative number (received ${depthM})`);
  }
}

export function classifyDepth(depthM: number): DepthClass {
  assertDepth(depthM);
  if (depthM >= DEPTH_THRESHOLDS_M.severe) return "Severe";
  if (depthM >= DEPTH_THRESHOLDS_M.high) return "High";
  if (depthM >= DEPTH_THRESHOLDS_M.moderate) return "Moderate";
  return "Low";
}

export function classifyRoadAccess(depthM: number): RoadAccessClass {
  assertDepth(depthM);
  if (depthM >= ROAD_THRESHOLDS_M.inaccessible) return "inaccessible";
  if (depthM >= ROAD_THRESHOLDS_M.high) return "high";
  if (depthM >= ROAD_THRESHOLDS_M.moderate) return "moderate";
  return "low";
}

/** Vulnerability combines simulated depth (dominant) with building density (exposure). */
export function vulnerabilityClass(depthM: number, buildingDensity: number): VulnerabilityClass {
  assertDepth(depthM);
  const depthNorm = Math.min(1, depthM / VULNERABILITY_MODEL.depthReferenceM);
  const density = Math.min(1, Math.max(0, buildingDensity));
  const score = depthNorm * VULNERABILITY_MODEL.depthWeight + density * VULNERABILITY_MODEL.densityWeight;
  if (score >= VULNERABILITY_MODEL.severe) return "Severe";
  if (score >= VULNERABILITY_MODEL.high) return "High";
  if (score >= VULNERABILITY_MODEL.moderate) return "Moderate";
  return "Low";
}
