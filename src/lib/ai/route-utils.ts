import type { AiFailureKind } from "./types";

export function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function clientScope(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function readJson(request: Request): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > 250_000) {
    throw new Error("Request body is too large.");
  }
  const text = await request.text();
  if (text.length > 250_000) throw new Error("Request body is too large.");
  if (!text.trim()) throw new Error("Request body is empty.");
  return JSON.parse(text) as unknown;
}

export function errorStatus(kind: AiFailureKind): number {
  switch (kind) {
    case "authentication":
      return 502;
    case "insufficient-credits":
      return 502;
    case "rate-limit":
      return 429;
    case "timeout":
      return 504;
    case "cancelled":
      return 499;
    case "provider":
      return 502;
    case "invalid-response":
      return 502;
    case "not-configured":
    case "disabled":
      return 503;
  }
}

export function publicError(kind: AiFailureKind): string {
  switch (kind) {
    case "authentication":
      return "The AI provider rejected the configured credentials.";
    case "insufficient-credits":
      return "The AI provider reports insufficient credits.";
    case "rate-limit":
      return "The AI provider is rate limiting requests. Please try again shortly.";
    case "timeout":
      return "The AI provider did not respond in time.";
    case "cancelled":
      return "The request was cancelled.";
    case "provider":
      return "The AI provider could not complete this request.";
    case "invalid-response":
      return "The AI provider returned an unexpected response.";
    case "not-configured":
      return "AI provider not configured.";
    case "disabled":
      return "AI provider is disabled.";
  }
}
