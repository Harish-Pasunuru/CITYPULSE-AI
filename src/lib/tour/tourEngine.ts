// Tour bookkeeping: versioned progress, completion rules and the small state machine
// shared by the overlay. Kept free of React so it can be unit tested directly.

import { VIEW_IDS, type TourProgress, type ViewId } from "@/lib/types";
import { readVersioned, writeVersioned } from "@/lib/storage";

export const TOUR_STORAGE_KEY = "citypulse.tourProgress";
export const TOUR_VERSION = 1;

function asViewList(value: unknown): ViewId[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is ViewId => VIEW_IDS.includes(entry as ViewId));
}

export function parseTourProgress(raw: unknown): TourProgress {
  const record = (raw ?? {}) as { completed?: unknown; skipped?: unknown };
  return { version: TOUR_VERSION, completed: asViewList(record.completed), skipped: asViewList(record.skipped) };
}

export function readTourProgress(): TourProgress {
  return readVersioned(TOUR_STORAGE_KEY, TOUR_VERSION, parseTourProgress, { version: TOUR_VERSION, completed: [], skipped: [] })
    .value;
}

export function writeTourProgress(progress: TourProgress): void {
  writeVersioned(TOUR_STORAGE_KEY, TOUR_VERSION, { version: TOUR_VERSION, completed: progress.completed, skipped: progress.skipped });
}

/** A tour auto-starts only once per module, and never after a deliberate skip. */
export function shouldAutoStart(tour: ViewId, progress: TourProgress): boolean {
  return !progress.completed.includes(tour) && !progress.skipped.includes(tour);
}

export function markTourCompleted(progress: TourProgress, tour: ViewId): TourProgress {
  if (progress.completed.includes(tour)) return progress;
  return { ...progress, completed: [...progress.completed, tour], skipped: progress.skipped.filter((entry) => entry !== tour) };
}

export function markTourSkipped(progress: TourProgress, tour: ViewId): TourProgress {
  if (progress.skipped.includes(tour)) return progress;
  return { ...progress, skipped: [...progress.skipped, tour], completed: progress.completed.filter((entry) => entry !== tour) };
}

export function resetTourProgress(): TourProgress {
  const empty: TourProgress = { version: TOUR_VERSION, completed: [], skipped: [] };
  writeTourProgress(empty);
  return empty;
}

export function clampStep(index: number, total: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(total - 1, Math.round(index)));
}
