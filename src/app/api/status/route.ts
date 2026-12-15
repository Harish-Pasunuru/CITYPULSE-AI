// GET /api/status — one honest snapshot of every optional subsystem.
//
// The Model & Data module and Command Center use this instead of guessing: each field reports
// what is configured and, where a live check is possible, what was actually observed. Nothing
// here exposes a secret.

import { checkDatabase } from "@/db";
import { roadGuardDatabaseAvailable } from "@/db/roadguard";
import { describeAiStatus, readAiConfig } from "@/lib/ai/config";
import { aiUsageSummary } from "@/lib/ai/usage";
import { resolveProviderId } from "@/lib/geo/providers/chain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const database = await checkDatabase();
  return Response.json(
    {
      generatedAt: new Date().toISOString(),
      geographic: {
        provider: resolveProviderId(),
        serviceConfigured: Boolean(process.env.GEO_SERVICE_URL),
      },
      ai: describeAiStatus(readAiConfig(), aiUsageSummary().lastSuccessfulRequestAt !== null),
      database,
      roadGuard: {
        storageConfigured: roadGuardDatabaseAvailable(),
        submissionConfigured: Boolean(process.env.ROADGUARD_SUBMIT_TOKEN),
        moderationConfigured: Boolean(process.env.ROADGUARD_MODERATION_TOKEN),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
