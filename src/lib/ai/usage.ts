// Lightweight usage accounting.
//
// The provider bills per token, so every completed call is recorded in memory (process-local,
// reset on restart) for cost visibility and for the health endpoint. Nothing here is a
// substitute for provider-side billing; it exists so an unexpectedly expensive session is
// visible in logs and the UI rather than discovered on an invoice.

import type { AiCallRecord } from "./types";

const MAX_RECORDS = 200;
const records: AiCallRecord[] = [];
let totalPromptTokens = 0;
let totalCompletionTokens = 0;
let totalRequests = 0;
let lastSuccessfulRequestAt: string | null = null;

export function recordAiCall(record: AiCallRecord): void {
  records.push(record);
  if (records.length > MAX_RECORDS) records.splice(0, records.length - MAX_RECORDS);
  totalRequests += 1;
  lastSuccessfulRequestAt = record.at;
  totalPromptTokens += record.promptTokens ?? 0;
  totalCompletionTokens += record.completionTokens ?? 0;
}

export interface AiUsageSummary {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  estimatedTokens: number;
  lastSuccessfulRequestAt: string | null;
  recent: AiCallRecord[];
}

export function aiUsageSummary(): AiUsageSummary {
  return {
    requests: totalRequests,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    estimatedTokens: totalPromptTokens + totalCompletionTokens,
    lastSuccessfulRequestAt,
    recent: records.slice(-10),
  };
}

export function resetAiUsage(): void {
  records.length = 0;
  totalPromptTokens = 0;
  totalCompletionTokens = 0;
  totalRequests = 0;
  lastSuccessfulRequestAt = null;
}
