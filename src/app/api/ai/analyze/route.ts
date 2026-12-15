// POST /api/ai/analyze
//
// Produces a structured, source-aware explanation of the current scenario. The payload is the
// same compact summary the UI already renders (never raw device state), so the analysis can be
// reproduced from the numbers on screen and cannot quietly claim measurements that do not exist.

import { readAiConfig, describeAiStatus } from "@/lib/ai/config";
import { completeChat } from "@/lib/ai/client";
import { validateAnalysisPayload, type AnalysisInput } from "@/lib/ai/validation";
import { AI_SYSTEM_PROMPT, buildTaskPrompt } from "@/lib/ai/prompts";
import { buildAiContext } from "@/lib/ai/context";
import { acquireConcurrencySlot, consumeRateLimit } from "@/lib/ai/rate-limit";
import { recordAiCall } from "@/lib/ai/usage";
import { AiError } from "@/lib/ai/types";
import { clientScope, errorStatus, json, publicError, readJson } from "@/lib/ai/route-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = { maxRequests: 8, windowMs: 60_000 };
const MAX_CONCURRENT = 1;

export async function POST(request: Request): Promise<Response> {
  const config = readAiConfig();
  if (!config.configured) {
    const status = describeAiStatus(config);
    return json({ ok: false, state: status.state, message: status.message });
  }

  let payload: unknown;
  try {
    payload = await readJson(request);
  } catch (error) {
    if (error instanceof AiError) return json({ ok: false, error: error.message }, 400);
    return json({ ok: false, error: "The request body could not be read." }, 400);
  }

  let input: AnalysisInput;
  try {
    input = validateAnalysisPayload(payload);
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Invalid analysis payload." }, 400);
  }

  if (consumeRateLimit(clientScope(request), RATE_LIMIT)) {
    return json({ ok: false, error: "Too many AI requests. Please wait a minute." }, 429);
  }
  const release = acquireConcurrencySlot(MAX_CONCURRENT);
  if (!release) return json({ ok: false, error: "The AI service is busy. Please try again in a moment." }, 503);

  try {
    const context = buildAiContext({
      location: input.location,
      dataset: input.dataset ?? null,
      weather: input.weather ?? null,
      scenario: input.scenario,
      zones: input.zones,
    });
    const completion = await completeChat(config, {
      systemPrompt: AI_SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildTaskPrompt({ context, question: "", topic: "analysis" }) }],
      signal: request.signal,
    });
    recordAiCall({
      at: new Date().toISOString(),
      model: completion.model,
      promptChars: JSON.stringify(context).length,
      completionChars: completion.text.length,
      promptTokens: completion.usage.promptTokens,
      completionTokens: completion.usage.completionTokens,
    });
    return json({
      ok: true,
      analysis: completion.text,
      model: completion.model,
      usage: completion.usage,
      context: {
        dataStatus: context.dataStatus,
        release: context.realFeatures.release,
        approximateCoordinates: context.location.approximateCoordinates,
      },
    });
  } catch (error) {
    if (error instanceof AiError) {
      if (error.kind === "cancelled") return json({ ok: false, error: "The request was cancelled." }, 499);
      return json({ ok: false, error: publicError(error.kind), kind: error.kind }, errorStatus(error.kind));
    }
    return json({ ok: false, error: "The analysis could not be produced." }, 500);
  } finally {
    release();
  }
}
