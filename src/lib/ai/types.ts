// Shared AiCredits types. Nothing in this module knows the API key.

export type AiMessageRole = "system" | "user" | "assistant";

export interface AiMessage {
  role: AiMessageRole;
  content: string;
}

export interface AiUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

export interface AiCompletion {
  text: string;
  model: string;
  usage: AiUsage;
  finishReason: string | null;
}

export type AiFailureKind =
  | "not-configured"
  | "disabled"
  | "authentication"
  | "insufficient-credits"
  | "rate-limit"
  | "timeout"
  | "cancelled"
  | "provider"
  | "invalid-response";

export class AiError extends Error {
  readonly kind: AiFailureKind;
  readonly status: number | null;
  readonly retryable: boolean;

  constructor(kind: AiFailureKind, message: string, status: number | null = null, retryable = false) {
    super(message);
    this.name = "AiError";
    this.kind = kind;
    this.status = status;
    this.retryable = retryable;
  }
}

/** Human-readable, non-sensitive copy for each failure class. */
export const AI_ERROR_MESSAGES: Record<AiFailureKind, string> = {
  "not-configured": "AI provider not configured.",
  disabled: "AI provider is disabled. Set AI_ENABLED=true to use it.",
  authentication: "The AI provider rejected the configured credentials.",
  "insufficient-credits": "The AI provider reports insufficient credits for this request.",
  "rate-limit": "The AI provider is rate limiting requests. Please try again shortly.",
  timeout: "The AI provider did not respond in time.",
  cancelled: "The request was cancelled before it completed.",
  provider: "The AI provider could not complete this request.",
  "invalid-response": "The AI provider returned an unexpected response.",
};

export interface AiCallRecord {
  at: string;
  model: string;
  promptChars: number;
  completionChars: number;
  promptTokens: number | null;
  completionTokens: number | null;
}
