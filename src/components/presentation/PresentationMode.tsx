"use client";

// Guided hackathon demonstration. Every step drives REAL application features (navigation, presets,
// simulation playback, selection, advisor, comparison, data refresh, report). Nothing is pre-rendered.

import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minimize, Presentation, RotateCcw, X } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { Badge, Button, ProgressBar } from "@/components/ui/Primitives";
import { computeBundle } from "@/hooks/useSimulation";
import { getCityModelForLocation } from "@/lib/simulation/zones";
import { interventionsFromRecommendations } from "@/lib/recommendations";
import { ZERO_INTERVENTIONS } from "@/lib/simulation/presets";
import { refreshEarthquakes, refreshWeather } from "@/lib/api";
import { getCityGeometry } from "@/components/city3d/buildCity";
import type { ViewId } from "@/lib/types";

interface DemoStep {
  title: string;
  view: ViewId;
  note: string;
  label: string;
  run: () => void;
}

/** Index of the zone with the highest baseline peak depth (computed by the shared engine). */
function topZoneIndex(): number {
  const s = useAppStore.getState();
  const bundle = computeBundle(getCityModelForLocation(s.activeLocation), s.params, ZERO_INTERVENTIONS);
  const zones = bundle.baseline.zones;
  let top = 0;
  zones.forEach((z, i) => {
    if (z.peakDepthM > zones[top].peakDepthM) top = i;
  });
  return top;
}

/** First building that belongs to a given zone, from the deterministic geometry. */
function firstBuildingIn(zoneIndex: number): number {
  const s = useAppStore.getState();
  const bundle = computeBundle(getCityModelForLocation(s.activeLocation), s.params, ZERO_INTERVENTIONS);
  const geo = getCityGeometry(bundle.city);
  const idx = geo.buildings.findIndex((b) => b.zoneIndex === zoneIndex);
  return idx;
}

