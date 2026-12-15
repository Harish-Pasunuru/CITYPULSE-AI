// Server-side proxy for the Open-Meteo Geocoding API.
//
// The browser never talks to the provider directly: this route adds a bounded result
// count, a request timeout, a short-lived cache and schema validation, so rapid typing
// cannot turn into unbounded third-party traffic.

import { geocodingResponseSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

const TTL_MS = 10 * 60 * 1000;
const MAX_COUNT = 12;
const cache = new Map<string, { at: number; results: unknown[] }>();

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const query = (params.get("q") ?? "").trim();
  const count = Math.max(1, Math.min(MAX_COUNT, Number(params.get("count") ?? "8") || 8));
  if (query.length < 2) return json({ results: [] });

  const key = `${query.toLowerCase()}:${count}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return json({ results: cached.results });

  const upstream = new URL("https://geocoding-api.open-meteo.com/v1/search");
  upstream.searchParams.set("name", query);
  upstream.searchParams.set("count", String(count));
  upstream.searchParams.set("language", params.get("language") ?? "en");
  upstream.searchParams.set("format", "json");

  try {
    const response = await fetch(upstream, { signal: AbortSignal.timeout(7000), cache: "no-store" });
    if (!response.ok) return json({ error: `Geocoding service responded with HTTP ${response.status}` }, 502);
    const body: unknown = await response.json().catch(() => null);
    // Open-Meteo answers an unknown place with an empty payload (no `results` key).
    // That is a valid "no match", not an outage — never surface it as a 502.
    const payload = body && typeof body === "object" && Array.isArray((body as { results?: unknown }).results)
      ? body
      : { results: [] };
    const parsed = geocodingResponseSchema.parse(payload);
    cache.set(key, { at: Date.now(), results: parsed });
    return json({ results: parsed });
  } catch {
    return json({ error: "Geocoding service unavailable" }, 502);
  }
}
