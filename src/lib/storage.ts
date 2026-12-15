// Versioned LocalStorage envelope helpers. Every persisted object is wrapped as
// { schemaVersion, savedAt, data }. Unknown or invalid data is never trusted: the reader returns
// the fallback and reports the recovery reason so the UI can notify the user.

export interface VersionedRead<T> {
  value: T;
  recovered: boolean;
  reason: string | null;
}

export function readVersioned<T>(
  key: string,
  version: number,
  validate: (raw: unknown) => T,
  fallback: T,
): VersionedRead<T> {
  if (typeof window === "undefined") return { value: fallback, recovered: false, reason: null };
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return { value: fallback, recovered: true, reason: "Browser storage is unavailable" };
  }
  if (raw === null) return { value: fallback, recovered: false, reason: null };
  try {
    const envelope = JSON.parse(raw) as { schemaVersion?: unknown; data?: unknown };
    if (envelope.schemaVersion !== version) {
      return {
        value: fallback,
        recovered: true,
        reason: `Stored data uses schema version ${String(envelope.schemaVersion)}; expected ${version}. It was reset.`,
      };
    }
    return { value: validate(envelope.data), recovered: false, reason: null };
  } catch {
    return { value: fallback, recovered: true, reason: "Stored data was unreadable and was reset" };
  }
}

export function writeVersioned<T>(key: string, version: number, data: T): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify({ schemaVersion: version, savedAt: new Date().toISOString(), data }));
    return true;
  } catch {
    return false;
  }
}
