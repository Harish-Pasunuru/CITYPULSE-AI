// Single application state store (Zustand). Holds shared state for city, simulation parameters,
// interventions, timeline, selection, layers, camera, scenarios, preferences, data connections,
// notifications, toasts and presentation mode. Derived simulation results are NOT stored here;
// they are computed centrally by src/hooks/useSimulation.ts from this state.

import { create } from "zustand";
import { detectCurrentLocation, isLowAccuracy } from "@/lib/geolocation";
import { locationFromProfile, locationFromReading, sameCoordinates } from "@/lib/location";
import { CITY_PROFILES } from "@/lib/cities";
import {
  applyRainPreset,
  defaultParamsForCity,
  presetIdFor,
  ZERO_INTERVENTIONS,
} from "@/lib/simulation/presets";
import {
  createScenario,
  duplicateScenario,
  parseScenarioList,
  SCENARIO_SCHEMA_VERSION,
  SCENARIO_STORAGE_KEY,
} from "@/lib/scenarios";
import { parsePreferences, DEFAULT_PREFERENCES, PREFERENCES_KEY, PREFERENCES_VERSION } from "@/lib/preferences";
import { DEFAULT_SESSION, parseCache, parseSession, type PersistedSession } from "@/lib/schemas";
import { readVersioned, writeVersioned } from "@/lib/storage";
import type {
  AppNotification,
  CacheShape,
  CameraCommand,
  HazardRecord,
  ActiveLocation,
  CityId,
  DataState,
  Interventions,
  LayerKey,
  LayerState,
  ObjectSelection,
  PlaybackSpeed,
  Preferences,
  QuakeFeed,
  Scenario,
  SimulationParams,
  Toast,
  ViewId,
  WeatherSnapshot,
  NotificationCategory,
} from "@/lib/types";

export const CACHE_KEY = "citypulse.cache";
export const CACHE_VERSION = 1;
/** Remembers the selected city and last view so a refresh restores the user's context. */
export const SESSION_KEY = "citypulse.session";
export const SESSION_VERSION = 1;
const MAX_NOTIFICATIONS = 60;
const EMPTY_CACHE: CacheShape = { weather: {}, quakes: null };

function emptyData<T>(source: string): DataState<T> {
  return { status: "idle", origin: "none", data: null, source, lastSuccessAt: null, error: null };
}

export interface PresentationState {
  active: boolean;
  step: number;
}

export interface AppStore {
  hydrated: boolean;
  view: ViewId;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  paletteOpen: boolean;
  settingsOpen: boolean;
  notificationsOpen: boolean;

  cityId: CityId;
  /** Single authoritative location shared by every module (Phase 3). */
  activeLocation: ActiveLocation;
  params: SimulationParams;
  interventions: Interventions;

  timelineStep: number;
  playing: boolean;
  playbackSpeed: PlaybackSpeed;

  selectedZoneIndex: number | null;
  selectedObject: ObjectSelection | null;

  layers: LayerState;
  cameraCommand: { type: CameraCommand; nonce: number };
  freeOrbit: boolean;
  introDone: boolean;

  scenarios: Scenario[];
  scenarioRecovery: string | null;

  prefs: Preferences;
  weather: Partial<Record<string, DataState<WeatherSnapshot>>>;
  quakes: DataState<QuakeFeed>;
  cache: CacheShape;

  notifications: AppNotification[];
  toasts: Toast[];

  /** RoadGuard (Phase 3): proximity awareness over reported hazard records. */
  roadguard: {
    enabled: boolean;
    monitoring: boolean;
    hazards: HazardRecord[];
    fix: { lat: number; lon: number; accuracyM: number; at: string } | null;
    demo: boolean;
  };
  presentation: PresentationState;

  // navigation & panels
  setView: (view: ViewId) => void;
  setSidebarCollapsed: (value: boolean) => void;
  setMobileNavOpen: (value: boolean) => void;
  setPaletteOpen: (value: boolean) => void;
  setSettingsOpen: (value: boolean) => void;
  setNotificationsOpen: (value: boolean) => void;

