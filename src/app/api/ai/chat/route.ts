// POST /api/ai/chat
//
// User-triggered conversational analysis. The request never runs automatically: the UI only
// calls this endpoint from an explicit send action. The server enforces message/character
// limits, a rolling per-scope rate limit and a small concurrency cap before any paid call.

import { readAiConfig, describeAiStatus } from "@/lib/ai/config";
import { completeChat } from "@/lib/ai/client";
import { validateChatPayload } from "@/lib/ai/validation";
import { AI_SYSTEM_PROMPT, buildTaskPrompt } from "@/lib/ai/prompts";
import { buildAiContext } from "@/lib/ai/context";
import { findDifferentCityMention } from "@/lib/ai/location-guard";
import { acquireConcurrencySlot, consumeRateLimit } from "@/lib/ai/rate-limit";
import { recordAiCall } from "@/lib/ai/usage";
import { AiError, AI_ERROR_MESSAGES } from "@/lib/ai/types";
import { clientScope, errorStatus, json, publicError, readJson } from "@/lib/ai/route-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = { maxRequests: 12, windowMs: 60_000 };
const MAX_CONCURRENT = 2;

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

  let validated;
  try {
    validated = validateChatPayload(payload, { maxChars: config.maxInputChars, maxMessages: config.maxMessages });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Invalid request." }, 400);
  }

  const selectedCity = validated.context.location.city;
  const question = lastUserMessage(validated.messages);
  const differentCity = findDifferentCityMention(question, selectedCity);
  if (differentCity) {
    return json({
      ok: true,
      reply: `This conversation is using data for ${selectedCity}. You asked about ${differentCity}; I will not present ${selectedCity}'s results as data for ${differentCity}. Select ${differentCity} in the dashboard and start a new conversation to analyze it.`,
      model: "City context safeguard",
      usage: null,
      contextMismatch: true,
    });
  }
  const context = buildAiContext(validated.context);

  const scope = clientScope(request);
  if (consumeRateLimit(scope, RATE_LIMIT)) {
    return json({ ok: false, error: "Too many AI requests. Please wait a minute." }, 429);
  }
  const release = acquireConcurrencySlot(MAX_CONCURRENT);
  if (!release) return json({ ok: false, error: "The AI service is busy. Please try again in a moment." }, 503);

  try {
    const conversation = validated.messages.filter((message) => message.role !== "system");
    let lastUserIndex = -1;
    for (let index = 0; index < conversation.length; index += 1) {
      if (conversation[index].role === "user") lastUserIndex = index;
    }
    if (lastUserIndex >= 0) {
      conversation[lastUserIndex] = {
        ...conversation[lastUserIndex],
        content: buildTaskPrompt({ context, question, topic: validated.topic }),
      };
    }
    const completion = await completeChat(config, {
      systemPrompt: AI_SYSTEM_PROMPT,
      messages: conversation,
      signal: request.signal,
    });
    recordAiCall({
      at: new Date().toISOString(),
      model: completion.model,
      promptChars: validated.chars,
      completionChars: completion.text.length,
      promptTokens: completion.usage.promptTokens,
      completionTokens: completion.usage.completionTokens,
    });
    return json({
      ok: true,
      reply: completion.text,
      model: completion.model,
      usage: completion.usage,
      finishReason: completion.finishReason,
    });
  } catch (error) {
    if (error instanceof AiError) {
      if (error.kind === "cancelled") return json({ ok: false, error: AI_ERROR_MESSAGES.cancelled }, 499);
      return json({ ok: false, error: publicError(error.kind), kind: error.kind }, errorStatus(error.kind));
    }
    return json({ ok: false, error: "The AI request could not be completed." }, 500);
  } finally {
    release();
  }
}

function lastUserMessage(messages: Array<{ role: string; content: string }>): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "user") return messages[index].content;
  }
  return messages[messages.length - 1]?.content ?? "";
}
