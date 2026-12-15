// POST /api/roadguard/moderation
//
// Server-side moderation. Only an operator holding ROADGUARD_MODERATION_TOKEN may verify,
// resolve or expire a record. Verification is additionally refused unless the record's source
// is an authorised municipal, government or partner feed — a client cannot promote its own
// community report to "verified" by sending a different payload.

import { moderateRoadGuardReport, RoadGuardStoreError, roadGuardDatabaseAvailable } from "@/db/roadguard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.ROADGUARD_MODERATION_TOKEN;
  if (!expected) return json({ ok: false, error: "Moderation is not configured for this deployment." }, 503);
  const header = request.headers.get("authorization") ?? request.headers.get("x-roadguard-token");
  const provided = header?.replace(/^Bearer\s+/i, "") ?? "";
  if (!provided || provided !== expected) return json({ ok: false, error: "Not authorised to moderate hazard reports." }, 401);
  if (!roadGuardDatabaseAvailable()) return json({ ok: false, error: "Hazard storage is not configured." }, 503);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: "The request body was not valid JSON." }, 400);
  }
  const body = (payload ?? {}) as Record<string, unknown>;
  const id = typeof body.id === "string" ? body.id : "";
  const action = body.action;
  if (!id || (action !== "verify" && action !== "resolve" && action !== "expire")) {
    return json({ ok: false, error: "A report id and a valid moderation action are required." }, 400);
  }
  try {
    const report = await moderateRoadGuardReport({
      id,
      action,
      actor: typeof body.actor === "string" ? body.actor.slice(0, 120) : "operator",
      note: typeof body.note === "string" ? body.note.slice(0, 500) : undefined,
    });
    return json({ ok: true, report });
  } catch (error) {
    if (error instanceof RoadGuardStoreError) {
      if (error.kind === "not-configured") return json({ ok: false, error: error.message }, 503);
      return json({ ok: false, error: error.message }, 409);
    }
    return json({ ok: false, error: "The moderation action failed." }, 502);
  }
}

