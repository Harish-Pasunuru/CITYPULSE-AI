"use client";

// 3D viewport shell: Canvas + compact floating HUD + camera toolbar + layers + legend + intro.
// In fullscreen the HUD collapses to small floating panels and all wrappers are pointer-events-none so
// orbit, zoom, pan and building selection keep working. Escape exits fullscreen.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Footprints,
  Layers,
  Map as MapIcon,
  Maximize,
  Minimize,
  Moon,
  Orbit,
  RotateCcw,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge, Button, Dropdown, Tooltip } from "@/components/ui/Primitives";
import { HeatGrid } from "@/components/charts/Charts";
import { CityScene, type WeatherState } from "@/components/city3d/CityScene";
import { getCityGeometry } from "@/components/city3d/buildCity";
import { useAppStore } from "@/store/appStore";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { DEPTH_CLASS_COLORS, DEPTH_CLASS_DESCRIPTIONS, classifyDepth } from "@/lib/risk";
import { fmtDepth, fmtSimClock } from "@/lib/format";
import { canvasPixelSize } from "@/lib/canvas";
import { PARAM_LIMITS } from "@/lib/simulation/presets";
import type { CameraCommand, CityModel, LayerKey, RenderQuality, SimulationResult } from "@/lib/types";
import type { WebGLRenderer } from "three";

export interface CityViewportProps {
  city: CityModel;
  result: SimulationResult;
  baseline?: SimulationResult | null;
  step: number;
  split?: number | null;
  mode: "explore" | "compare";
  /** Show unlabelled compact HUD (used inside the two-canvas comparison). */
  compact?: boolean;
  /** Sync camera pose with another canvas (comparison mode). */
  syncId?: string;
  /** Hide camera toolbar / hint overlays (paired canvas). */
  minimal?: boolean;
  className?: string;
  /** Optional real geographic dataset (footprints / roads / water / terrain). */
  geographic?: import("@/lib/types").GeographicDataset;
}

const LAYER_CHIPS: Array<{ key: LayerKey; label: string; hint: string }> = [
  { key: "floodRisk", label: "Flood risk", hint: "Zone tint by simulated depth class" },
  { key: "waterDepth", label: "Water depth", hint: "Transparent simulated water; visual scale ×10, true depth shown in the HUD" },
  { key: "elevation", label: "Elevation", hint: "Terrain coloured by elevation (relief ×6)" },
  { key: "drainage", label: "Drainage", hint: "Zone-to-outfall links coloured by drain utilisation" },
  { key: "vulnerability", label: "Vulnerability", hint: "Buildings coloured by zone vulnerability class" },
  { key: "roadAccess", label: "Road access", hint: "Roads coloured by simulated depth class (model output)" },
  { key: "interventions", label: "Hypothetical fixes", hint: "Virtual infrastructure improvements (not built)" },
];

const QUALITY_OPTIONS: Array<{ value: RenderQuality; label: string; hint: string }> = [
  { value: "low", label: "Low", hint: "No shadows, fewer particles, 1× resolution" },
  { value: "balanced", label: "Balanced", hint: "Shadows, adaptive resolution" },
  { value: "high", label: "High", hint: "Shadows, up to 2× resolution" },
];

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Adaptive quality: if the first seconds run below ~24 fps, step rendering quality down once. */
function FpsProbe({ enabled, onSlow }: { enabled: boolean; onSlow: (fps: number) => void }) {
  const acc = useRef({ t: 0, frames: 0, reported: false });
  useFrame((_, delta) => {
    if (!enabled || acc.current.reported) return;
    acc.current.t += delta;
    acc.current.frames += 1;
    if (acc.current.t >= 4) {
      const fps = acc.current.frames / acc.current.t;
      acc.current.reported = true;
      if (fps < 24) onSlow(fps);
    }
  });
  return null;
}

/**
 * Keeps the renderer's drawing buffer in step with its container.
 *
 * R3F sizes the canvas once, at mount. Layout-changing states — exiting fullscreen, rotating a
 * device, resizing a split-view pane — otherwise leave the canvas at its previous resolution or
 * overflowing its container, which reads as a frozen or clipped city.
 */
