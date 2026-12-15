// Display formatting helpers. Units are chosen from the user's measurement preferences;
// the underlying simulation always works in SI units (m, m³, mm/h, minutes).

export function fmtInt(value: number): string {
  return Math.round(value).toLocaleString("en-IN");
}

export function fmtDec(value: number, digits = 2): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtPct(fraction: number, digits = 0): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

export function fmtTemp(celsius: number | null, unit: "C" | "F"): string {
  if (celsius === null || !Number.isFinite(celsius)) return "—";
  if (unit === "F") return `${Math.round((celsius * 9) / 5 + 32)}°F`;
  return `${Math.round(celsius)}°C`;
}

export function fmtRain(mm: number, unit: "mm" | "in"): string {
  if (unit === "in") return `${(mm / 25.4).toFixed(2)} in`;
  return `${mm.toFixed(1)} mm`;
}

export function fmtDepth(metres: number, unit: "m" | "ft"): string {
  if (unit === "ft") return `${(metres * 3.28084).toFixed(2)} ft`;
  return `${metres.toFixed(2)} m`;
}

export function fmtVolume(m3: number, unit: "m3" | "ML"): string {
  if (unit === "ML") return `${(m3 / 1000).toFixed(1)} ML`;
  return `${fmtInt(m3)} m³`;
}

/** Simulation clock label, e.g. T+01:30 */
export function fmtSimClock(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `T+${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function fmtDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = minutes / 60;
  return Number.isInteger(h) ? `${h} h` : `${h.toFixed(1)} h`;
}

export function fmtDateTime(iso: string | null): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function fmtRelative(iso: string | null, nowMs: number): string {
  if (!iso) return "never";
  const diff = Math.max(0, nowMs - new Date(iso).getTime());
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
