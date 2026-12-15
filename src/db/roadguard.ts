// RoadGuard persistence.
//
// Hazard records are only as trustworthy as their provenance. This module therefore:
//  · refuses to exist without DATABASE_URL (it never fabricates an empty in-memory substitute
//    that could look like a real feed);
//  · stores the originating source and reference with every record;
//  · keeps community submissions `unverified` until a moderation action explicitly verifies
//    them against an authorised municipal/government source;
//  · expires and resolves records instead of leaving stale hazards on screen forever.

import { sql } from "drizzle-orm";

import { databaseConfigured, getDb } from "./index";

export type RoadGuardVerificationState = "verified" | "community" | "demonstration";
export type RoadGuardResolutionState = "open" | "resolved" | "expired";
export type RoadGuardModerationAction = "verify" | "resolve" | "expire";

export interface RoadGuardReportRow {
  id: string;
  category: string;
  latitude: string;
  longitude: string;
  description: string | null;
  sourceKind: string;
  sourceName: string | null;
  sourceReference: string | null;
  evidenceReference: string | null;
  reportedAt: string;
  verification: RoadGuardVerificationState;
  verifiedAt: string | null;
  verifiedBy: string | null;
  expiresAt: string | null;
  resolution: RoadGuardResolutionState;
  resolutionNote: string | null;
  createdAt: string;
}

export class RoadGuardStoreError extends Error {
  readonly kind: "not-configured" | "unavailable";

  constructor(kind: "not-configured" | "unavailable", message: string) {
    super(message);
    this.name = "RoadGuardStoreError";
    this.kind = kind;
  }
}

export function roadGuardDatabaseAvailable(): boolean {
  return databaseConfigured();
}

function pointGeometry(latitude: number, longitude: number): string {
  return `SRID=4326;POINT(${longitude} ${latitude})`;
}

function toRow(value: Record<string, unknown>): RoadGuardReportRow {
  return {
    id: String(value.id),
    category: String(value.category),
    latitude: String(value.latitude),
    longitude: String(value.longitude),
    description: value.description === null ? null : String(value.description),
    sourceKind: String(value.source_kind ?? value.sourceKind ?? "community"),
    sourceName: value.source_name === null ? null : String(value.source_name),
    sourceReference: value.source_reference === null ? null : String(value.source_reference),
    evidenceReference: value.evidence_reference === null ? null : String(value.evidence_reference),
    reportedAt: String(value.reported_at ?? value.reportedAt),
    verification: (value.verification as RoadGuardVerificationState) ?? "community",
    verifiedAt: value.verified_at === null ? null : String(value.verified_at),
    verifiedBy: value.verified_by === null ? null : String(value.verified_by),
    expiresAt: value.expires_at === null ? null : String(value.expires_at),
    resolution: (value.resolution as RoadGuardResolutionState) ?? "open",
    resolutionNote: value.resolution_note === null ? null : String(value.resolution_note),
    createdAt: String(value.created_at ?? value.createdAt),
  };
}

/**
 * Records inside a radius, nearest first. Uses geography casting so ST_DWithin measures metres
 * rather than degrees; an invalid radius simply returns an empty list rather than throwing.
 */
export async function listNearbyRoadGuardReports(
  latitude: number,
  longitude: number,
  radiusM: number,
  limit = 50,
): Promise<RoadGuardReportRow[]> {
  if (!databaseConfigured()) throw new RoadGuardStoreError("not-configured", "DATABASE_URL is not configured");
  const safeRadius = Math.max(10, Math.min(25_000, Number.isFinite(radiusM) ? radiusM : 1_500));
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit) || 50));
  const db = await getDb();
  const result = await db.execute(sql`
    select id, category, latitude::text as latitude, longitude::text as longitude, description,
           source_kind, source_name, source_reference, evidence_reference,
           reported_at, verification, verified_at, verified_by, expires_at,
           resolution, resolution_note, created_at
    from roadguard_reports
    where resolution = 'open'
      and (expires_at is null or expires_at > now())
      and ST_DWithin(
        geometry::geography,
        ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography,
        ${safeRadius}
      )
    order by ST_Distance(geometry::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography)
    limit ${safeLimit}
  `);
  const rows = Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? []);
  return rows.map((row) => toRow(row as Record<string, unknown>));
}

export interface CreateRoadGuardReportInput {
  id: string;
  category: string;
  latitude: number;
  longitude: number;
  description?: string | null;
  sourceKind?: string;
  sourceName?: string | null;
  sourceReference?: string | null;
  evidenceReference?: string | null;
  reportedAt?: string;
  expiresAt?: string;
  reporterKey?: string | null;
}

/**
 * Insert a community report. Duplicate submissions inside the de-duplication window are
 * rejected with a typed error instead of creating a second visible record.
 */
