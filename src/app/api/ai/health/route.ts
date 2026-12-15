// GET /api/ai/health
//
// Reports configuration and usage. Deliberately exposes no key, no raw provider payload and no
// environment dump: the UI only needs to know whether the feature is ready, which model is used
// and whether anything has been spent this session.

import { describeAiStatus, readAiConfig } from "@/lib/ai/config";
import { aiUsageSummary } from "@/lib/ai/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const config = readAiConfig();
  const usage = aiUsageSummary();
  const status = describeAiStatus(config, usage.lastSuccessfulRequestAt !== null);
  if (!config.configured) {
    return Response.json(
      { ...status, enabled: config.enabled, usage: { requests: usage.requests, promptTokens: 0, completionTokens: 0, estimatedTokens: 0, lastSuccessfulRequestAt: null, recent: [] } },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json(
    {
      ...status,
      enabled: config.enabled,
      maxInputChars: config.maxInputChars,
      maxMessages: config.maxMessages,
      usage: {
        requests: usage.requests,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        estimatedTokens: usage.estimatedTokens,
        lastSuccessfulRequestAt: usage.lastSuccessfulRequestAt,
        recent: usage.recent.map((record) => ({
          at: record.at,
          model: record.model,
          promptChars: record.promptChars,
          completionChars: record.completionChars,
          promptTokens: record.promptTokens,
          completionTokens: record.completionTokens,
        })),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