  // city & simulation
  setCity: (cityId: CityId) => void;
  setRoadguard: (patch: Partial<AppStore["roadguard"]>) => void;
  setActiveLocation: (location: ActiveLocation) => void;
  /** Explicit user action: ask the browser for the current position. */
  locateHere: () => Promise<ActiveLocation | null>;
  setParams: (partial: Partial<SimulationParams>) => void;
  applyPreset: (id: SimulationParams["presetId"]) => void;
  setInterventions: (partial: Partial<Interventions>) => void;
  resetInterventions: () => void;
  setTimelineStep: (step: number) => void;
  setPlaying: (value: boolean) => void;
  setPlaybackSpeed: (speed: PlaybackSpeed) => void;
  resetTimeline: () => void;

  // selection & 3D
  selectZone: (index: number | null) => void;
  setSelectedObject: (selection: ObjectSelection | null) => void;
  toggleLayer: (key: LayerKey) => void;
  setLayer: (key: LayerKey, value: boolean) => void;
  sendCamera: (type: CameraCommand) => void;
  finishIntro: () => void;

  // scenarios
  saveScenario: (name: string) => Scenario;
  duplicateScenarioById: (id: string) => void;
  deleteScenario: (id: string) => void;
  renameScenario: (id: string, name: string) => void;
  loadScenario: (id: string) => void;
  importScenarios: (list: Scenario[]) => number;
  clearScenarioRecovery: () => void;

  // preferences
  setPreferences: (partial: Partial<Preferences>) => void;
  resetPreferences: () => void;

  // data
  setWeather: (key: string, state: DataState<WeatherSnapshot>) => void;
  setQuakes: (state: DataState<QuakeFeed>) => void;
  cacheWeather: (key: string, snapshot: WeatherSnapshot) => void;
  cacheQuakes: (feed: QuakeFeed) => void;

  // notifications & toasts
  notify: (input: { category: NotificationCategory; title: string; message: string; source: string }) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  pushToast: (tone: Toast["tone"], message: string) => void;
  dismissToast: (id: number) => void;

  // presentation
  startPresentation: () => void;
  setPresentationStep: (step: number) => void;
  exitPresentation: () => void;

  hydrate: () => void;
}

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

