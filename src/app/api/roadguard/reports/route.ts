// GET  /api/roadguard/reports → records near the active location (empty + honest message when no feed)
// POST /api/roadguard/reports → authenticated community submission (never auto-verified)
//
// The route never invents records. Without DATABASE_URL it returns an explicit "unavailable"
// payload; without a submission token it refuses the write. Community submissions are stored
// with verification "community" and only a moderation action can move them to "verified".

import { validateCoordinate } from "@/lib/geo/bounds";
import {
  createRoadGuardReport,
  listNearbyRoadGuardReports,
  RoadGuardStoreError,
  roadGuardDatabaseAvailable,
} from "@/db/roadguard";
import { validateRoadGuardReport, RoadGuardValidationError, type RoadGuardReportInput } from "@/lib/roadguard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UNAVAILABLE = {
  status: "unavailable",
  message: "Real-world hazard data unavailable. Road safety cannot be determined.",
  reports: [],
  note: "No authorised hazard feed is connected for this deployment. A missing report is not evidence that a road is safe.",
};

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function tokenMatches(request: Request, expected: string | undefined): boolean {
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? request.headers.get("x-roadguard-token");
  if (!header) return false;
  const provided = header.replace(/^Bearer\s+/i, "");
  return provided.length > 0 && provided === expected;
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const latitude = Number(params.get("lat"));
  const longitude = Number(params.get("lon"));
  const radiusM = Math.max(100, Math.min(25_000, Number(params.get("radiusM")) || 1_500));
  const validation = validateCoordinate(latitude, longitude);
  if (!validation.ok) return json({ status: "unavailable", message: validation.reason, reports: [] }, 400);

  if (!roadGuardDatabaseAvailable()) return json(UNAVAILABLE);
  try {
    const reports = await listNearbyRoadGuardReports(latitude, longitude, radiusM);
    return json({
      status: reports.length > 0 ? "ok" : "empty",
      message:
        reports.length > 0
          ? "Hazard records from an authorised feed near this area."
          : "No hazard records are currently published for this area. This does not mean the road is safe.",
      reports,
    });
  } catch (error) {
    if (error instanceof RoadGuardStoreError && error.kind === "not-configured") return json(UNAVAILABLE);
    return json({ status: "unavailable", message: "Real-world hazard data unavailable. Road safety cannot be determined.", reports: [] }, 502);
  }
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.ROADGUARD_SUBMIT_TOKEN;
  if (!expected) {
    return json(
      { ok: false, error: "Report submission is not configured for this deployment." },
      503,
    );
  }
  if (!tokenMatches(request, expected)) {
    return json({ ok: false, error: "Not authorised to submit hazard reports." }, 401);
  }
  if (!roadGuardDatabaseAvailable()) {
    return json({ ok: false, error: "Hazard storage is not configured for this deployment." }, 503);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: "The request body was not valid JSON." }, 400);
  }
  const body = (payload ?? {}) as Record<string, unknown>;
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const validation = validateCoordinate(latitude, longitude);
  if (!validation.ok) return json({ ok: false, error: validation.reason }, 400);

  try {
    const report = validateRoadGuardReport({
      category: String(body.category ?? "") as RoadGuardReportInput["category"],
      latitude,
      longitude,
      description: typeof body.description === "string" ? body.description : undefined,
      sourceKind: typeof body.sourceKind === "string" ? (body.sourceKind as never) : undefined,
      sourceName: typeof body.sourceName === "string" ? body.sourceName : undefined,
      sourceReference: typeof body.sourceReference === "string" ? body.sourceReference : undefined,
      evidenceReference: typeof body.evidenceReference === "string" ? body.evidenceReference : undefined,
      reportedAt: typeof body.reportedAt === "string" ? body.reportedAt : undefined,
    });
    const stored = await createRoadGuardReport({
      id: `rg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      category: report.category,
      latitude: report.latitude,
      longitude: report.longitude,
      description: report.description,
      sourceKind: report.sourceKind,
      sourceName: report.sourceName,
      sourceReference: report.sourceReference,
      evidenceReference: report.evidenceReference,
      reportedAt: report.reportedAt,
      expiresAt: report.expiresAt,
      reporterKey: request.headers.get("x-roadguard-reporter")?.slice(0, 120) ?? null,
    });
    return json(
      {
        ok: true,
        id: stored.id,
        verification: stored.verification,
        message:
          "Report stored as unverified community data. It has not been checked by any authority and does not by itself establish a hazard.",
      },
      201,
    );
  } catch (error) {
    if (error instanceof RoadGuardValidationError) return json({ ok: false, error: error.message }, 400);
    if (error instanceof RoadGuardStoreError && error.kind === "unavailable") {
      return json({ ok: false, error: "An identical report was already submitted recently." }, 409);
    }
    return json({ ok: false, error: "The report could not be stored." }, 502);
  }
}
