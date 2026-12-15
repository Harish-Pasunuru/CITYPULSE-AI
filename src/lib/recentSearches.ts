// Small, versioned history of worldwide-search queries. Stored locally only —
// nothing is sent to a server, and duplicates/empties are dropped.

import { readVersioned, writeVersioned } from "@/lib/storage";

export const RECENT_SEARCHES_KEY = "citypulse.recentSearches";
export const RECENT_SEARCHES_VERSION = 1;
export const MAX_RECENT_SEARCHES = 6;

function parseList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim().slice(0, 80);
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
    seen.add(trimmed.toLowerCase());
    out.push(trimmed);
    if (out.length >= MAX_RECENT_SEARCHES) break;
  }
  return out;
}

export function readRecentSearches(): string[] {
  return readVersioned(RECENT_SEARCHES_KEY, RECENT_SEARCHES_VERSION, parseList, []).value;
}

/** Returns the updated list (newest first). */
export function pushRecentSearch(query: string): string[] {
  const trimmed = query.trim().slice(0, 80);
  if (!trimmed) return readRecentSearches();
  const next = [trimmed, ...readRecentSearches().filter((entry) => entry.toLowerCase() !== trimmed.toLowerCase())].slice(
    0,
    MAX_RECENT_SEARCHES,
  );
  writeVersioned(RECENT_SEARCHES_KEY, RECENT_SEARCHES_VERSION, next);
  return next;
}
