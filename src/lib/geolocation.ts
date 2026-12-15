// Browser Geolocation API wrapper.
//
// Privacy rules enforced here (and documented in the UI):
//  · the browser permission prompt is only ever triggered by an explicit user action;
//  · a reading is returned once — nothing is recorded unless the caller stores it;
//  · continuous monitoring is opt-in and can be stopped at any time;
//  · errors are mapped to stable codes so the UI can explain them honestly.
//
// The wrapper is deliberately framework-free so it can be unit tested with a stubbed
// navigator.geolocation.

export type GeolocationErrorCode =
  | "unsupported"
  | "insecure-context"
  | "permission-denied"
  | "position-unavailable"
  | "timeout"
  | "aborted"
  | "unknown";

export class LocationError extends Error {
  readonly code: GeolocationErrorCode;
  constructor(code: GeolocationErrorCode, message: string) {
    super(message);
    this.name = "LocationError";
    this.code = code;
  }
}

export interface PositionReading {
  lat: number;
  lon: number;
  accuracyM: number;
  altitudeM: number | null;
  timestamp: string;
}

export interface GeolocationOptions {
  /** Hard upper bound in milliseconds (default 10 000). */
  timeoutMs?: number;
  enableHighAccuracy?: boolean;
  maximumAgeMs?: number;
}

interface GeolocationLike {
  getCurrentPosition: (ok: (p: PositionLike) => void, err?: (e: PositionErrorLike) => void, opts?: Record<string, unknown>) => void;
  watchPosition?: (ok: (p: PositionLike) => void, err?: (e: PositionErrorLike) => void, opts?: Record<string, unknown>) => number;
  clearWatch?: (id: number) => void;
}

interface PositionLike {
  coords: { latitude: number; longitude: number; accuracy: number; altitude?: number | null };
  timestamp?: number;
}

interface PositionErrorLike {
  code: number;
  message?: string;
}

const ERROR_CODES: Record<number, GeolocationErrorCode> = {
  1: "permission-denied",
  2: "position-unavailable",
  3: "timeout",
};

function geolocationApi(): GeolocationLike | null {
  if (typeof navigator === "undefined") return null;
  const geo = (navigator as Navigator & { geolocation?: GeolocationLike }).geolocation;
  return geo ?? null;
}

export function supportsGeolocation(): boolean {
  return typeof navigator !== "undefined" && typeof geolocationApi()?.getCurrentPosition === "function";
}

export function isSecureContext(): boolean {
  if (typeof window === "undefined") return true;
  return window.isSecureContext !== false;
}

/** Best-effort permission lookup; never triggers a prompt. */
export async function geolocationPermissionStatus(): Promise<"prompt" | "granted" | "denied" | "unsupported"> {
  if (!supportsGeolocation()) return "unsupported";
  const permissions = typeof navigator !== "undefined" ? navigator.permissions : undefined;
  if (!permissions?.query) return "prompt";
  try {
    const status = await permissions.query({ name: "geolocation" as PermissionName });
    if (status.state === "granted") return "granted";
    if (status.state === "denied") return "denied";
    return "prompt";
  } catch {
    return "prompt";
  }
}

/** A reading outside valid geographic bounds is not usable and is rejected. */
export function validateReading(reading: PositionReading): LocationError | null {
  if (!Number.isFinite(reading.lat) || reading.lat < -90 || reading.lat > 90) {
    return new LocationError("unknown", "The device returned an invalid latitude.");
  }
  if (!Number.isFinite(reading.lon) || reading.lon < -180 || reading.lon > 180) {
    return new LocationError("unknown", "The device returned an invalid longitude.");
  }
  if (!Number.isFinite(reading.accuracyM) || reading.accuracyM < 0) {
    return new LocationError("unknown", "The device returned an invalid accuracy estimate.");
  }
  return null;
}

/** Convenience flag used by UIs that warn about coarse fixes. */
export function isLowAccuracy(reading: PositionReading, thresholdM = 2000): boolean {
  return reading.accuracyM > thresholdM;
}

