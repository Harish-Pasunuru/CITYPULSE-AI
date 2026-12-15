// Lightweight, React-free request core shared by the API client and the geocoding
// client. Keeping this separate means search can be tested (and imported) without
// pulling the Zustand store into the module graph.

import { z } from "zod";

export class ApiError extends Error {
  readonly kind: "api-unavailable" | "offline";
  constructor(message: string, kind: "api-unavailable" | "offline" = "api-unavailable") {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
  }
}

const inFlight = new Map<string, AbortController>();

function beginRequest(key: string): AbortController {
  inFlight.get(key)?.abort();
  const controller = new AbortController();
  inFlight.set(key, controller);
  return controller;
}

function endRequest(key: string, controller: AbortController): void {
  if (inFlight.get(key) === controller) inFlight.delete(key);
}

export async function fetchValidated<T>(url: string, schema: z.ZodType<T>, signal: AbortSignal): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new ApiError("The browser reports no network connection", "offline");
  }
  const combined = AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
  let response: Response;
  try {
    response = await fetch(url, { signal: combined, cache: "no-store", headers: { Accept: "application/json" } });
  } catch (error) {
    if (signal.aborted) throw error;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    throw new ApiError(`Network request failed: ${(error as Error).message}`, offline ? "offline" : "api-unavailable");
  }
  if (!response.ok) throw new ApiError(`Service responded with HTTP ${response.status}`);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError("Service returned a non-JSON response");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError("Service response failed validation");
  return parsed.data;
}

export const REQUEST_TIMEOUT_MS = 8000;
