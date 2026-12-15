import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  detectCurrentLocation,
  geolocationPermissionStatus,
  isLowAccuracy,
  LocationError,
  supportsGeolocation,
  validateReading,
} from "@/lib/geolocation";
import type { PositionReading } from "@/lib/geolocation";

type Handler = (event: unknown) => void;

interface Stub {
  ok: Handler | null;
  err: Handler | null;
  options: Record<string, unknown> | undefined;
  watchId: number;
  watched: boolean;
  cleared: number[];
}

const install = (stub: Stub): void => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: { isSecureContext: true, setTimeout, clearTimeout },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: {
      geolocation: {
        getCurrentPosition: (ok: Handler, err?: Handler, opts?: Record<string, unknown>) => {
          stub.ok = ok;
          stub.err = err ?? null;
          stub.options = opts;
        },
        watchPosition: () => {
          stub.watched = true;
          return stub.watchId;
        },
        clearWatch: (id: number) => stub.cleared.push(id),
      },
    },
  });
};

const reading = (overrides: Partial<PositionReading> = {}): PositionReading => ({
  lat: 17.385,
  lon: 78.4867,
  accuracyM: 12,
  altitudeM: 508,
  timestamp: new Date("2026-12-11T12:00:00Z").toISOString(),
  ...overrides,
});

describe("browser geolocation", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: { isSecureContext: true } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resolves a granted reading with the accuracy the browser reported", async () => {
    const stub: Stub = { ok: null, err: null, options: undefined, watchId: 7, watched: false, cleared: [] };
    install(stub);
    const pending = detectCurrentLocation({ enableHighAccuracy: true, timeoutMs: 500 });
    expect(stub.options?.enableHighAccuracy).toBe(true);
    stub.ok?.({ coords: { latitude: 52.349, longitude: 104.279, accuracy: 88, altitude: 447 }, timestamp: Date.now() });
    const result = await pending;
    expect(result.lat).toBe(52.349);
    expect(result.lon).toBe(104.279);
    expect(result.accuracyM).toBe(88);
    expect(result.altitudeM).toBe(447);
    expect(result.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("maps a denied permission to a stable code", async () => {
    const stub: Stub = { ok: null, err: null, options: undefined, watchId: 7, watched: false, cleared: [] };
    install(stub);
    const pending = detectCurrentLocation({ timeoutMs: 500 });
    stub.err?.({ code: 1, message: "User denied Geolocation" });
    await expect(pending).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("maps a timeout and an unavailable position", async () => {
    for (const [code, expected] of [
      [3, "timeout"],
      [2, "position-unavailable"],
    ] as const) {
      const stub: Stub = { ok: null, err: null, options: undefined, watchId: 7, watched: false, cleared: [] };
      install(stub);
      const pending = detectCurrentLocation({ timeoutMs: 500 });
      stub.err?.({ code });
      await expect(pending).rejects.toMatchObject({ code: expected });
    }
  });

  it("rejects coordinates outside valid geographic bounds", async () => {
    const stub: Stub = { ok: null, err: null, options: undefined, watchId: 7, watched: false, cleared: [] };
    install(stub);
    const pending = detectCurrentLocation({ timeoutMs: 500 });
    stub.ok?.({ coords: { latitude: 120, longitude: 10, accuracy: 5 } });
    await expect(pending).rejects.toMatchObject({ code: "unknown" });
  });

  it("reports unsupported browsers instead of inventing a position", async () => {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: { isSecureContext: true } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: {} });
    const failure = await detectCurrentLocation().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(LocationError);
    expect((failure as LocationError).code).toBe("unsupported");
    expect(supportsGeolocation()).toBe(false);
  });

  it("flags coarse fixes and accepts ordinary ones", () => {
    expect(isLowAccuracy(reading({ accuracyM: 2400 }))).toBe(true);
    expect(isLowAccuracy(reading({ accuracyM: 12 }))).toBe(false);
    expect(validateReading(reading({ lon: 181 }))).not.toBeNull();
    expect(validateReading(reading())).toBeNull();
  });

  it("never blocks on permission queries and falls back to prompt", async () => {
    const stub: Stub = { ok: null, err: null, options: undefined, watchId: 7, watched: false, cleared: [] };
    install(stub);
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      writable: true,
      value: {
        geolocation: { getCurrentPosition: () => undefined },
        permissions: { query: async () => ({ state: "denied" }) },
      },
    });
    await expect(geolocationPermissionStatus()).resolves.toBe("denied");
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      writable: true,
      value: {
        geolocation: { getCurrentPosition: () => undefined },
        permissions: { query: async () => { throw new Error("blocked"); } },
      },
    });
    await expect(geolocationPermissionStatus()).resolves.toBe("prompt");
  });
});

describe("LocationError", () => {
  it("keeps a stable machine-readable code", () => {
    const error = new LocationError("timeout", "late");
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("timeout");
    expect(error.name).toBe("LocationError");
  });
});
