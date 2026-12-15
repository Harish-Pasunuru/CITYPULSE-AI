"use client";

// Single location control used by both the top bar and the Command Center.
//
// It offers four ways to choose where the city is:
//   1. worldwide search (Open-Meteo geocoding, via /api/geocoding);
//   2. a bundled preset city (quick access);
//   3. the device's current position (explicit user action only);
//   4. a recent query (local history).
// Nothing is ever substituted silently: a failed search shows an error + retry, an
// empty result shows "no match", and GPS failures are explained rather than ignored.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Clock, LocateFixed, MapPin, Search, X } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { CITY_LIST } from "@/lib/cities";
import { countryAlias, isSearchableQuery, normalizeQuery, searchLocations } from "@/lib/geocoding";
import { locationFromPreset, locationFromSearch, locationLabel, locationSubtitle } from "@/lib/location";
import { geolocationPermissionStatus, supportsGeolocation } from "@/lib/geolocation";
import { pushRecentSearch, readRecentSearches } from "@/lib/recentSearches";
import type { ActiveLocation, GeocodingResult } from "@/lib/types";

const SEARCH_DEBOUNCE_MS = 260;

export function LocationSelector({ variant = "compact", className = "" }: { variant?: "compact" | "panel"; className?: string }) {
  const activeLocation = useAppStore((s) => s.activeLocation);
  const setActiveLocation = useAppStore((s) => s.setActiveLocation);
  const locateHere = useAppStore((s) => s.locateHere);
  const cityId = useAppStore((s) => s.cityId);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [retryToken, setRetryToken] = useState(0);
  const [recent, setRecent] = useState<string[]>(() => readRecentSearches());
  const [permission, setPermission] = useState<"prompt" | "granted" | "denied" | "unsupported">("prompt");

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const isPanel = variant === "panel";

  const close = useCallback(() => {
    setOpen(false);
    controllerRef.current?.abort();
    if (timerRef.current) globalThis.clearTimeout(timerRef.current);
  }, []);

  const openPanel = useCallback(() => {
    setOpen(true);
    setPermission(supportsGeolocation() ? "prompt" : "unsupported");
    globalThis.setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const normalizedQuery = normalizeQuery(query);
  const searchable = isSearchableQuery(normalizedQuery);
  const visibleResults = searchable ? results : [];
  const visibleError = searchable ? error : null;
  const visibleLoading = searchable ? loading : false;
  const countryContext = countryAlias(query);
  const distinctCountries = useMemo(
    () => (searchable ? new Set(results.map((result) => result.country).filter(Boolean)).size : 0),
    [results, searchable],
  );

  // Debounced worldwide search; a new keystroke aborts the previous request.
  useEffect(() => {
    if (!searchable) {
      controllerRef.current?.abort();
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    if (timerRef.current) globalThis.clearTimeout(timerRef.current);
    timerRef.current = globalThis.setTimeout(() => {
      setLoading(true);
      setError(null);
      void searchLocations(normalizedQuery, { signal: controller.signal, limit: 8 })
        .then((found) => {
          if (controller.signal.aborted) return;
          setResults(found);
          setActiveIndex(found.length > 0 ? 0 : -1);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setResults([]);
          setError(err instanceof Error ? err.message : "Search failed.");
          setActiveIndex(-1);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      if (timerRef.current) globalThis.clearTimeout(timerRef.current);
      controller.abort();
    };
  }, [normalizedQuery, searchable, retryToken]);

  const choose = useCallback(
    (location: ActiveLocation) => {
      setActiveLocation(location);
      pushRecentSearch(location.name);
      setRecent(readRecentSearches());
      setQuery("");
      setResults([]);
      close();
    },
    [close, setActiveLocation],
  );

  const choosePreset = useCallback(
    (profileId: string) => {
      const profile = CITY_LIST.find((entry) => entry.id === profileId);
      if (!profile) return;
      choose(locationFromPreset(profile));
    },
    [choose],
  );

  const visibleRows = visibleResults;

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(visibleRows.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(-1, index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = visibleRows[activeIndex];
      if (chosen) choose(locationFromSearch(chosen));
      else if (searchable) {
        pushRecentSearch(query);
        setRecent(readRecentSearches());
        setQuery("");
        close();
      }
    } else if (event.key === "Tab") {
      close();
    }
  };

  const trigger = (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={`Active location: ${locationLabel(activeLocation)}. Change location.`}
      onClick={() => (open ? close() : openPanel())}
      className={`location-trigger flex h-9 items-center gap-2 rounded-xl border border-cyan-300/15 bg-cyan-400/[0.06] px-2.5 transition hover:border-cyan-300/30 ${isPanel ? "w-full" : "min-w-0 w-full"} ${className}`}
    >
      <MapPin className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold text-white">{activeLocation.name}</span>
        <span className="block truncate text-[10px] text-slate-400">{locationSubtitle(activeLocation)}</span>
      </span>
      <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
  );

  return (
    <div ref={rootRef} className="relative">
      {trigger}
      {open ? (
        <div
          role="dialog"
          aria-label="Choose a location"
          className={`absolute z-50 mt-2 overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#061426]/98 shadow-2xl shadow-black/60 backdrop-blur-xl ${isPanel ? "w-full" : "w-[20rem] max-w-[calc(100vw-2rem)]"}`}
        >
          <div className="flex items-center gap-2 border-b border-cyan-300/10 px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded={visibleRows.length > 0}
              aria-controls="location-search-results"
              aria-autocomplete="list"
              aria-label="Search for a city, town or village worldwide"
              placeholder="Search city, town or village…"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            {visibleLoading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-300/30 border-t-cyan-300" aria-hidden="true" />
            ) : query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="rounded p-1 text-slate-500 hover:text-slate-300">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {countryContext ? (
            <p className="px-3 py-1.5 text-[10px] leading-snug text-cyan-200/80">
              Country search: <span className="font-medium">{countryContext}</span> — pick a city below. A country is not a single simulation location.
            </p>
          ) : null}
          {distinctCountries > 1 && searchable && !visibleLoading && !visibleError ? (
            <p className="px-3 py-1.5 text-[10px] leading-snug text-amber-200/80">
              Results span {distinctCountries} countries — choose the exact place; nothing is selected automatically.
            </p>
          ) : null}
          <div className="max-h-[22rem] overflow-y-auto py-1.5">
            <button
              type="button"
              onClick={() => void locateHere()}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-cyan-300/8"
            >
              <LocateFixed className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-100">Use my current location</span>
                <span className="block truncate text-[11px] text-slate-400">
                  {permission === "denied"
                    ? "Permission denied — allow location access in the browser to use this."
                    : permission === "unsupported"
                      ? "This browser does not expose the Geolocation API."
                      : "Requests device permission once; nothing is stored automatically."}
                </span>
              </span>
            </button>

            {recent.length > 0 ? (
              <div className="mt-1 px-3 pb-1 pt-2">
                <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-slate-500">
                  <Clock className="h-3 w-3" aria-hidden="true" /> Recent searches
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {recent.map((entry) => (
                    <button
                      key={entry}
                      type="button"
                      onClick={() => setQuery(entry)}
                      className="rounded-full border border-cyan-300/15 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-300/35 hover:text-white"
                    >
                      {entry}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <p className="px-3 pb-1 pt-2 text-[10px] uppercase tracking-[0.16em] text-slate-500">Bundled cities</p>
            <ul className="space-y-0.5 px-1.5 pb-1">
              {CITY_LIST.slice(0, 6).map((profile, index) => (
                <li key={profile.id}>
                  <button
                    type="button"
                    onClick={() => choosePreset(profile.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
                      profile.id === cityId ? "bg-cyan-300/10 text-cyan-200" : "text-slate-300 hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="truncate">{profile.name}</span>
                    <span className="ml-auto truncate text-[10px] text-slate-500">{profile.state}</span>
                  </button>
                </li>
              ))}
            </ul>

            {isSearchableQuery(query) ? (
              <div className="px-2 pb-2 pt-1">
                <p className="px-2 pb-1 text-[10px] uppercase tracking-[0.16em] text-slate-500">
                  {visibleError ? "Search failed" : visibleLoading ? "Searching…" : `${visibleResults.length} result${visibleResults.length === 1 ? "" : "s"}`}
                </p>
                {visibleError ? (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-300/20 bg-amber-400/8 px-3 py-2 text-xs text-amber-200" role="alert">
                    <span className="flex-1">{visibleError}</span>
                    <button type="button" onClick={() => setRetryToken((token) => token + 1)} className="font-medium underline">
                      Retry
                    </button>
                  </div>
                ) : visibleLoading && visibleResults.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-slate-500" role="status">Searching the worldwide index…</p>
                ) : visibleRows.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-slate-500">
                    No match for “{normalizeQuery(query)}”. Try a nearby larger town or a different spelling.
                  </p>
                ) : (
                  <ul id="location-search-results" role="listbox" aria-label="Search results" className="space-y-0.5">
                    {visibleRows.map((result, index) => (
                      <li key={result.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={index === activeIndex}
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => choose(locationFromSearch(result))}
                          className={`flex w-full flex-col rounded-xl px-3 py-2 text-left ${
                            index === activeIndex ? "bg-cyan-300/10" : "hover:bg-white/[0.04]"
                          }`}
                        >
                          <span className="truncate text-sm text-slate-100">{result.name}</span>
                          {result.country ? (
                            <span className="shrink-0 rounded-full border border-cyan-300/15 bg-cyan-400/[0.07] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-cyan-200/90">
                              {result.country}
                            </span>
                          ) : null}
                          <span className="truncate text-[11px] text-slate-400">
                            {[result.admin1, result.country].filter(Boolean).join(" · ")}
                          </span>
                          <span className="mt-0.5 block text-[10px] tabular-nums text-slate-500">
                            {result.latitude.toFixed(3)}, {result.longitude.toFixed(3)}
                            {result.elevationM !== null ? ` · ${Math.round(result.elevationM)} m` : ""}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
