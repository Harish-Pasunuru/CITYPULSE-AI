// Server-only AiCredits configuration.
//
// The API key is read from the environment at request time and never leaves this module's
// server-side callers: it is not placed in any `NEXT_PUBLIC_*` variable, response payload,
// log line, browser storage or source file. `AI_ENABLED` defaults to false, so a key that is
// present but the feature is not switched on still reports an explicit disabled state.

export const AI_DEFAULT_BASE_URL = "https://aicredits.in/v1";
/** Economical Gemini Flash-class model verified against the live AiCredits catalogue. */
export const AI_DEFAULT_MODEL = "google/gemini-2.5-flash-lite";
export const AI_DEFAULT_MAX_OUTPUT_TOKENS = 800;
export const AI_DEFAULT_TIMEOUT_MS = 30_000;
export const AI_DEFAULT_MAX_INPUT_CHARS = 24_000;
export const AI_DEFAULT_MAX_MESSAGES = 24;

export interface AiRuntimeConfig {
  /** `AI_ENABLED` — the feature switch. */
  enabled: boolean;
  /** True only when the feature is enabled and a key is present. */
  configured: boolean;
  /** The secret. Server-side only; callers must never serialise it. */
  apiKey: string | null;
  baseUrl: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
  maxInputChars: number;
  maxMessages: number;
}

function int(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function trimmed(value: string | undefined, fallback: string): string {
  const candidate = (value ?? "").trim();
  return candidate.length > 0 ? candidate.replace(/\/+$/, "") : fallback;
}

/**
 * Resolve the runtime configuration.
 *
 * `AICREDITS_MODEL` may be changed at any time without editing source; an obviously invalid
 * value is ignored in favour of the economical default rather than silently upgrading to a
 * more expensive model.
 */
export function readAiConfig(env: Record<string, string | undefined> = process.env): AiRuntimeConfig {
  const enabled = (env.AI_ENABLED ?? "false").trim().toLowerCase() === "true";
  const apiKey = (env.AICREDITS_API_KEY ?? "").trim();
  const model = trimmed(env.AICREDITS_MODEL, AI_DEFAULT_MODEL);
  return {
    enabled,
    configured: enabled && apiKey.length > 0,
    apiKey: apiKey.length > 0 ? apiKey : null,
    baseUrl: trimmed(env.AICREDITS_BASE_URL, AI_DEFAULT_BASE_URL),
    model,
    maxOutputTokens: int(env.AI_MAX_OUTPUT_TOKENS, AI_DEFAULT_MAX_OUTPUT_TOKENS, 64, 4_000),
    timeoutMs: int(env.AI_TIMEOUT_MS, AI_DEFAULT_TIMEOUT_MS, 2_000, 120_000),
    maxInputChars: int(env.AI_MAX_INPUT_CHARS, AI_DEFAULT_MAX_INPUT_CHARS, 2_000, 120_000),
    maxMessages: int(env.AI_MAX_MESSAGES, AI_DEFAULT_MAX_MESSAGES, 1, 64),
  };
}

export type AiConfigurationState = "ready" | "disabled" | "not-configured";

export function aiConfigurationState(config: AiRuntimeConfig): AiConfigurationState {
  // "Not configured" wins over a disabled switch: with no key there is nothing to enable, and
  // the UI copy must say what is actually missing.
  if (!config.apiKey) return "not-configured";
  if (!config.enabled) return "disabled";
  return "ready";
}

/** Safe, serialisable description used by the health route and the UI status badge. */
export interface AiStatusDescriptor {
  state: AiConfigurationState;
  configured: boolean;
  providerVerified: boolean;
  model: string;
  baseUrl: string;
  maxOutputTokens: number;
  message: string;
}

function publicBaseUrl(baseUrl: string): string {
  try {
    const url = new URL(baseUrl);
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "configured endpoint";
  }
}

export function describeAiStatus(config: AiRuntimeConfig, providerVerified = false): AiStatusDescriptor {
  const state = aiConfigurationState(config);
  const message =
    state === "ready"
      ? providerVerified
        ? `Configured · a provider request succeeded · ${config.model}`
        : `Configured · provider request not yet verified · ${config.model}`
      : state === "disabled"
        ? "AI provider disabled (AI_ENABLED=false)."
        : "AI provider not configured.";
  return {
    state,
    configured: state === "ready",
    providerVerified: state === "ready" && providerVerified,
    model: config.model,
    baseUrl: publicBaseUrl(config.baseUrl),
    maxOutputTokens: config.maxOutputTokens,
    message,
  };
}
