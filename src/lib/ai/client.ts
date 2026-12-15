// The only place in the application that talks to AiCredits.
//
// The request is OpenAI-compatible (`POST /chat/completions`) against the configured base URL,
// authenticated with a server-side bearer token. All failure modes are translated into typed
// `AiError`s so the UI can show an honest message without ever leaking the key, the raw provider
// body or internal configuration.

import type { AiRuntimeConfig } from "./config";
import { AiError, type AiCompletion, type AiFailureKind, type AiMessage, type AiUsage } from "./types";

export interface ChatRequestOptions {
  messages: AiMessage[];
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

interface ProviderChoice {
  message?: { content?: unknown };
  finish_reason?: unknown;
}

interface ProviderResponse {
  choices?: ProviderChoice[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
}

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);
const AUTH_STATUS = new Set([401, 403]);
const CREDITS_STATUS = new Set([402, 403]);

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function errorKindForStatus(status: number): { kind: AiFailureKind; retryable: boolean } {
  if (AUTH_STATUS.has(status)) return { kind: "authentication", retryable: false };
  if (CREDITS_STATUS.has(status)) return { kind: "insufficient-credits", retryable: false };
  if (status === 429) return { kind: "rate-limit", retryable: true };
  if (status >= 500) return { kind: "provider", retryable: true };
  return { kind: "provider", retryable: false };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** In-flight requests keyed by a stable fingerprint, so repeated clicks share one paid call. */
const inFlight = new Map<string, Promise<AiCompletion>>();

export function fingerprintRequest(config: AiRuntimeConfig, options: ChatRequestOptions): string {
  const payload = JSON.stringify([
    config.baseUrl,
    config.model,
    options.maxTokens ?? config.maxOutputTokens,
    options.systemPrompt ?? "",
    options.messages,
  ]);
  let hash = 0x811c9dc5;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${config.model}:${hash.toString(16)}`;
}

/**
 * Send one chat completion. Retries at most once, and only for transient failures (rate limit
 * or 5xx). Authentication and credit failures are never retried: repeating them cannot help.
 */
export async function completeChat(config: AiRuntimeConfig, options: ChatRequestOptions): Promise<AiCompletion> {
  const maxTokens = Math.min(config.maxOutputTokens, Math.max(64, options.maxTokens ?? config.maxOutputTokens));
  const key = fingerprintRequest(config, { ...options, maxTokens });
  const existing = inFlight.get(key);
  if (existing) return existing;

  const run = (async (): Promise<AiCompletion> => {
    const messages = [
      ...(options.systemPrompt ? [{ role: "system" as const, content: options.systemPrompt }] : []),
      ...options.messages,
    ];
    const body = {
      model: config.model,
      messages,
      max_tokens: maxTokens,
      temperature: options.temperature ?? 0.3,
      stream: false,
    };

    let attempt = 0;
    for (;;) {
      attempt += 1;
      let response: Response;
      try {
        response = await fetch(`${config.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey ?? ""}`,
          },
          body: JSON.stringify(body),
          signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(config.timeoutMs)]) : AbortSignal.timeout(config.timeoutMs),
        });
      } catch (error) {
        const aborted = error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
        if (aborted && options.signal?.aborted) throw new AiError("cancelled", "The request was cancelled.", null, false);
        throw new AiError(aborted ? "timeout" : "provider", aborted ? "The AI provider did not respond in time." : "Could not reach the AI provider.", null, !aborted);
      }

      if (!response.ok) {
        const { kind, retryable } = errorKindForStatus(response.status);
        if (retryable && attempt === 1 && !options.signal?.aborted) {
          await sleep(400 + Math.random() * 400);
          continue;
        }
        throw new AiError(kind, kindMessage(kind), response.status, retryable);
      }

      const payload = (await response.json().catch(() => ({}))) as ProviderResponse;
      const choice = payload.choices?.[0];
      const rawText = typeof choice?.message?.content === "string" ? choice.message.content.trim() : "";
      const text = config.apiKey ? rawText.replaceAll(config.apiKey, "[redacted]") : rawText;
      if (!text) throw new AiError("invalid-response", "The AI provider returned an empty response.");
      const usage: AiUsage = {
        promptTokens: numberOrNull(payload.usage?.prompt_tokens),
        completionTokens: numberOrNull(payload.usage?.completion_tokens),
        totalTokens: numberOrNull(payload.usage?.total_tokens),
      };
      return { text, model: config.model, usage, finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : null };
    }
  })();

  inFlight.set(key, run);
  try {
    return await run;
  } finally {
    inFlight.delete(key);
  }
}

function kindMessage(kind: AiFailureKind): string {
  switch (kind) {
    case "authentication":
      return "The AI provider rejected the configured credentials.";
    case "insufficient-credits":
      return "The AI provider reports insufficient credits for this request.";
    case "rate-limit":
      return "The AI provider is rate limiting requests.";
    case "timeout":
      return "The AI provider did not respond in time.";
    default:
      return "The AI provider could not complete this request.";
  }
}