export function PresentationMode() {
  const active = useAppStore((s) => s.presentation.active);
  const step = useAppStore((s) => s.presentation.step);
  const setStep = useAppStore((s) => s.setPresentationStep);
  const exit = useAppStore((s) => s.exitPresentation);
  const pushToast = useAppStore((s) => s.pushToast);
  const store = useAppStore;

  const steps = useMemo<DemoStep[]>(() => {
    const st = () => store.getState();
    return [
      {
        title: "Introduce CITYPULSE AI",
        view: "command",
        label: "Purpose & offline mode",
        note: "CITYPULSE AI predicts urban waterlogging with a transparent 5×5 zone model, shows live weather, monitors recorded earthquakes and tests infrastructure ideas. No login or API key is needed for this demo.",
        run: () => st().setView("command"),
      },
      {
        title: "Selected city & weather forecast",
        view: "command",
        label: "Live weather (Open-Meteo)",
        note: "The weather card shows its source and last successful update. If the network is unavailable it says Cached or Demo data, never Connected.",
        run: () => {
          st().setView("command");
          void refreshWeather(st().cityId);
        },
      },
      {
        title: "Open the representative 3D city",
        view: "simulator",
        label: "Procedural 3D model",
        note: "The city is procedurally generated from synthetic parameters around verified coordinates. Press Skip intro at any time. The intro plays once per session.",
        run: () => st().setView("simulator"),
      },
      {
        title: "Load a documented heavy-rainfall scenario",
        view: "simulator",
        label: "Scenario: heavy rainfall",
        note: "Heavy preset: 50 mm/h for 120 minutes over a 3-hour horizon. These are illustrative design-style inputs, not an IMD classification.",
        run: () => {
          st().setView("simulator");
          st().applyPreset("heavy");
          st().setParams({ horizonMin: 180 });
          st().resetInterventions();
        },
      },
      {
        title: "Start the simulation",
        view: "simulator",
        label: "Fixed 5-minute time steps",
        note: "Playback advances the same engine results used by every module. Each step is 5 simulated minutes.",
        run: () => {
          st().setView("simulator");
          st().setTimelineStep(0);
          st().setPlaying(true);
        },
      },
      {
        title: "Progressive water accumulation",
        view: "simulator",
        label: "Simulated water volume",
        note: "Paused mid-storm. Water accumulates where drainage and storage cannot keep up. Drag the timeline or click the chart to inspect any time.",
        run: () => {
          st().setView("simulator");
          st().setPlaying(false);
          st().setTimelineStep(18);
        },
      },
      {
        title: "Highlight the most vulnerable zone",
        view: "simulator",
        label: "Risk classification",
        note: "The zone with the highest simulated peak depth is selected. Classes use illustrative thresholds (Low / Moderate / High / Severe), not official warnings.",
        run: () => {
          st().setView("simulator");
          st().selectZone(topZoneIndex());
        },
      },
      {
        title: "Inspect a selected building",
        view: "simulator",
        label: "Object inspection",
        note: "A building in the highest-risk zone is highlighted. The inspector shows its zone, simulated depth, risk factors and suggested interventions.",
        run: () => {
          st().setView("simulator");
          const zone = topZoneIndex();
          const building = firstBuildingIn(zone);
          if (building >= 0) st().setSelectedObject({ kind: "building", zoneIndex: zone, index: building });
          else st().selectZone(zone);
        },
      },
      {
        title: "Open the AI Solution Advisor",
        view: "advisor",
        label: "Explainable recommendations",
        note: "Each suggestion lists its trigger and evidence. The advisor does not claim results; the comparison measures them with the engine.",
        run: () => st().setView("advisor"),
      },
      {
        title: "Apply hypothetical infrastructure improvements",
        view: "comparison",
        label: "HYPOTHETICAL interventions",
        note: "The advisor's suggestions are averaged into one city-wide set of virtual improvements. These are not built projects.",
        run: () => {
          const bundle = computeBundle(getCityModelForLocation(st().activeLocation), st().params, ZERO_INTERVENTIONS);
          st().setInterventions(interventionsFromRecommendations(bundle.recommendations));
          st().setView("comparison");
        },
      },
      {
        title: "Compare before and after",
        view: "comparison",
        label: "Same rainfall, same start",
        note: "Both runs use identical rainfall and terrain. Drag the split slider to reveal before and after in the same camera view.",
        run: () => {
          st().setView("comparison");
          st().setPlaying(false);
          st().setTimelineStep(36);
        },
      },
      {
        title: "Calculated improvements",
        view: "comparison",
        label: "Engine-calculated deltas",
        note: "Peak water, maximum depth, affected zones and road accessibility are differences computed by the engine. Percentages are not hard-coded.",
        run: () => {
          st().setView("comparison");
          st().setTimelineStep(36);
        },
      },
      {
        title: "Earthquake monitoring",
        view: "earthquakes",
        label: "Recorded USGS data",
        note: "Recorded events from the USGS feed with source and date. This is a monitoring view, not an early-warning system.",
        run: () => {
          st().setView("earthquakes");
          void refreshEarthquakes();
        },
      },
      {
        title: "Generate and export a report",
        view: "reports",
        label: "Consistent report output",
        note: "The report uses the same results as the dashboard. Export it as CSV or JSON, or print it.",
        run: () => st().setView("reports"),
      },
    ];
  }, [store]);

  if (!active) return null;
  const total = steps.length;
  const idx = Math.min(step, total - 1);
  const current = steps[idx];

  const goTo = (i: number) => {
    const clamped = Math.min(total - 1, Math.max(0, i));
    setStep(clamped);
    steps[clamped].run();
  };

  const skip = () => {
    exit();
    pushToast("info", "Presentation skipped. You are now free to explore the application.");
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => pushToast("error", "Fullscreen is not available here."));
  };

  return (
    <section
      aria-label="Guided presentation"
      className="glass-strong fade-in fixed bottom-3 left-1/2 z-[55] flex w-[min(62rem,calc(100%-1.5rem))] -translate-x-1/2 flex-col gap-3 p-4 shadow-2xl sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-cyan-200">
          <Presentation className="h-4 w-4" aria-hidden="true" />
          <span className="font-semibold uppercase tracking-wider">Guided demo</span>
          <span className="mono text-slate-400">
            Step {idx + 1} / {total}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone="violet">{current.label}</Badge>
          <Badge tone="muted">Offline-capable</Badge>
        </div>
      </div>
      <ProgressBar value={(idx + 1) / total} label="Presentation progress" />
      <div className="grid gap-2 sm:grid-cols-[1fr]">
        <h2 className="font-display text-base font-semibold text-white sm:text-lg">{current.title}</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          <span className="font-semibold text-cyan-200">Presenter note: </span>
          {current.note}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={ChevronLeft} onClick={() => goTo(idx - 1)} disabled={idx === 0}>
            Previous
          </Button>
          <Button variant="primary" size="sm" iconRight={ChevronRight} onClick={() => goTo(idx + 1)} disabled={idx === total - 1}>
            Next
          </Button>
          <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => goTo(0)}>
            Restart
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" icon={idx >= 0 && document.fullscreenElement ? Minimize : Maximize} onClick={toggleFullscreen}>
            Fullscreen
          </Button>
          <Button variant="secondary" size="sm" onClick={() => exit()} title="Hide the guide and keep the current app state">
            Exit guided mode
          </Button>
          <Button variant="danger" size="sm" icon={X} onClick={skip}>
            Skip demonstration
          </Button>
        </div>
      </div>
      <p className="text-[11px] text-slate-500">
        Current module: {current.view}. Depths are shown in metres (m) unless changed in Settings. Exit guided mode to interact freely, then reopen it from the top bar.
      </p>
    </section>
  );
}
