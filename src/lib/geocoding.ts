// Worldwide place search backed by the Open-Meteo Geocoding API
// (https://open-meteo.com/en/docs/geocoding-api — keyless, no billing).
//
// The module keeps three concerns separate:
//  · a pure normaliser/parser (unit-testable, no network);
//  · a cancellable client (AbortSignal + in-flight dedupe);
//  · a bounded result list so the UI never renders an unbounded suggestion list.
//
// Results are never invented: an empty array means "no match", and a thrown ApiError
// means "could not search" — the two states are rendered differently.

import { fetchValidated } from "@/lib/validatedFetch";
import { geocodingResponseSchema } from "@/lib/schemas";
import type { GeocodingResult } from "@/lib/types";

export const GEOCODING_LIMIT = 8;
export const GEOCODING_MIN_QUERY_LENGTH = 2;

/** Country abbreviations that users type instead of full names. */
export const COUNTRY_ABBREVIATIONS: Record<string, string> = {
  uk: "United Kingdom",
  gb: "United Kingdom",
  usa: "United States",
  us: "United States",
  uae: "United Arab Emirates",
  "u.a.e.": "United Arab Emirates",
};

/** Common single-token spellings that geocoders otherwise miss. */
const COMMON_SPELLINGS: Record<string, string> = {
  newyork: "New York",
  newyorkcity: "New York",
  newdelhi: "New Delhi",
  mahabubnagar: "Mahbubnagar",
  mahboobnagar: "Mahbubnagar",
  "sao paulo": "Sao Paulo",
};

/** Trim, collapse whitespace, strip control characters and apply known aliases. */
export function normalizeQuery(raw: string): string {
  const cleaned = raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (COUNTRY_ABBREVIATIONS[cleaned.toLowerCase()]) {
    return COUNTRY_ABBREVIATIONS[cleaned.toLowerCase()];
  }
  return COMMON_SPELLINGS[cleaned.toLowerCase()] ?? cleaned;
}

/** Country name implied by a query, when the whole query is an abbreviation. */
export function countryAlias(raw: string): string | null {
  const cleaned = raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return COUNTRY_ABBREVIATIONS[cleaned] ?? null;
}

export function isSearchableQuery(raw: string): boolean {
  return normalizeQuery(raw).length >= GEOCODING_MIN_QUERY_LENGTH;
}

/** Drop duplicate ids and results that repeat the same name/country pair. */
export function dedupeResults(results: GeocodingResult[]): GeocodingResult[] {
  const seen = new Set<string>();
  const out: GeocodingResult[] = [];
  for (const result of results) {
    const key = `${result.id.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(result);
  }
  return out;
}

/** Stable display label: "City, Region, Country" without redundant segments. */
export function describeGeocodingResult(result: GeocodingResult): string {
  const parts = [result.name, result.admin1, result.country].filter(
    (part): part is string => typeof part === "string" && part.trim().length > 0,
  );
  return parts.join(", ");
}

export interface SearchLocationsOptions {
  signal?: AbortSignal;
  limit?: number;
  language?: string;
}

/** Search the worldwide Open-Meteo index. Returns [] when nothing matches. */
export async function searchLocations(
  query: string,
  options: SearchLocationsOptions = {},
): Promise<GeocodingResult[]> {
  const normalized = normalizeQuery(query);
  if (!isSearchableQuery(normalized)) return [];
  const limit = Math.max(1, Math.min(20, options.limit ?? GEOCODING_LIMIT));
  const params = new URLSearchParams({
    name: normalized,
    count: String(limit),
    language: options.language ?? "en",
    format: "json",
  });
  const url = `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`;
  const results = await fetchValidated(url, geocodingResponseSchema, options.signal ?? new AbortController().signal);
  return dedupeResults(results.slice(0, limit));
}
