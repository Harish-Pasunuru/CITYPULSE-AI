"use client";

// Owns tour state for the whole application: which module tour is open, which step
// is showing, and the persisted completion record. Exactly one tour can be active at
// a time; opening another module's tour replaces the current one.

import { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAppStore } from "@/store/appStore";
import { VIEW_IDS } from "@/lib/types";
import { TOURS } from "@/lib/tour/tours";
import {
  markTourCompleted,
  markTourSkipped,
  readTourProgress,
  resetTourProgress,
  shouldAutoStart,
  writeTourProgress,
} from "@/lib/tour/tourEngine";
import { TourOverlay } from "./TourOverlay";
import type { TourProgress, ViewId } from "@/lib/types";

interface TourContextValue {
  progress: TourProgress;
  activeTour: ViewId | null;
  stepIndex: number;
  startTour: (tour: ViewId) => void;
  closeTour: (outcome: "completed" | "skipped") => void;
  resetTours: () => void;
  skipAllTours: () => void;
}

const TourContext = createContext<TourContextValue | null>(null);

const AUTO_START_DELAY_MS = 700;

export function TourProvider({ children }: { children: ReactNode }) {
  const view = useAppStore((s) => s.view);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const notificationsOpen = useAppStore((s) => s.notificationsOpen);
  const presentationActive = useAppStore((s) => s.presentation.active);
  const reducedMotionPref = useAppStore((s) => s.prefs.reducedMotion);
  const [progress, setProgress] = useState<TourProgress>(() => readTourProgress());
  const [activeTour, setActiveTour] = useState<ViewId | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  // Suppression is consumed once by the auto-start effect, so a ref avoids a
  // synchronous setState inside that effect.
  const suppressAutoStartRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const persist = useCallback((next: TourProgress) => {
    setProgress(next);
    writeTourProgress(next);
  }, []);

  const closeTour = useCallback(
    (outcome: "completed" | "skipped") => {
      if (!activeTour) return;
      persist(outcome === "completed" ? markTourCompleted(progress, activeTour) : markTourSkipped(progress, activeTour));
      setActiveTour(null);
      setStepIndex(0);
    },
    [activeTour, persist, progress],
  );

  const startTour = useCallback(
    (tour: ViewId) => {
      if (!TOURS[tour]) return;
      setActiveTour(tour);
      setStepIndex(0);
      suppressAutoStartRef.current = true;
    },
    [],
  );

  const resetTours = useCallback(() => {
    persist(resetTourProgress());
    setActiveTour(null);
    setStepIndex(0);
  }, [persist]);

  const skipAllTours = useCallback(() => {
    const next = { ...progress, skipped: VIEW_IDS.filter((id) => !progress.completed.includes(id)) };
    persist(next);
    setActiveTour(null);
    setStepIndex(0);
  }, [persist, progress]);

  // Auto-start a module's tour the first time it is entered (never for completed or
  // deliberately skipped modules, and never over dialogs, presentation or fullscreen).
  useEffect(() => {
    if (suppressAutoStartRef.current) {
      suppressAutoStartRef.current = false;
      return;
    }
    if (activeTour) return;
    if (settingsOpen || notificationsOpen || presentationActive) return;
    if (!shouldAutoStart(view, progress)) return;
    if (timerRef.current) globalThis.clearTimeout(timerRef.current);
    timerRef.current = globalThis.setTimeout(() => {
      setActiveTour(view);
      setStepIndex(0);
    }, AUTO_START_DELAY_MS);
    return () => {
      if (timerRef.current) globalThis.clearTimeout(timerRef.current);
    };
  }, [view, progress, activeTour, settingsOpen, notificationsOpen, presentationActive]);

  const value = useMemo<TourContextValue>(
    () => ({ progress, activeTour, stepIndex, startTour, closeTour, resetTours, skipAllTours }),
    [progress, activeTour, stepIndex, startTour, closeTour, resetTours, skipAllTours],
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      {activeTour && TOURS[activeTour] ? (
        <TourOverlay
          tour={TOURS[activeTour]}
          stepIndex={stepIndex}
          reducedMotion={reducedMotionPref !== "off"}
          onNext={() => setStepIndex((index) => Math.min(TOURS[activeTour!].steps.length - 1, index + 1))}
          onPrev={() => setStepIndex((index) => Math.max(0, index - 1))}
          onFinish={() => closeTour("completed")}
          onSkip={() => closeTour("skipped")}
          onSkipAll={skipAllTours}
          onResetTours={resetTours}
        />
      ) : null}
    </TourContext.Provider>
  );
}

export function useTour(): TourContextValue {
  const context = useContext(TourContext);
  if (!context) throw new Error("useTour must be used inside TourProvider");
  return context;
}
