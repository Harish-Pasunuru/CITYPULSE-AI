import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CITY_PROFILES } from "@/lib/cities";
import { defaultParamsForCity, ZERO_INTERVENTIONS } from "@/lib/simulation/presets";
import {
  createScenario,
  duplicateScenario,
  exportScenariosJson,
  importScenariosJson,
  parseScenarioList,
  scenariosToCsv,
  SCENARIO_SCHEMA_VERSION,
  SCENARIO_STORAGE_KEY,
} from "@/lib/scenarios";
import { readVersioned, writeVersioned } from "@/lib/storage";
import { parsePreferences, DEFAULT_PREFERENCES, PREFERENCES_KEY, PREFERENCES_VERSION } from "@/lib/preferences";
import { parseCache } from "@/lib/schemas";
import type { Scenario } from "@/lib/types";

const params = defaultParamsForCity(CITY_PROFILES.hyderabad);

function sample(name = "Heavy storm"): Scenario {
  return createScenario({ name, cityId: "hyderabad", params, interventions: ZERO_INTERVENTIONS });
}

/** Minimal in-memory localStorage for node-based tests. */
function installFakeWindow(): Map<string, string> {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  Object.defineProperty(globalThis, "window", { value: { localStorage: fake }, configurable: true, writable: true });
  return store;
}

describe("scenario schema validation (invalid saved scenario recovery)", () => {
  it("accepts a valid scenario and rejects an invalid one without discarding the rest", () => {
    const good = sample();
    const bad = { ...sample("Bad"), params: { ...params, rainfallIntensityMmH: -5 } };
    const result = parseScenarioList([good, bad]);
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].id).toBe(good.id);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].index).toBe(1);
  });

  it("rejects non-array storage and duplicate identifiers", () => {
    expect(parseScenarioList({ not: "a list" }).valid).toHaveLength(0);
    const s = sample();
    const dup = parseScenarioList([s, { ...s, name: "copy" }]);
    expect(dup.valid).toHaveLength(1);
    expect(dup.rejected[0].reason).toMatch(/Duplicate/);
  });
});

describe("scenario import and export", () => {
  it("round-trips an export and rejects malformed or foreign files", () => {
    const s = sample();
    const roundTrip = importScenariosJson(exportScenariosJson([s]));
    expect(roundTrip.error).toBeNull();
    expect(roundTrip.valid[0].name).toBe(s.name);
    expect(importScenariosJson("{not json").error).toMatch(/not valid JSON/);
    expect(importScenariosJson(JSON.stringify({ format: "other", scenarios: [] })).error).toMatch(/Unrecognised/);
    expect(importScenariosJson(JSON.stringify({ format: "citypulse-scenarios", schemaVersion: 99, scenarios: [] })).error).toMatch(/Unrecognised/);
    expect(SCENARIO_SCHEMA_VERSION).toBe(1);
  });

  it("duplicates get unique names and new identifiers", () => {
    const s = sample("Storm");
    const copy1 = duplicateScenario(s, [s.name]);
    expect(copy1.name).toBe("Storm (copy)");
    expect(copy1.id).not.toBe(s.id);
    const copy2 = duplicateScenario(s, [s.name, copy1.name]);
    expect(copy2.name).not.toBe(copy1.name);
  });

  it("CSV export has a header and one row per scenario", () => {
    const csv = scenariosToCsv([sample("A"), sample("B")]);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("peak_total_volume_m3");
  });
});

describe("versioned LocalStorage schemas", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = installFakeWindow();
  });
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "window");
  });

  it("writes an envelope and reads it back", () => {
    writeVersioned(SCENARIO_STORAGE_KEY, SCENARIO_SCHEMA_VERSION, [sample()]);
    const raw = JSON.parse(store.get(SCENARIO_STORAGE_KEY)!);
    expect(raw.schemaVersion).toBe(1);
    const read = readVersioned(SCENARIO_STORAGE_KEY, SCENARIO_SCHEMA_VERSION, parseScenarioList, { valid: [], rejected: [] });
    expect(read.recovered).toBe(false);
    expect(read.value.valid).toHaveLength(1);
  });

  it("recovers from corrupt JSON and from unknown schema versions", () => {
    store.set(SCENARIO_STORAGE_KEY, "{broken");
    const corrupt = readVersioned(SCENARIO_STORAGE_KEY, SCENARIO_SCHEMA_VERSION, parseScenarioList, { valid: [], rejected: [] });
    expect(corrupt.recovered).toBe(true);
    expect(corrupt.value.valid).toHaveLength(0);

    store.set(SCENARIO_STORAGE_KEY, JSON.stringify({ schemaVersion: 7, data: [] }));
    const future = readVersioned(SCENARIO_STORAGE_KEY, SCENARIO_SCHEMA_VERSION, parseScenarioList, { valid: [], rejected: [] });
    expect(future.recovered).toBe(true);
    expect(future.reason).toContain("schema version");
  });

  it("preferences fall back field by field when a stored value is invalid", () => {
    const prefs = parsePreferences({ renderQuality: "ultra", temperatureUnit: "F", demoMode: "yes" });
    expect(prefs.renderQuality).toBe(DEFAULT_PREFERENCES.renderQuality);
    expect(prefs.temperatureUnit).toBe("F");
    expect(prefs.demoMode).toBe(DEFAULT_PREFERENCES.demoMode);
    writeVersioned(PREFERENCES_KEY, PREFERENCES_VERSION, prefs);
    expect(store.has(PREFERENCES_KEY)).toBe(true);
  });

  it("cache parsing drops corrupted entries but keeps valid ones", () => {
    const parsed = parseCache({ weather: { hyderabad: { nope: true }, unknownCity: {} }, quakes: null });
    expect(parsed.weather.hyderabad).toBeUndefined();
    expect(parsed.quakes).toBeNull();
  });
});