export async function createRoadGuardReport(input: CreateRoadGuardReportInput): Promise<RoadGuardReportRow> {
  if (!databaseConfigured()) throw new RoadGuardStoreError("not-configured", "DATABASE_URL is not configured");
  const db = await getDb();
  const reportedAt = input.reportedAt ?? new Date().toISOString();
  const expiresAt = input.expiresAt ?? new Date(Date.parse(reportedAt) + 7 * 24 * 60 * 60 * 1000).toISOString();
  const dedupeKey = `${input.category}|${input.latitude.toFixed(4)}|${input.longitude.toFixed(4)}|${Math.floor(Date.parse(reportedAt) / 86_400_000)}`;
  const duplicate = await db.execute(sql`
    select id from roadguard_reports
    where dedupe_key = ${dedupeKey}
      and created_at > now() - interval '24 hours'
    limit 1
  `);
  const duplicateRows = Array.isArray(duplicate) ? duplicate : ((duplicate as { rows?: unknown[] }).rows ?? []);
  if (duplicateRows.length > 0) {
    throw new RoadGuardStoreError("unavailable", "An identical report was already submitted recently.");
  }
  const result = await db.execute(sql`
    insert into roadguard_reports (
      id, category, latitude, longitude, geometry, description, source_kind, source_name,
      source_reference, evidence_reference, reported_at, verification, expires_at,
      resolution, reporter_key, dedupe_key, created_at
    ) values (
      ${input.id}, ${input.category}, ${input.latitude.toFixed(6)}, ${input.longitude.toFixed(6)},
      ${pointGeometry(input.latitude, input.longitude)}, ${input.description ?? null},
      ${input.sourceKind ?? "community"}, ${input.sourceName ?? null}, ${input.sourceReference ?? null},
      ${input.evidenceReference ?? null}, ${reportedAt}::timestamptz, 'community', ${expiresAt}::timestamptz,
      'open', ${input.reporterKey ?? null}, ${dedupeKey}, now()
    )
    returning id, category, latitude::text as latitude, longitude::text as longitude, description,
      source_kind, source_name, source_reference, evidence_reference, reported_at,
      verification, verified_at, verified_by, expires_at, resolution, resolution_note, created_at
  `);
  const rows = Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? []);
  const row = rows[0];
  if (!row) throw new RoadGuardStoreError("unavailable", "The report could not be stored.");
  return toRow(row as Record<string, unknown>);
}

export interface ModerateRoadGuardReportInput {
  id: string;
  action: RoadGuardModerationAction;
  actor?: string;
  note?: string;
  sourceKind?: string;
}

/**
 * Moderation action. Verification is refused unless the record comes from an authorised
 * municipal/government/partner source; a community report can be resolved or expired but not
 * promoted to "verified" by client request.
 */
export async function moderateRoadGuardReport(input: ModerateRoadGuardReportInput): Promise<RoadGuardReportRow> {
  if (!databaseConfigured()) throw new RoadGuardStoreError("not-configured", "DATABASE_URL is not configured");
  const db = await getDb();
  const existing = await db.execute(sql`select verification, source_kind from roadguard_reports where id = ${input.id} limit 1`);
  const existingRows = Array.isArray(existing) ? existing : ((existing as { rows?: unknown[] }).rows ?? []);
  const current = existingRows[0] as Record<string, unknown> | undefined;
  if (!current) throw new RoadGuardStoreError("unavailable", "That report no longer exists.");
  const verification = String(current.verification ?? "community");
  const sourceKind = String(current.source_kind ?? "community");

  if (input.action === "verify") {
    const authorised = sourceKind === "municipal" || sourceKind === "government" || sourceKind === "authorised-partner";
    if (!authorised || verification === "verified") {
      throw new RoadGuardStoreError("unavailable", "Only an authorised municipal or government source can be verified.");
    }
    const result = await db.execute(sql`
      update roadguard_reports
      set verification = 'verified', verified_at = now(), verified_by = ${input.actor ?? null},
          resolution = 'open', resolution_note = coalesce(${input.note ?? null}, resolution_note)
      where id = ${input.id}
      returning id, category, latitude::text as latitude, longitude::text as longitude, description,
        source_kind, source_name, source_reference, evidence_reference, reported_at,
        verification, verified_at, verified_by, expires_at, resolution, resolution_note, created_at
    `);
    const rows = Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? []);
    return toRow((rows[0] ?? current) as Record<string, unknown>);
  }

  if (input.action === "resolve" || input.action === "expire") {
    const resolution = input.action === "resolve" ? "resolved" : "expired";
    const result = await db.execute(sql`
      update roadguard_reports
      set resolution = ${resolution}, resolution_note = coalesce(${input.note ?? null}, resolution_note)
      where id = ${input.id}
      returning id, category, latitude::text as latitude, longitude::text as longitude, description,
        source_kind, source_name, source_reference, evidence_reference, reported_at,
        verification, verified_at, verified_by, expires_at, resolution, resolution_note, created_at
    `);
    const rows = Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? []);
    return toRow((rows[0] ?? current) as Record<string, unknown>);
  }

  throw new RoadGuardStoreError("unavailable", "Unsupported moderation action.");
}