function CanvasResizeSync({
  containerRef,
  rendererRef,
  ready,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  rendererRef: RefObject<WebGLRenderer | null>;
  ready: boolean;
}) {
  useEffect(() => {
    const container = containerRef.current;
    const renderer = rendererRef.current;
    if (!ready || !container || !renderer) return;
    const canvas = renderer.domElement;
    const apply = () => {
      const size = canvasPixelSize(container.clientWidth, container.clientHeight);
      renderer.setSize(size.width, size.height, false);
      canvas.style.width = "100%";
      canvas.style.height = "100%";
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef, rendererRef, ready]);
  return null;
}

export function CityViewport({
  city,
  result,
  baseline = null,
  step,
  split = null,
  mode,
  compact = false,
  syncId,
  minimal = false,
  className = "",
  geographic,
}: CityViewportProps) {
  const layers = useAppStore((s) => s.layers);
  const setLayer = useAppStore((s) => s.setLayer);
  const selection = useAppStore((s) => s.selectedObject);
  const setSelection = useAppStore((s) => s.setSelectedObject);
  const cameraCommand = useAppStore((s) => s.cameraCommand);
  const sendCamera = useAppStore((s) => s.sendCamera);
  const freeOrbit = useAppStore((s) => s.freeOrbit);
  const introDone = useAppStore((s) => s.introDone);
  const finishIntro = useAppStore((s) => s.finishIntro);
  const quality = useAppStore((s) => s.prefs.renderQuality);
  const night = useAppStore((s) => s.prefs.sceneTimeOfDay) === "night";
  const depthUnit = useAppStore((s) => s.prefs.depthUnit);
  const setPreferences = useAppStore((s) => s.setPreferences);
  const reducedPref = useAppStore((s) => s.prefs.reducedMotion);
  const pushToast = useAppStore((s) => s.pushToast);
  const playing = useAppStore((s) => s.playing);
  const reduceMotion = useReducedMotion(reducedPref);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const [rendererReady, setRendererReady] = useState(false);
  const [webgl] = useState<"checking" | "ok" | "unavailable">(() =>
    typeof document === "undefined" ? "checking" : hasWebGL() ? "ok" : "unavailable",
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(true);
  const [infoOpen, setInfoOpen] = useState(true);
  void compact;

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === containerRef.current && containerRef.current !== null);
    document.addEventListener("fullscreenchange", onChange);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const geo = useMemo(() => getCityGeometry(city), [city]);
  const safeStep = Math.min(Math.max(0, step), result.steps.length - 1);
  const stepMinute = result.steps[safeStep].minute;
  const maxDepth = Math.max(0, ...result.steps[safeStep].zoneDepthM);
  const meanDepth = result.steps[safeStep].zoneDepthM.reduce((a, b) => a + b, 0) / Math.max(1, result.steps[safeStep].zoneDepthM.length);
  const raining = result.params.rainfallIntensityMmH > 0 && stepMinute < result.params.rainfallDurationMin;
  const weather: WeatherState = {
    raining,
    rain: raining ? Math.min(1, result.params.rainfallIntensityMmH / PARAM_LIMITS.rainfallIntensityMmH.max) : 0,
  };

  const onPickBuilding = useCallback(
    (index: number) => {
      const b = geo.buildings[index];
      if (b) setSelection({ kind: "building", zoneIndex: b.zoneIndex, index });
    },
    [geo, setSelection],
  );
  const onPickRoad = useCallback(
    (index: number) => {
      const seg = geo.roads[index];
      if (seg) setSelection({ kind: "road", zoneIndex: seg.zoneIndex, index });
    },
    [geo, setSelection],
  );
  const onSlow = useCallback(
    (fps: number) => {
      const current = useAppStore.getState().prefs.renderQuality;
      if (current === "low") return;
      const next: RenderQuality = current === "high" ? "balanced" : "low";
      setPreferences({ renderQuality: next });
      pushToast("warning", `Rendering quality lowered to ${next} (about ${Math.round(fps)} fps) to keep the simulation responsive.`);
    },
    [setPreferences, pushToast],
  );

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void el.requestFullscreen?.().catch(() => pushToast("error", "Fullscreen is not available in this browser."));
    }
  };

  const screenshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `citypulse-${city.id}-${fmtSimClock(stepMinute).replace(":", "")}.png`;
      a.click();
      pushToast("success", "Screenshot exported (PNG of the current 3D view).");
    } catch {
      pushToast("error", "The browser blocked the screenshot export.");
    }
  };

  const dpr: [number, number] = quality === "high" ? [1, 2] : quality === "balanced" ? [1, 1.6] : [1, 1];
  const introActive = !introDone && !syncId;
  const showHud = !minimal;

  const cameraButtons: Array<{ label: string; icon: typeof Box; onClick: () => void; pressed?: boolean }> = [
    { label: "Isometric view", icon: Box, onClick: () => sendCamera("isometric") },
    { label: "Top-down view", icon: MapIcon, onClick: () => sendCamera("top") },
    { label: "Street-level view", icon: Footprints, onClick: () => sendCamera("street") },
    { label: "Free orbit (slow auto-rotate)", icon: Orbit, onClick: () => sendCamera("free"), pressed: freeOrbit },
    { label: "Zoom in", icon: ZoomIn, onClick: () => sendCamera("zoomIn") },
    { label: "Zoom out", icon: ZoomOut, onClick: () => sendCamera("zoomOut") },
    { label: "Reset camera", icon: RotateCcw, onClick: () => sendCamera("reset") },
  ];

  const fallbackValues = result.zones.map((z) => ({
    label: z.zoneId.split("-")[1],
    value: z.peakDepthM.toFixed(2),
    color: DEPTH_CLASS_COLORS[z.depthClass],
    ariaLabel: `${z.locality}: peak depth ${z.peakDepthM.toFixed(2)} m, ${z.depthClass}`,
  }));

  const activeLayers = LAYER_CHIPS.filter((l) => layers[l.key]).length;

  return (
    <div
      ref={containerRef}
      className={`relative h-full min-h-[300px] w-full overflow-hidden bg-[#071222] ring-1 ring-cyan-300/10 ${
        fullscreen ? "h-screen w-screen rounded-none" : "rounded-2xl"
      } ${className}`}
    >
      <div className="glow-radial pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

      {webgl === "ok" ? (
        <div
          className="absolute inset-0"
          role="application"
          aria-label={`Interactive 3D city model of ${city.name}. Drag to orbit, scroll or pinch to zoom. Use the camera toolbar for presets.`}
        >
          <Canvas
            dpr={dpr}
            shadows={quality !== "low"}
            camera={{ position: [238, 196, 238], fov: 36, near: 1, far: 3200 }}
            gl={{ antialias: quality !== "low", alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
            onCreated={({ gl }) => {
              gl.localClippingEnabled = true;
              canvasRef.current = gl.domElement;
              rendererRef.current = gl;
              setRendererReady(true);
            }}
            onPointerMissed={() => setSelection(null)}
            className="touch-none"
          >
            <CanvasResizeSync containerRef={containerRef} rendererRef={rendererRef} ready={rendererReady} />
            <CityScene
              city={city}
              geo={geo}
              result={result}
              baseline={baseline}
              split={split}
              step={safeStep}
              layers={layers}
              selection={selection}
              cameraCommand={cameraCommand}
              introActive={introActive}
              freeOrbit={freeOrbit}
              reduceMotion={reduceMotion}
              quality={quality}
              night={night}
              weather={weather}
              onIntroEnd={finishIntro}
              onPickBuilding={onPickBuilding}
              onPickRoad={onPickRoad}
              syncId={syncId}
              geographic={geographic}
            />
            <FpsProbe enabled={quality !== "low" && !reduceMotion && !syncId} onSlow={onSlow} />
          </Canvas>
        </div>
      ) : webgl === "unavailable" ? (
        <div className="absolute inset-0 overflow-auto p-4 pt-20">
          <div className="glass mx-auto max-w-xl p-4">
            <p className="font-display text-base text-white">3D view unavailable (WebGL not supported)</p>
            <p className="mt-1 text-sm text-slate-300">
              The simulation still runs. The accessible 2D grid below shows the same zone results (peak simulated depth, metres).
            </p>
            <div className="mt-4">
              <HeatGrid items={fallbackValues} />
            </div>
          </div>
        </div>
      ) : (
        <div className="grid h-full place-items-center text-sm text-slate-400">Starting 3D renderer…</div>
      )}

      {showHud ? (
        <>
          {/* Top-left: compact simulation strip (collapsible) */}
          <div className="pointer-events-none absolute left-2 top-2 z-20 flex max-w-[min(22rem,60%)] flex-col gap-1.5 sm:left-3 sm:top-3">
            <div className="glass pointer-events-auto overflow-hidden">
              <button
                type="button"
                onClick={() => setInfoOpen((v) => !v)}
                aria-expanded={infoOpen}
                className="focusable flex w-full items-center gap-2 px-2.5 py-1.5 text-left"
              >
                <span className={`status-dot ${raining ? "pulse" : ""}`} style={{ background: raining ? "#38bdf8" : "#34d399", color: raining ? "#38bdf8" : "#34d399" }} aria-hidden="true" />
                <span className="font-display truncate text-[12px] font-semibold text-white">{city.name}</span>
                <span className="mono text-[10px] text-cyan-200">{fmtSimClock(stepMinute)}</span>
                <span className="ml-auto text-slate-400">{infoOpen ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}</span>
              </button>
              {infoOpen ? (
                <div className="space-y-1 px-2.5 pb-2 text-[10px] leading-snug text-slate-300">
                  <p>
                    Max {fmtDepth(maxDepth, depthUnit)} · mean {fmtDepth(meanDepth, depthUnit)} · {raining ? "rain falling" : "no rain at this step"}
                  </p>
                  <p className="text-slate-500">
                    Representative procedural city · not actual infrastructure. Relief ×6, water drawn ×10 (true depths listed).
                  </p>
                </div>
              ) : null}
            </div>
            {introActive && webgl === "ok" ? (
              <div className="glass pointer-events-auto flex items-center gap-2 px-2.5 py-1.5">
                <span className="text-[11px] text-slate-200">Cinematic overview</span>
                <Button size="sm" variant="secondary" onClick={finishIntro}>
                  Skip intro
                </Button>
              </div>
            ) : null}
          </div>

          {/* Right: camera toolbar + exit fullscreen */}
          <div className="pointer-events-none absolute right-2 top-2 z-20 flex flex-col items-end gap-1.5 sm:right-3 sm:top-3">
            <div className="pointer-events-auto flex items-center gap-1">
              <Tooltip label={night ? "Switch to daytime" : "Switch to night"} side="bottom">
                <button
                  type="button"
                  aria-label={night ? "Switch to daytime rendering" : "Switch to night rendering"}
                  aria-pressed={night}
                  onClick={() => setPreferences({ sceneTimeOfDay: night ? "day" : "night" })}
                  className={`glass focusable grid h-8 w-8 place-items-center rounded-lg transition hover:text-cyan-200 ${night ? "text-amber-200" : "text-slate-200"}`}
                >
                  {night ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
                </button>
              </Tooltip>
              <Tooltip label={fullscreen ? "Exit fullscreen (Esc)" : "Fullscreen"} side="bottom">
                <button
                  type="button"
                  aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                  onClick={toggleFullscreen}
                  className="glass focusable grid h-8 w-8 place-items-center rounded-lg text-slate-200 transition hover:text-cyan-200"
                >
                  {fullscreen ? <Minimize className="h-4 w-4" aria-hidden="true" /> : <Maximize className="h-4 w-4" aria-hidden="true" />}
                </button>
              </Tooltip>
            </div>
            <div role="toolbar" aria-label="Camera controls" aria-orientation="vertical" className="glass pointer-events-auto flex flex-col gap-0.5 p-1">
              {cameraButtons.map((b) => (
                <Tooltip key={b.label} label={b.label} side="bottom">
                  <button
                    type="button"
                    aria-label={b.label}
                    aria-pressed={b.pressed}
                    onClick={b.onClick}
                    className={`focusable grid h-7 w-7 place-items-center rounded-md transition hover:bg-cyan-400/10 hover:text-cyan-200 ${b.pressed ? "bg-cyan-400/20 text-cyan-100" : "text-slate-300"}`}
                  >
                    <b.icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </Tooltip>
              ))}
              <div className="my-0.5 h-px bg-cyan-300/10" />
              <Tooltip label="Export screenshot (PNG)" side="bottom">
                <button
                  type="button"
                  aria-label="Export screenshot as PNG"
                  onClick={screenshot}
                  disabled={webgl !== "ok"}
                  className="focusable grid h-7 w-7 place-items-center rounded-md text-slate-300 transition hover:bg-cyan-400/10 hover:text-cyan-200 disabled:opacity-40"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
            <div className="glass pointer-events-auto w-[7.5rem] p-1">
              <Dropdown value={quality} options={QUALITY_OPTIONS} align="right" onChange={(v) => setPreferences({ renderQuality: v })} />
            </div>
          </div>

          {/* Bottom-left: compact collapsible risk legend */}
          <div className="pointer-events-none absolute bottom-2 left-2 z-20 hidden sm:bottom-3 sm:left-3 sm:block">
            <div className="glass pointer-events-auto w-auto min-w-[9.5rem] max-w-[13rem] overflow-hidden">
              <button
                type="button"
                onClick={() => setLegendOpen((v) => !v)}
                aria-expanded={legendOpen}
                className="focusable flex w-full items-center justify-between px-2.5 py-1.5"
              >
                <span className="font-display text-[10px] font-semibold uppercase tracking-wide text-slate-200">Depth legend (m)</span>
                {legendOpen ? <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> : <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />}
              </button>
              {legendOpen ? (
                <ul className="space-y-1 px-2.5 pb-2" title="Zone-average simulated depth classes; water is drawn at ×10 for visibility">
                  {(["Low", "Moderate", "High", "Severe"] as const).map((cls) => (
                    <li key={cls} className="flex items-center gap-1.5 text-[10px] text-slate-300">
                      <span className="legend-swatch shrink-0" style={{ background: DEPTH_CLASS_COLORS[cls] }} aria-hidden="true" />
                      <span className="font-medium">{cls}</span>
                    </li>
                  ))}
                  <li className="pt-0.5 text-[9px] leading-snug text-slate-500">
                    Draw scale ×10 · now {classifyDepth(maxDepth)}
                  </li>
                </ul>
              ) : null}
            </div>
          </div>

          {/* Bottom-right: floating layer control */}
          <div className="pointer-events-none absolute bottom-2 right-2 z-20 flex flex-col items-end gap-1.5 sm:bottom-3 sm:right-3">
            <div className="glass pointer-events-auto max-w-[calc(100vw-1rem)]">
              <button
                type="button"
                onClick={() => setLayersOpen((v) => !v)}
                aria-expanded={layersOpen}
                className="focusable flex w-full items-center gap-1.5 px-2.5 py-1.5 text-[11px] text-slate-200"
              >
                <Layers className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                Layers
                <Badge tone="cyan">{activeLayers}</Badge>
                {layersOpen ? <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> : <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />}
              </button>
              {layersOpen ? (
                <div role="group" aria-label="Visualisation layers" className="flex max-w-[15rem] flex-wrap gap-1 px-2 pb-2">
                  {LAYER_CHIPS.map((chip) => {
                    const on = layers[chip.key];
                    return (
                      <Tooltip key={chip.key} label={chip.hint} side="top">
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => setLayer(chip.key, !on)}
                          className={`focusable rounded-full px-2 py-1 text-[10px] font-medium transition ${
                            on ? "bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/50" : "bg-white/5 text-slate-400 hover:text-slate-100"
                          }`}
                        >
                          {chip.label}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>
              ) : null}
            </div>
            {mode === "compare" ? <Badge tone="violet">Before / after split</Badge> : null}
          </div>
        </>
      ) : (
        <div className="pointer-events-none absolute bottom-2 right-2 z-20">
          <Badge tone="muted">Camera synced</Badge>
        </div>
      )}
    </div>
  );
}
