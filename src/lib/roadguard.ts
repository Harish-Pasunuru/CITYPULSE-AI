// CITYPULSE RoadGuard — proximity awareness for reported road hazards.
//
// Design constraints that shape this module:
//  · GPS cannot see a drain under water, so RoadGuard only ever reports *records*
//    that already carry coordinates; it never claims to detect hazards;
//  · proximity is not proof of being on the road in question;
//  · nothing is labelled "verified" unless the record actually carries that status;
//  · the demo fixtures are clearly separated from real records.
//
// The module is pure and framework-free so the geometry, expiry and de-duplication
// rules can be tested without a browser.

import { haversineKm } from "@/lib/location";
import type { HazardAlert, HazardCategory, HazardRecord, HazardSeverity, HazardVerification } from "@/lib/types";

export type { HazardAlert };

export const DEFAULT_PROXIMITY_KM = 1.5;
export const MAX_PROXIMITY_KM = 25;

const CATEGORY_LABELS: Record<HazardCategory, string> = {
  "uncovered-drain": "Uncovered drain",
  "missing-manhole": "Missing manhole cover",
  "waterlogged-road": "Waterlogged road",
  "damaged-road": "Damaged road",
  pothole: "Pothole",
  "road-closure": "Road closure",
  other: "Reported hazard",
};

export function hazardCategoryLabel(category: HazardCategory): string {
  return CATEGORY_LABELS[category] ?? "Reported hazard";
}

export function hazardVerificationLabel(verification: HazardVerification): string {
  switch (verification) {
    case "verified":
      return "Verified official report";
    case "community":
      return "Unverified community report";
    case "demonstration":
      return "Demonstration record — not real data";
  }
}

export function hazardSeverityLabel(severity: HazardSeverity): string {
  return { low: "Low", moderate: "Moderate", high: "High" }[severity];
}

/** True when a record has expired and must no longer be shown as current. */
export function isHazardExpired(hazard: Pick<HazardRecord, "expiresAt">, nowMs = Date.now()): boolean {
  if (!hazard.expiresAt) return false;
  const expires = Date.parse(hazard.expiresAt);
  if (Number.isNaN(expires)) return false;
  return expires <= nowMs;
}

