import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CITY_IDS } from "@/lib/types";
import { CITY_LIST, CITY_PROFILES } from "@/lib/cities";
import { bundledQuakeFeed, bundledWeather } from "@/lib/demo";
import { fetchValidated, ApiError, refreshWeather, refreshEarthquakes } from "@/lib/api";
import { weatherSnapshotSchema, quakeFeedSchema } from "@/lib/schemas";
import { useAppStore } from "@/store/appStore";
import { z } from "zod";

beforeEach(() => {
  useAppStore.setState({ hydrated: true, cache: { weather: {}, quakes: null }, notifications: [], toasts: [], weather: {} });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("multi-city intelligence", () => {
  it("supports at least ten cities with coordinates and default Hyderabad", () => {
    expect(CITY_IDS.length).toBeGreaterThanOrEqual(10);
    expect(CITY_LIST).toHaveLength(10);
    expect(useAppStore.getState().cityId).toBe("hyderabad");
    CITY_LIST.forEach((c) => {
      expect(Math.abs(c.lat)).toBeGreaterThan(0);
      expect(Math.abs(c.lon)).toBeGreaterThan(0);
    });
  });

  it("city selection synchronises the shared state and resets city-specific parameters", () => {
    const store = useAppStore.getState();
    store.setParams({ rainfallIntensityMmH: 90, presetId: "custom" });
    store.setCity("kochi");
    const after = useAppStore.getState();
    expect(after.cityId).toBe("kochi");
    expect(after.params.rainfallIntensityMmH).toBe(50);
    expect(after.params.soilInfiltrationMmH).toBe(CITY_PROFILES.kochi.means.soilMmH);
    expect(after.notifications[0].title).toContain("Kochi");
  });

  it("switching presets updates rainfall and marks the scenario custom when edited manually", () => {
    const store = useAppStore.getState();
    store.applyPreset("light");
    expect(useAppStore.getState().params.presetId).toBe("light");
    store.setParams({ rainfallIntensityMmH: 33 });
    expect(useAppStore.getState().params.presetId).toBe("custom");
  });
});

describe("offline demonstration data", () => {
  it("bundled weather is a valid, labelled snapshot for every city", () => {
    CITY_IDS.forEach((id) => {
      const snap = bundledWeather(id);
      expect(weatherSnapshotSchema.safeParse(snap).success).toBe(true);
      expect(snap.source).toMatch(/bundled/i);
    });
  });

  it("bundled earthquake feed is valid and labelled as a bundled snapshot", () => {
    const feed = bundledQuakeFeed();
    expect(quakeFeedSchema.safeParse(feed).success).toBe(true);
    expect(feed.events.length).toBeGreaterThan(0);
    expect(feed.sourceLabel).toMatch(/bundled/i);
  });

  it("demonstration mode shows demo status without any network request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    useAppStore.getState().setPreferences({ demoMode: true });
    await refreshWeather("delhi");
    await refreshEarthquakes();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().weather.delhi?.status).toBe("demo");
    expect(useAppStore.getState().quakes.status).toBe("demo");
    useAppStore.getState().setPreferences({ demoMode: false });
  });
});

describe("API failure handling", () => {
  it("never reports connected when the request fails; falls back to bundled data", async () => {
    useAppStore.getState().setPreferences({ demoMode: false });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("network down"));
    await refreshWeather("pune");
    const state = useAppStore.getState().weather.pune!;
    expect(state.status).not.toBe("connected");
    expect(["api-unavailable", "offline"]).toContain(state.status);
    expect(state.origin).toBe("bundled");
    expect(state.data).not.toBeNull();
    expect(state.error).toBeTruthy();
  });

  it("shows cached data with a cached status when a previous live response exists", async () => {
    useAppStore.getState().setPreferences({ demoMode: false });
    useAppStore.getState().cacheWeather("pune", bundledWeather("pune"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("oops", { status: 502 }));
    await refreshWeather("pune");
    const state = useAppStore.getState().weather.pune!;
    expect(state.status).toBe("cached");
    expect(state.origin).toBe("cached");
  });

  it("rejects responses that fail schema validation", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ wrong: true }), { status: 200 }));
    await expect(fetchValidated("/api/weather?city=pune", weatherSnapshotSchema, new AbortController().signal)).rejects.toBeInstanceOf(ApiError);
  });

  it("aborts requests when the caller cancels", async () => {
    const controller = new AbortController();
    vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    });
    const pending = fetchValidated("/api/earthquakes", z.any(), controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow();
  });

  it("a schema-valid live response becomes connected and is cached", async () => {
    useAppStore.getState().setPreferences({ demoMode: false });
    const live = { ...bundledWeather("chennai"), source: "Open-Meteo forecast API", fetchedAt: new Date().toISOString() };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(live), { status: 200, headers: { "content-type": "application/json" } }));
    await refreshWeather("chennai");
    const state = useAppStore.getState().weather.chennai!;
    expect(state.status).toBe("connected");
    expect(state.origin).toBe("live");
    expect(useAppStore.getState().cache.weather.chennai).toBeDefined();
  });
});
