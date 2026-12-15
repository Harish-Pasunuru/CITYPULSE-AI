// Thin browser-side client for the AI routes.
//
// Only these endpoints exist; the API key never reaches the browser because the route handlers
// call AiCredits server-side. Failures surface as plain Errors that the UI can display.

import type { AiStatusDescriptor } from "./config";
import type { AiUsage } from "./types";
import type { AnalysisInput } from "./validation";

export interface AnalysisResult {
  analysis: string;
  model: string;
  dataStatus: "real-geographic" | "procedural-representative" | "unavailable";
  usage: AiUsage | null;
}

export async function fetchAiHealth(signal?: AbortSignal): Promise<AiStatusDescriptor | null> {
  try {
    const response = await fetch("/api/ai/health", { signal, cache: "no-store" });
    if (!response.ok) return null;
    const payload = (await response.json()) as Partial<AiStatusDescriptor>;
    if (!payload || typeof payload.state !== "string") return null;
    return {
      state: payload.state,
      configured: Boolean(payload.configured),
      providerVerified: Boolean(payload.providerVerified),
      model: typeof payload.model === "string" ? payload.model : "",
      baseUrl: typeof payload.baseUrl === "string" ? payload.baseUrl : "",
      maxOutputTokens: typeof payload.maxOutputTokens === "number" ? payload.maxOutputTokens : 0,
      message: typeof payload.message === "string" ? payload.message : "",
    };
  } catch {
    return null;
  }
}

export async function requestAnalysis(input: AnalysisInput, signal?: AbortSignal): Promise<AnalysisResult> {
  const response = await fetch("/api/ai/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    analysis?: string;
    model?: string;
    error?: string;
    context?: { dataStatus?: string };
    usage?: AnalysisResult["usage"];
  };
  if (!response.ok || !payload.ok || !payload.analysis) {
    throw new Error(payload.error ?? `The analysis service responded with HTTP ${response.status}.`);
  }
  return {
    analysis: payload.analysis,
    model: payload.model ?? "",
    dataStatus: (payload.context?.dataStatus as AnalysisResult["dataStatus"]) ?? "unavailable",
    usage: payload.usage ?? null,
  };
}