/** Hazards inside the proximity radius, nearest first. Expired records are excluded. */
export function filterNearbyHazards(
  hazards: HazardRecord[],
  location: { lat: number; lon: number },
  options: { radiusKm?: number; nowMs?: number; excludeIds?: string[] } = {},
): HazardAlert[] {
  const radiusKm = Math.max(0.1, options.radiusKm ?? DEFAULT_PROXIMITY_KM);
  const nowMs = options.nowMs ?? Date.now();
  const excluded = new Set(options.excludeIds ?? []);
  const alerts: HazardAlert[] = [];
  for (const hazard of hazards) {
    if (excluded.has(hazard.id)) continue;
    if (isHazardExpired(hazard, nowMs)) continue;
    const distanceKm = haversineKm(location, { lat: hazard.lat, lon: hazard.lon });
    if (distanceKm > radiusKm) continue;
    alerts.push({ hazard, distanceKm });
  }
  return alerts.sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * Stable key used to prevent duplicate notifications for the same report.
 * Deliberately excludes the live distance so re-measuring does not re-notify.
 */
export function hazardNotificationKey(hazard: HazardRecord): string {
  return `${hazard.id}:${hazard.updatedAt}`;
}

/** Number of distinct hazards currently in range (used for badges). */
export function countNearbyHazards(hazards: HazardRecord[], location: { lat: number; lon: number }, radiusKm = DEFAULT_PROXIMITY_KM): number {
  return filterNearbyHazards(hazards, location, { radiusKm }).length;
}

export interface DemoHazardSeed {
  category: HazardCategory;
  severity: HazardSeverity;
  description: string;
  offsetMeters: number;
  bearingDeg: number;
  locality: string;
  ageHours: number;
}

const DEMO_SEEDS: DemoHazardSeed[] = [
  {
    category: "uncovered-drain",
    severity: "high",
    description: "Drain cover reported missing at the junction; water flowing across the carriageway.",
    offsetMeters: 420,
    bearingDeg: 210,
    locality: "Roadside junction",
    ageHours: 3,
  },
  {
    category: "waterlogged-road",
    severity: "moderate",
    description: "Standing water reported on the carriageway after heavy rain.",
    offsetMeters: 950,
    bearingDeg: 35,
    locality: "Low-lying underpass approach",
    ageHours: 5,
  },
  {
    category: "missing-manhole",
    severity: "moderate",
    description: "Manhole cover reported displaced on the footway.",
    offsetMeters: 1400,
    bearingDeg: 120,
    locality: "Footway outside a commercial block",
    ageHours: 26,
  },
];

/** Deterministic demonstration fixtures placed around the supplied location. */
export function createDemoHazards(location: { lat: number; lon: number }, now = new Date()): HazardRecord[] {
  return DEMO_SEEDS.map((seed, index) => {
    const bearing = (seed.bearingDeg * Math.PI) / 180;
    const distance = seed.offsetMeters;
    const lat = location.lat + (distance * Math.cos(bearing)) / 111_320;
    const lon = location.lon + (distance * Math.sin(bearing)) / (111_320 * Math.cos((location.lat * Math.PI) / 180));
    const reportedAt = new Date(now.getTime() - seed.ageHours * 3_600_000).toISOString();
    return {
      id: `demo-${index + 1}`,
      category: seed.category,
      lat,
      lon,
      severity: seed.severity,
      description: seed.description,
      source: "CITYPULSE RoadGuard demonstration fixture",
      verification: "demonstration",
      locality: seed.locality,
      reportedAt,
      updatedAt: reportedAt,
      expiresAt: new Date(now.getTime() + 24 * 3_600_000).toISOString(),
    };
  });
}

/** Human-readable proximity line, always hedged (never "you are safe"). */
export function proximitySummary(alerts: HazardAlert[]): string {
  if (alerts.length === 0) return "No reported hazards within the selected radius. This does not confirm that the road is safe.";
  const nearest = alerts[0];
  const plural = alerts.length === 1 ? "1 reported hazard" : `${alerts.length} reported hazards`;
  return `${plural} within ${DEFAULT_PROXIMITY_KM.toFixed(1)} km · nearest ${nearest.distanceKm.toFixed(2)} km`;
}

// ---------------------------------------------------------------------------
// Phase 4 — real-data contract
// ---------------------------------------------------------------------------

/** The six hazard classes RoadGuard reports. Anything else is out of scope. */
export const ROADGUARD_CATEGORIES = [
  "uncovered-drain",
  "missing-manhole",
  "waterlogged-road",
  "damaged-road",
  "pothole",
  "road-closure",
] as const;

export type RoadGuardCategory = (typeof ROADGUARD_CATEGORIES)[number];

export function isRoadGuardCategory(value: string): value is RoadGuardCategory {
  return (ROADGUARD_CATEGORIES as readonly string[]).includes(value);
}

/** Verification states. A submitted report is never `verified` on the client side. */
export const ROADGUARD_VERIFICATIONS = ["verified", "community", "demonstration"] as const;
export type RoadGuardVerification = (typeof ROADGUARD_VERIFICATIONS)[number];

export const ROADGUARD_RESOLUTIONS = ["open", "resolved", "expired"] as const;
export type RoadGuardResolution = (typeof ROADGUARD_RESOLUTIONS)[number];

export const ROADGUARD_SOURCE_KINDS = ["municipal", "government", "authorised-partner", "community"] as const;
export type RoadGuardSourceKind = (typeof ROADGUARD_SOURCE_KINDS)[number];

export interface RoadGuardReportInput {
  category: RoadGuardCategory;
  latitude: number;
  longitude: number;
  description?: string;
  sourceKind?: RoadGuardSourceKind;
  sourceName?: string;
  sourceReference?: string;
  evidenceReference?: string;
  reportedAt?: string;
  expiresAt?: string;
  verification?: "community";
}

export class RoadGuardValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoadGuardValidationError";
  }
}

export function validateRoadGuardReport(input: RoadGuardReportInput, nowMs = Date.now()): RoadGuardReportInput {
  if (!isRoadGuardCategory(input.category)) {
    throw new RoadGuardValidationError("That hazard category is not supported.");
  }
  if (!Number.isFinite(input.latitude) || Math.abs(input.latitude) > 90) {
    throw new RoadGuardValidationError("The latitude is not a valid coordinate.");
  }
  if (!Number.isFinite(input.longitude) || Math.abs(input.longitude) > 180) {
    throw new RoadGuardValidationError("The longitude is not a valid coordinate.");
  }
  const description = (input.description ?? "").trim();
  if (description.length > 500) throw new RoadGuardValidationError("The description is too long (500 characters maximum).");
  const reportedAt = input.reportedAt ?? new Date(nowMs).toISOString();
  const expiresAt = input.expiresAt ?? new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();
  return {
    ...input,
    description,
    reportedAt,
    expiresAt,
    verification: "community",
    sourceKind: input.sourceKind ?? "community",
  };
}

/** Stable key used to suppress duplicate submissions of the same hazard at the same place. */
export function roadGuardDedupeKey(category: string, latitude: number, longitude: number, reportedAtMs: number): string {
  const lat = latitude.toFixed(4);
  const lon = longitude.toFixed(4);
  const day = Math.floor(reportedAtMs / 86_400_000);
  return `${category}|${lat}|${lon}|${day}`;
}

/** Only an authorised moderation decision may move a report to `verified`. */
export function canVerifyReport(report: { verification: string; sourceKind?: string | null }): boolean {
  if (report.verification === "verified") return false;
  const kind = report.sourceKind;
  return kind === "municipal" || kind === "government" || kind === "authorised-partner";
}

/** A community report can never claim to be verified, whatever the client sends. */
export function normaliseVerification(input: string | undefined): RoadGuardVerification {
  if (input === "verified") return "community";
  if (input === "demonstration") return "demonstration";
  return "community";
}