export const useAppStore = create<AppStore>()((set, get) => {
  const defaultCity = CITY_PROFILES.hyderabad;
  return {
    hydrated: false,
    view: "command",
    sidebarCollapsed: false,
    mobileNavOpen: false,
    paletteOpen: false,
    settingsOpen: false,
    notificationsOpen: false,

    cityId: "hyderabad",
    activeLocation: locationFromProfile(defaultCity),
    params: defaultParamsForCity(defaultCity),
    interventions: ZERO_INTERVENTIONS,

    timelineStep: 0,
    playing: false,
    playbackSpeed: 1,

    selectedZoneIndex: null,
    selectedObject: null,

    layers: DEFAULT_PREFERENCES.defaultLayers,
    cameraCommand: { type: "isometric", nonce: 0 },
    freeOrbit: false,
    introDone: false,

    scenarios: [],
    scenarioRecovery: null,

    prefs: DEFAULT_PREFERENCES,
    weather: {},
    quakes: emptyData<QuakeFeed>("USGS Earthquake Hazards Program"),
    cache: EMPTY_CACHE,

    notifications: [],
    toasts: [],
    roadguard: { enabled: false, monitoring: false, hazards: [], fix: null, demo: false },
    presentation: { active: false, step: 0 },

    setView: (view) => set({ view, mobileNavOpen: false, paletteOpen: false }),
    setSidebarCollapsed: (value) => set({ sidebarCollapsed: value }),
    setMobileNavOpen: (value) => set({ mobileNavOpen: value }),
    setPaletteOpen: (value) => set({ paletteOpen: value }),
    setSettingsOpen: (value) => set({ settingsOpen: value }),
    setNotificationsOpen: (value) => set({ notificationsOpen: value }),

    setCity: (cityId) => {
      const profile = CITY_PROFILES[cityId];
      if (get().cityId === cityId) return;
      set({
        cityId,
        activeLocation: locationFromProfile(profile),
        params: defaultParamsForCity(profile),
        interventions: ZERO_INTERVENTIONS,
        timelineStep: 0,
        playing: false,
        selectedZoneIndex: null,
        selectedObject: null,
      });
      get().notify({
        category: "system",
        title: `Active city: ${profile.name}`,
        message: `${profile.name} zone model loaded with its city-specific defaults. Parameters were reset.`,
        source: "CITYPULSE AI",
      });
    },

    setActiveLocation: (location) => {
      const previous = get().activeLocation;
      const presetChanged = location.cityId !== null && location.cityId !== get().cityId;
      set({
        activeLocation: location,
        ...(presetChanged
          ? {
              cityId: location.cityId as CityId,
              params: defaultParamsForCity(CITY_PROFILES[location.cityId as CityId]),
              interventions: ZERO_INTERVENTIONS,
              timelineStep: 0,
              playing: false,
              selectedZoneIndex: null,
              selectedObject: null,
            }
          : {}),
      });
      if (presetChanged) {
        get().notify({
          category: "system",
          title: `Active city: ${location.name}`,
          message: `${location.name} selected from ${location.country}. City-specific defaults were applied.`,
          source: "CITYPULSE AI",
        });
      } else if (!sameCoordinates(previous, location)) {
        get().pushToast("info", `${location.name} is now the active location.`);
      }
    },

    locateHere: async () => {
      try {
        const reading = await detectCurrentLocation();
        const location = locationFromReading(reading);
        get().setActiveLocation(location);
        get().pushToast("success", `Using device location (accuracy ±${Math.round(reading.accuracyM)} m).`);
        if (isLowAccuracy(reading)) {
          get().pushToast("warning", `Device location is coarse (about ±${Math.round(reading.accuracyM)} m); coordinates are approximate, not survey-grade.`);
        }
        return location;
      } catch (error) {
        const code = error instanceof Error && "code" in error ? String((error as { code: unknown }).code) : "unknown";
        get().pushToast("error", error instanceof Error ? error.message : "Location is unavailable.");
        get().notify({
          category: "system",
          title: "Current location unavailable",
          message:
            code === "permission-denied"
              ? "Location permission was denied. Choose a city manually or enable location access in the browser."
              : "Location could not be determined. Choose a city manually instead.",
          source: "CITYPULSE AI · Location",
        });
        return null;
      }
    },

    setParams: (partial) => {
      const prev = get().params;
      const next: SimulationParams = { ...prev, ...partial };
      const rainChanged =
        (partial.rainfallIntensityMmH !== undefined && partial.rainfallIntensityMmH !== prev.rainfallIntensityMmH) ||
        (partial.rainfallDurationMin !== undefined && partial.rainfallDurationMin !== prev.rainfallDurationMin);
      if (partial.presetId === undefined && rainChanged) {
        next.presetId = presetIdFor(next.rainfallIntensityMmH, next.rainfallDurationMin);
      }
      if (next.rainfallDurationMin > next.horizonMin) next.rainfallDurationMin = next.horizonMin;
      set({ params: next, timelineStep: 0, playing: false });
    },

    applyPreset: (id) => {
      const next = applyRainPreset(get().params, id);
      set({ params: next, timelineStep: 0, playing: false });
    },

    setInterventions: (partial) => set({ interventions: { ...get().interventions, ...partial } }),
    resetInterventions: () => set({ interventions: ZERO_INTERVENTIONS }),

    setTimelineStep: (step) => set({ timelineStep: Math.max(0, Math.round(step)) }),
    setPlaying: (value) => set({ playing: value }),
    setPlaybackSpeed: (speed) => set({ playbackSpeed: speed }),
    resetTimeline: () => set({ timelineStep: 0, playing: false }),

    selectZone: (index) => set({ selectedZoneIndex: index }),
    setSelectedObject: (selection) =>
      set({
        selectedObject: selection,
        selectedZoneIndex: selection ? selection.zoneIndex : get().selectedZoneIndex,
      }),
    toggleLayer: (key) => set({ layers: { ...get().layers, [key]: !get().layers[key] } }),
    setLayer: (key, value) => set({ layers: { ...get().layers, [key]: value } }),
    sendCamera: (type) => {
      if (type === "free") {
        set({ freeOrbit: !get().freeOrbit, cameraCommand: { type, nonce: get().cameraCommand.nonce + 1 } });
        return;
      }
      set({ cameraCommand: { type, nonce: get().cameraCommand.nonce + 1 } });
    },
    finishIntro: () => set({ introDone: true }),

    saveScenario: (name) => {
      const s = get();
      const scenario = createScenario({
        name,
        cityId: s.activeLocation.cityId,
        location: s.activeLocation,
        params: s.params,
        interventions: s.interventions,
      });
      set({ scenarios: [scenario, ...s.scenarios] });
      get().pushToast("success", `Saved scenario “${scenario.name}”`);
      get().notify({
        category: "scenario",
        title: "Scenario saved",
        message: `“${scenario.name}” stored in this browser (schema v${SCENARIO_SCHEMA_VERSION}).`,
        source: "Scenario manager",
      });
      return scenario;
    },

    duplicateScenarioById: (id) => {
      const source = get().scenarios.find((s) => s.id === id);
      if (!source) return;
      const copy = duplicateScenario(source, get().scenarios.map((s) => s.name));
      set({ scenarios: [copy, ...get().scenarios] });
      get().pushToast("success", `Duplicated as “${copy.name}”`);
    },

    deleteScenario: (id) => {
      const target = get().scenarios.find((s) => s.id === id);
      set({ scenarios: get().scenarios.filter((s) => s.id !== id) });
      if (target) get().pushToast("info", `Deleted “${target.name}”`);
    },

    renameScenario: (id, name) => {
      const trimmed = name.trim().slice(0, 80);
      if (!trimmed) return;
      set({
        scenarios: get().scenarios.map((s) => (s.id === id ? { ...s, name: trimmed, updatedAt: new Date().toISOString() } : s)),
      });
    },

    loadScenario: (id) => {
      const s = get().scenarios.find((x) => x.id === id);
      if (!s) return;
      set({
        cityId: s.cityId ?? get().cityId,
        activeLocation: s.location ?? (s.cityId ? locationFromProfile(CITY_PROFILES[s.cityId]) : get().activeLocation),
        params: s.params,
        interventions: s.interventions,
        timelineStep: 0,
        playing: false,
        selectedZoneIndex: null,
        selectedObject: null,
        view: "simulator",
        mobileNavOpen: false,
      });
      get().pushToast("success", `Loaded “${s.name}”`);
    },

    importScenarios: (list) => {
      const existing = new Set(get().scenarios.map((s) => s.id));
      const fresh = list.filter((s) => !existing.has(s.id));
      const parsed = parseScenarioList(fresh);
      set({ scenarios: [...parsed.valid, ...get().scenarios] });
      return parsed.valid.length;
    },

    clearScenarioRecovery: () => set({ scenarioRecovery: null }),

    setPreferences: (partial) => set({ prefs: { ...get().prefs, ...partial } }),
    resetPreferences: () => {
      set({ prefs: DEFAULT_PREFERENCES, layers: DEFAULT_PREFERENCES.defaultLayers });
      get().pushToast("info", "Settings reset to defaults");
    },

    setWeather: (key, state) => set({ weather: { ...get().weather, [key]: state } }),
    setQuakes: (state) => set({ quakes: state }),
    cacheWeather: (key, snapshot) => set({ cache: { ...get().cache, weather: { ...get().cache.weather, [key]: snapshot } } }),
    cacheQuakes: (feed) => set({ cache: { ...get().cache, quakes: feed } }),

    setRoadguard: (patch) => {
      set((state) => ({ roadguard: { ...state.roadguard, ...patch } }));
    },

  notify: ({ category, title, message, source }) => {
      const note: AppNotification = {
        id: nextId("n"),
        category,
        title,
        message,
        source,
        createdAt: new Date().toISOString(),
        read: false,
      };
      set({ notifications: [note, ...get().notifications].slice(0, MAX_NOTIFICATIONS) });
    },
    markNotificationRead: (id) =>
      set({ notifications: get().notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }),
    markAllNotificationsRead: () => set({ notifications: get().notifications.map((n) => ({ ...n, read: true })) }),
    clearNotifications: () => set({ notifications: [] }),

    pushToast: (tone, message) => {
      const toast: Toast = { id: Date.now() + Math.floor(Math.random() * 1000), tone, message };
      set({ toasts: [...get().toasts.slice(-3), toast] });
    },
    dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

    startPresentation: () => set({ presentation: { active: true, step: 0 }, view: "command" }),
    setPresentationStep: (step) => set({ presentation: { ...get().presentation, step } }),
    exitPresentation: () => set({ presentation: { active: false, step: 0 } }),

    hydrate: () => {
      if (get().hydrated) return;
      const prefRead = readVersioned(PREFERENCES_KEY, PREFERENCES_VERSION, parsePreferences, DEFAULT_PREFERENCES);
      const scRead = readVersioned(
        SCENARIO_STORAGE_KEY,
        SCENARIO_SCHEMA_VERSION,
        parseScenarioList,
        { valid: [], rejected: [] },
      );
      const cacheRead = readVersioned(CACHE_KEY, CACHE_VERSION, parseCache, EMPTY_CACHE);
      const sessionRead = readVersioned<PersistedSession>(SESSION_KEY, SESSION_VERSION, parseSession, DEFAULT_SESSION);
      const session = sessionRead.value;
      const restoredCity = session.cityId && CITY_PROFILES[session.cityId as CityId] ? (session.cityId as CityId) : "hyderabad";
      const restoredLocation = session.location ?? locationFromProfile(CITY_PROFILES[restoredCity]);

      const notes: AppNotification[] = [];
      const pushNote = (title: string, message: string) =>
        notes.push({
          id: nextId("n"),
          category: "system",
          title,
          message,
          source: "Local storage recovery",
          createdAt: new Date().toISOString(),
          read: false,
        });
      if (prefRead.recovered && prefRead.reason) pushNote("Preferences reset", prefRead.reason);
      if (scRead.recovered && scRead.reason) pushNote("Scenario storage reset", scRead.reason);
      if (scRead.value.rejected.length > 0) {
        pushNote(
          "Some saved scenarios were skipped",
          `${scRead.value.rejected.length} stored scenario(s) failed validation and were not loaded.`,
        );
      }

      set({
        hydrated: true,
        cityId: restoredCity,
        activeLocation: restoredLocation,
        params: defaultParamsForCity(CITY_PROFILES[restoredCity]),
        view: session.view,
        sidebarCollapsed: session.sidebarCollapsed,
        prefs: prefRead.value,
        layers: prefRead.value.defaultLayers,
        scenarios: scRead.value.valid,
        scenarioRecovery: scRead.value.rejected.length > 0 ? `${scRead.value.rejected.length} invalid scenario(s) skipped` : null,
        cache: cacheRead.value,
        notifications: [...notes, ...get().notifications],
      });
    },
  };
});

// Persist versioned envelopes only after hydration, so defaults never overwrite stored data early.
useAppStore.subscribe((state, prev) => {
  if (!state.hydrated) return;
  if (state.prefs !== prev.prefs) writeVersioned(PREFERENCES_KEY, PREFERENCES_VERSION, state.prefs);
  if (state.scenarios !== prev.scenarios) writeVersioned(SCENARIO_STORAGE_KEY, SCENARIO_SCHEMA_VERSION, state.scenarios);
  if (state.cache !== prev.cache) writeVersioned(CACHE_KEY, CACHE_VERSION, state.cache);
  if (state.cityId !== prev.cityId || state.view !== prev.view || state.sidebarCollapsed !== prev.sidebarCollapsed) {
    writeVersioned(SESSION_KEY, SESSION_VERSION, {
      cityId: state.cityId,
      view: state.view,
      sidebarCollapsed: state.sidebarCollapsed,
    });
  }
});

