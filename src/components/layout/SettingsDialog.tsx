"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { Button, Dropdown, Toggle } from "@/components/ui/Primitives";
import { ConfirmDialog, Modal } from "@/components/ui/Overlays";
import { DEFAULT_LAYERS } from "@/lib/preferences";
import type { LayerKey, Preferences } from "@/lib/types";
import { PREFERENCES_KEY, PREFERENCES_VERSION } from "@/lib/preferences";

const LAYER_LABELS: Array<{ key: LayerKey; label: string }> = [
  { key: "floodRisk", label: "Flood risk tint" },
  { key: "waterDepth", label: "Simulated water depth" },
  { key: "elevation", label: "Terrain elevation colouring" },
  { key: "drainage", label: "Drainage network" },
  { key: "vulnerability", label: "Building vulnerability" },
  { key: "roadAccess", label: "Road accessibility" },
  { key: "interventions", label: "Hypothetical improvements" },
];

export function SettingsDialog() {
  const open = useAppStore((s) => s.settingsOpen);
  const setOpen = useAppStore((s) => s.setSettingsOpen);
  if (!open) return null;
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Settings" width="max-w-2xl" footer={<Button variant="primary" onClick={() => setOpen(false)}>Done</Button>}>
      <SettingsBody />
    </Modal>
  );
}

function SettingsBody() {
  const prefs = useAppStore((s) => s.prefs);
  const setPrefs = useAppStore((s) => s.setPreferences);
  const resetPrefs = useAppStore((s) => s.resetPreferences);
  const [confirmReset, setConfirmReset] = useState(false);

  const setLayerDefault = (key: LayerKey, value: boolean) =>
    setPrefs({ defaultLayers: { ...prefs.defaultLayers, [key]: value } });

  return (
    <div className="space-y-6">
      <section aria-labelledby="set-render" className="space-y-3">
        <h3 id="set-render" className="font-display text-sm font-semibold text-white">Rendering & motion</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Dropdown<Preferences["renderQuality"]>
            label="Rendering quality"
            value={prefs.renderQuality}
            onChange={(v) => setPrefs({ renderQuality: v })}
            options={[
              { value: "low", label: "Low", hint: "No shadows, fewer props" },
              { value: "balanced", label: "Balanced", hint: "Default" },
              { value: "high", label: "High", hint: "Shadows, up to 2× resolution" },
            ]}
          />
          <Dropdown<Preferences["sceneTimeOfDay"]>
            label="3D city lighting"
            value={prefs.sceneTimeOfDay}
            onChange={(v) => setPrefs({ sceneTimeOfDay: v })}
            options={[
              { value: "day", label: "Daylight", hint: "Sun, soft shadows, sky gradient" },
              { value: "night", label: "Night", hint: "Moonlight with lit windows and streetlights" },
            ]}
          />
          <Dropdown<Preferences["reducedMotion"]>
            label="Reduced motion"
            value={prefs.reducedMotion}
            onChange={(v) => setPrefs({ reducedMotion: v })}
            options={[
              { value: "system", label: "Follow system" },
              { value: "on", label: "Always reduce motion" },
              { value: "off", label: "Allow animation" },
            ]}
          />
        </div>
      </section>

      <section aria-labelledby="set-units" className="space-y-3">
        <h3 id="set-units" className="font-display text-sm font-semibold text-white">Measurement display</h3>
        <p className="text-xs text-slate-400">Display units only. Simulation calculations always use SI units.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Dropdown<Preferences["temperatureUnit"]>
            label="Temperature"
            value={prefs.temperatureUnit}
            onChange={(v) => setPrefs({ temperatureUnit: v })}
            options={[
              { value: "C", label: "Celsius (°C)" },
              { value: "F", label: "Fahrenheit (°F)" },
            ]}
          />
          <Dropdown<Preferences["rainfallUnit"]>
            label="Rainfall"
            value={prefs.rainfallUnit}
            onChange={(v) => setPrefs({ rainfallUnit: v })}
            options={[
              { value: "mm", label: "Millimetres (mm)" },
              { value: "in", label: "Inches (in)" },
            ]}
          />
          <Dropdown<Preferences["depthUnit"]>
            label="Water depth"
            value={prefs.depthUnit}
            onChange={(v) => setPrefs({ depthUnit: v })}
            options={[
              { value: "m", label: "Metres (m)" },
              { value: "ft", label: "Feet (ft)" },
            ]}
          />
          <Dropdown<Preferences["volumeUnit"]>
            label="Water volume"
            value={prefs.volumeUnit}
            onChange={(v) => setPrefs({ volumeUnit: v })}
            options={[
              { value: "m3", label: "Cubic metres (m³)" },
              { value: "ML", label: "Megalitres (ML)" },
            ]}
          />
        </div>
      </section>

      <section aria-labelledby="set-layers" className="space-y-1">
        <h3 id="set-layers" className="font-display text-sm font-semibold text-white">Default map layers</h3>
        <p className="text-xs text-slate-400">Layers used when the 3D views are opened. You can still toggle them in each view.</p>
        <div className="grid gap-x-6 sm:grid-cols-2">
          {LAYER_LABELS.map((l) => (
            <Toggle key={l.key} label={l.label} checked={prefs.defaultLayers[l.key]} onChange={(v) => setLayerDefault(l.key, v)} />
          ))}
        </div>
      </section>

      <section aria-labelledby="set-demo" className="space-y-2">
        <h3 id="set-demo" className="font-display text-sm font-semibold text-white">Demonstration & data</h3>
        <Toggle
          label="Demonstration mode (offline)"
          description="Disables live network requests and uses bundled, dated snapshots. Labels show Demo data."
          checked={prefs.demoMode}
          onChange={(v) => {
            setPrefs({ demoMode: v });
            const s = useAppStore.getState();
            void import("@/lib/api").then((api) => {
              void api.refreshWeather(s.cityId);
              void api.refreshEarthquakes();
            });
          }}
        />
        <p className="text-[11px] text-slate-500">
          Stored in this browser under <span className="mono">{PREFERENCES_KEY}</span> (schema v{PREFERENCES_VERSION}). No account or API key is needed.
        </p>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 border-t border-cyan-300/10 pt-4">
        <p className="text-xs text-slate-400">Reset restores default preferences and layers. Saved scenarios are not affected.</p>
        <Button variant="danger" icon={RotateCcw} onClick={() => setConfirmReset(true)}>
          Reset settings
        </Button>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset settings?"
        message="Rendering, unit, motion, demo and default-layer preferences will return to their defaults. Scenarios are kept."
        confirmLabel="Reset settings"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetPrefs();
          setConfirmReset(false);
        }}
      />
      <span className="sr-only">Default layers: {Object.keys(DEFAULT_LAYERS).length}</span>
    </div>
  );
}
