// Health endpoint. The application is healthy without a database; this route reports the
// optional database's real state instead of treating a missing configuration as an error.
// A configured database that fails to connect is reported as a failure (HTTP 500).

import { checkDatabase } from "@/db";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const database = await checkDatabase();

  if (database.status === "failed") {
    return Response.json({ ok: false, database }, { status: 500 });
  }

  return Response.json({ ok: true, database }, { status: 200 });
}
