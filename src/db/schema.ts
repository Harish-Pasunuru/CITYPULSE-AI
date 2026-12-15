// PostgreSQL schema (optional layer).
//
// The application runs without a database: scenarios, preferences and caches live in versioned
// LocalStorage. These tables exist for features that genuinely need durable, shared records —
// RoadGuard hazard reports and their moderation state. Geometry is PostGIS; the schema is only
// applied when the operator runs the migrations documented in ROADGUARD_DATA_GUIDE.md.

import { customType, pgTable, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** PostGIS point column. Stored as EWKT/geometry text and queried with ST_* functions. */
const geometryPoint = customType<{ data: string; driverData: string }>({
  dataType: () => "geometry(Point, 4326)",
  toDriver: (value) => value,
  fromDriver: (value) => value,
});

const geometryPointColumn = geometryPoint();

export const roadguardReports = pgTable(
  "roadguard_reports",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    latitude: text("latitude").notNull(),
    longitude: text("longitude").notNull(),
    geometry: geometryPointColumn.notNull(),
    description: text("description"),
    sourceKind: text("source_kind").notNull().default("community"),
    sourceName: text("source_name"),
    sourceReference: text("source_reference"),
    evidenceReference: text("evidence_reference"),
    reportedAt: timestamp("reported_at", { withTimezone: true }).notNull(),
    verification: text("verification").notNull().default("community"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: text("verified_by"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    resolution: text("resolution").notNull().default("open"),
    resolutionNote: text("resolution_note"),
    reporterKey: text("reporter_key"),
    dedupeKey: text("dedupe_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("roadguard_reports_geometry_idx").using("gist", sql`${table.geometry}`),
    index("roadguard_reports_expiry_idx").on(table.expiresAt),
    index("roadguard_reports_dedupe_idx").on(table.dedupeKey),
  ],
);

export const roadguardSources = pgTable("roadguard_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  referenceUrl: text("reference_url"),
  authorisedBy: text("authorised_by"),
  attribution: text("attribution"),
  active: integer("active").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const roadguardAudit = pgTable("roadguard_audit", {
  id: text("id").primaryKey(),
  reportId: text("report_id").notNull(),
  action: text("action").notNull(),
  actor: text("actor"),
  note: text("note"),
  at: timestamp("at", { withTimezone: true }).notNull(),
});