function positionFromEvent(event: PositionLike): PositionReading {
  const coords = event.coords;
  return {
    lat: coords.latitude,
    lon: coords.longitude,
    accuracyM: Number.isFinite(coords.accuracy) ? coords.accuracy : 0,
    altitudeM: typeof coords.altitude === "number" && Number.isFinite(coords.altitude) ? coords.altitude : null,
    timestamp: new Date(event.timestamp ?? Date.now()).toISOString(),
  };
}

/**
 * One-shot location request. Resolves with a reading, rejects with a LocationError.
 * Never resolves with invented coordinates: a failure is always surfaced.
 */
export function detectCurrentLocation(options: GeolocationOptions = {}): Promise<PositionReading> {
  const api = geolocationApi();
  if (!api) return Promise.reject(new LocationError("unsupported", "This browser does not expose the Geolocation API."));
  if (!isSecureContext()) return Promise.reject(new LocationError("insecure-context", "Geolocation requires HTTPS (localhost is allowed)."));
  if (typeof window === "undefined" || typeof window.setTimeout !== "function") {
    return Promise.reject(new LocationError("unsupported", "Geolocation is only available in a browser."));
  }

  const timeoutMs = options.timeoutMs ?? 10_000;
  return new Promise((resolve, reject) => {
    let settled = false;
    const schedule = typeof window.setTimeout === "function" ? window.setTimeout.bind(window) : setTimeout;
    const cancel = typeof window.clearTimeout === "function" ? window.clearTimeout.bind(window) : clearTimeout;
    const timer = schedule(() => {
      finish(() => reject(new LocationError("timeout", "The device did not return a position in time.")));
    }, timeoutMs);
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cancel(timer);
      fn();
    };

    try {
      api.getCurrentPosition(
        (event) => {
          const reading = positionFromEvent(event);
          finish(() => {
            const invalid = validateReading(reading);
            if (invalid) reject(invalid);
            else resolve(reading);
          });
        },
        (event) => {
          const code = ERROR_CODES[event.code] ?? "unknown";
          const detail =
            code === "permission-denied"
              ? "Location permission was denied."
              : code === "timeout"
                ? "The device could not determine a position in time."
                : code === "position-unavailable"
                  ? "A position is not currently available."
                  : event.message ?? "The location request failed.";
          finish(() => reject(new LocationError(code, detail)));
        },
        { enableHighAccuracy: options.enableHighAccuracy ?? true, maximumAge: options.maximumAgeMs ?? 0, timeout: timeoutMs },
      );
    } catch (error) {
      finish(() => reject(new LocationError("unknown", error instanceof Error ? error.message : "The location request failed.")));
    }
  });
}

export interface LocationWatch {
  stop: () => void;
  readonly active: boolean;
}

/**
 * Optional continuous monitoring (RoadGuard). The caller decides when to start it;
 * `stop()` clears the watch and the underlying browser watch id.
 */
export function watchCurrentLocation(
  onPosition: (reading: PositionReading) => void,
  options: GeolocationOptions = {},
): LocationWatch {
  const api = geolocationApi();
  if (!api?.watchPosition || !isSecureContext()) {
    throw new LocationError("unsupported", "Continuous location monitoring is not available in this browser.");
  }
  let active = true;
  let watchId: number | null = null;
  try {
    watchId = api.watchPosition(
      (event) => {
        if (active) onPosition(positionFromEvent(event));
      },
      () => {
        // A failed watch is not fatal: the last known position remains valid and is labelled.
      },
      { enableHighAccuracy: options.enableHighAccuracy ?? false, maximumAge: options.maximumAgeMs ?? 60_000 },
    );
  } catch {
    active = false;
  }
  return {
    get active() {
      return active;
    },
    stop: () => {
      active = false;
      try {
        if (watchId !== null) api.clearWatch?.(watchId);
      } catch {
        // ignore — the watch may already have been cleared by the browser
      }
    },
  };
}
