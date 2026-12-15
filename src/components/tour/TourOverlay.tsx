"use client";

// Spotlight walkthrough used by every module.
//
// The overlay dims the dashboard and outlines the real target element; the popover
// explains it. If the target is not rendered (e.g. a conditionally hidden panel),
// the step still renders in a centred card so the user is never stranded.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { TourDefinition, TourStep } from "@/lib/types";

interface TourOverlayProps {
  tour: TourDefinition;
  stepIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onFinish: () => void;
  onSkip: () => void;
  onSkipAll?: () => void;
  onResetTours?: () => void;
  reducedMotion: boolean;
}

interface Spot {
  top: number;
  left: number;
  width: number;
  height: number;
  found: boolean;
}

const EMPTY_SPOT: Spot = { top: 0, left: 0, width: 0, height: 0, found: false };

function resolveTarget(step: TourStep): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const direct = document.querySelector<HTMLElement>(step.target);
  if (direct) return direct;
  if (step.target.includes("[data-tour=")) {
    const id = step.target.match(/data-tour="?([^"\]]+)"?/)?.[1];
    if (id) return document.querySelector<HTMLElement>(`[data-tour="${id}"]`);
  }
  return null;
}

export function TourOverlay({
  tour,
  stepIndex,
  onNext,
  onPrev,
  onFinish,
  onSkip,
  onSkipAll,
  onResetTours,
  reducedMotion,
}: TourOverlayProps) {
  const step: TourStep = tour.steps[Math.max(0, Math.min(tour.steps.length - 1, stepIndex))] ?? tour.steps[0];
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [spot, setSpot] = useState<Spot>(EMPTY_SPOT);
  const [popover, setPopover] = useState<{ top: number; left: number } | null>(null);

  const measure = useMemo(() => () => {
    const target = resolveTarget(step);
    if (!target) {
      setSpot(EMPTY_SPOT);
      return;
    }
    const rect = target.getBoundingClientRect();
    setSpot({ top: rect.top, left: rect.left, width: rect.width, height: rect.height, found: rect.width > 0 || rect.height > 0 });
  }, [step]);

  // Measurement reads live DOM geometry after every step change; deferring it to a
  // timeout would show the spotlight one frame late, so this stays a layout effect.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    measure();
    const onChange = () => measure();
    window.addEventListener("resize", onChange);
    window.addEventListener("scroll", onChange, true);
    return () => {
      window.removeEventListener("resize", onChange);
      window.removeEventListener("scroll", onChange, true);
    };
  }, [measure]);

  // Same measurement-driven positioning as above: the popover must track the
  // spotlight immediately, so it is computed in a layout effect.
  useLayoutEffect(() => {
    if (!spot.found) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPopover(null);
      return;
    }
    const margin = 12;
    const width = Math.min(340, window.innerWidth - margin * 2);
    const height = popoverRef.current?.offsetHeight ?? 180;
    const below = spot.top + spot.height + 14 + height <= window.innerHeight - margin;
    const top = below ? spot.top + spot.height + 14 : Math.max(margin, spot.top - height - 14);
    const left = Math.max(margin, Math.min(window.innerWidth - width - margin, spot.left + spot.width / 2 - width / 2));
    setPopover({ top, left });
  }, [spot, stepIndex]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onSkip();
      } else if (event.key === "ArrowRight" || event.key === "Enter") {
        if (event.target instanceof HTMLButtonElement && event.target.dataset.tourControl === "prev") return;
        event.preventDefault();
        if (stepIndex >= tour.steps.length - 1) onFinish();
        else onNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        onPrev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext, onPrev, onSkip, onFinish, stepIndex, tour.steps.length]);

  const dimmed = spot.found ? null : "bg-[#020a14]/72";
  const showSpotlight = spot.found && spot.width > 0 && spot.height > 0;

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={`Guided tour: ${tour.id}`}>
      <div className="absolute inset-0 bg-[#020a14]/55 backdrop-blur-[1px] transition-opacity duration-200" aria-hidden="true" />
      {dimmed ? <div className={`absolute inset-0 ${dimmed}`} aria-hidden="true" /> : null}
      {showSpotlight ? (
        <>
          <div className="pointer-events-none absolute rounded-[14px] border-2 border-cyan-300/80 shadow-[0_0_0_1px_rgba(34,211,238,0.35),0_0_32px_rgba(34,211,238,0.35)]" aria-hidden="true"
            style={{ top: spot.top - 4, left: spot.left - 4, width: spot.width + 8, height: spot.height + 8,
              transition: reducedMotion ? "none" : "all 260ms cubic-bezier(0.2,0.8,0.2,1)" }} />
          <div className="pointer-events-none absolute" aria-hidden="true"
            style={{ top: 0, left: 0, width: window.innerWidth, height: Math.max(0, spot.top - 4) }} />
          <div className="pointer-events-none absolute" aria-hidden="true"
            style={{ top: spot.top + spot.height + 4, left: 0, width: window.innerWidth, bottom: 0 }} />
          <div className="pointer-events-none absolute" aria-hidden="true"
            style={{ top: Math.max(0, spot.top - 4), left: 0, width: Math.max(0, spot.left - 4), height: spot.height + 8 }} />
          <div className="pointer-events-none absolute" aria-hidden="true"
            style={{ top: Math.max(0, spot.top - 4), left: spot.left + spot.width + 4, width: Math.max(0, window.innerWidth - (spot.left + spot.width + 4)), height: spot.height + 8 }} />
        </>
      ) : null}

      {popover || !spot.found ? (
        <div
          ref={popoverRef}
          className="absolute w-[340px] max-w-[calc(100vw-24px)] rounded-2xl border border-cyan-300/25 bg-[#081a2f]/98 p-4 shadow-2xl shadow-black/70 backdrop-blur-xl"
          style={{ top: popover?.top ?? 50, left: popover?.left ?? Math.max(12, (window.innerWidth - 340) / 2), transform: popover ? undefined : "translateY(-50%)" }}
        >
          <p className="text-[10px] uppercase tracking-[0.18em] text-cyan-300/80">
            {tour.id === "simulator" ? "3D Simulator" : tour.id === "command" ? "Command Center" : tour.id}
            {" · "}Step {stepIndex + 1} of {tour.steps.length}
          </p>
          <h3 className="mt-1.5 font-display text-base font-semibold text-white">{step.title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">{step.body}</p>
          {!spot.found ? (
            <p className="mt-2 rounded-lg border border-amber-300/20 bg-amber-400/8 px-2.5 py-1.5 text-[11px] text-amber-200">
              This panel is not currently rendered (it may be hidden at this viewport size). The explanation still applies; continue when you are ready.
            </p>
          ) : null}
          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button type="button" data-tour-control="prev" onClick={onPrev} disabled={stepIndex === 0}
                className="focusable inline-flex items-center gap-1 rounded-lg border border-cyan-300/15 px-2.5 py-1.5 text-xs text-slate-300 disabled:opacity-40">
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Previous
              </button>
              <button type="button" onClick={onSkip} className="focusable rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:text-white">
                Skip tour
              </button>
              <button type="button" onClick={onFinish} className="focusable rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:text-white">
                Finish
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-slate-500">Esc to close</span>
              <button type="button" onClick={() => (stepIndex >= tour.steps.length - 1 ? onFinish() : onNext())}
                className="focusable inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300">
                {stepIndex >= tour.steps.length - 1 ? "Done" : "Next"}
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          {(onSkipAll || onResetTours) ? (
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/5 pt-2.5">
              {onResetTours ? (
                <button type="button" onClick={onResetTours}
                  className="focusable rounded-md px-2 py-1 text-[10px] text-slate-500 hover:text-slate-200">
                  Reset tour progress
                </button>
              ) : (
                <span />
              )}
              {onSkipAll ? (
                <button type="button" onClick={onSkipAll}
                  className="focusable rounded-md px-2 py-1 text-[10px] text-slate-500 hover:text-slate-200">
                  Skip all tours
                </button>
              ) : (
                <span />
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
