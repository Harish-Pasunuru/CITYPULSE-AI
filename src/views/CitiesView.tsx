"use client";

import { LocationSelector } from "@/components/location/LocationSelector";
import { RoadGuardPanel } from "@/components/roadguard/RoadGuardPanel";
import { useMemo, useState } from "react";
import { CloudRain, MapPin, Search } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { refreshWeather } from "@/lib/api";
import { CITY_LIST, CITY_PROFILES } from "@/lib/cities";
import { useSimulationBundle } from "@/hooks/useSimulation";
import { DataCard } from "@/components/ui/DataCard";
import { Badge, Button, GlassPanel, SectionHeader, Tabs } from "@/components/ui/Primitives";
import { SchematicMap } from "@/components/charts/Charts";
import { CityPlanMap, PlanLegend } from "@/components/charts/CityPlanMap";
import { fmtInt, fmtRain, fmtTemp } from "@/lib/format";
import type { CityId } from "@/lib/types";

const WEATHER_TEXT: Record<number, string> = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Rime fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Dense drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
  80: "Rain showers", 81: "Showers", 82: "Violent showers", 95: "Thunderstorm", 96: "Thunderstorm + hail", 99: "Severe thunderstorm",
};

function weatherLabel(code: number): string {
  return WEATHER_TEXT[code] ?? "Mixed conditions";
}

export function CitiesView() {
  const activeLocation = useAppStore((s) => s.activeLocation);
  const setCity = useAppStore((s) => s.setCity);
  const setView = useAppStore((s) => s.setView);
  const selectZone = useAppStore((s) => s.selectZone);
  const selectedZone = useAppStore((s) => s.selectedZoneIndex);
  const prefs = useAppStore((s) => s.prefs);
  const weather = useAppStore((s) => s.weather[activeLocation.id]);
  const [query, setQuery] = useState("");
  const [mapMode, setMapMode] = useState<"depth" | "elevation" | "plan">("depth");
  const [mapTab, setMapTab] = useState("plan");
  const { city, scenario } = useSimulationBundle();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CITY_LIST;
    return CITY_LIST.filter((c) => `${c.name} ${c.state} ${c.code}`.toLowerCase().includes(q));
  }, [query]);

  const points = CITY_LIST.map((c) => ({
    id: c.id,
    lat: c.lat,
    lon: c.lon,
    label: c.name,
    color: c.id === activeLocation.cityId ? "#22d3ee" : "#64748b",
    radius: c.id === activeLocation.cityId ? 7 : 5,
  }));

  const select = (id: CityId) => setCity(id);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Cities & Map"
        subtitle="Search any city worldwide, use the device location, or pick one of the bundled presets. Coordinates are approximate reference points; elevation is from the Open-Meteo DEM. Zone parameters, buildings and terrain are synthetic and labelled."
        icon={<MapPin className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={<Badge tone="cyan">{CITY_LIST.length} city presets</Badge>}
      />

      <div className="max-w-xl" data-tour="cities-search">
        <LocationSelector variant="panel" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="space-y-4">
          <GlassPanel className="space-y-3 p-4" data-tour="cities-presets">
            <label className="relative block">
              <span className="sr-only">Search cities</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-300/80" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by city, state or code…"
                className="focusable w-full rounded-xl border border-cyan-300/20 bg-[#06111f] py-2.5 pl-10 pr-3 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </label>
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">No city matches “{query}”.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="City presets">
                {filtered.map((c) => {
                  const active = c.id === activeLocation.cityId;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => select(c.id)}
                        className={`focusable card-lift flex w-full flex-col gap-1 rounded-xl border p-3 text-left transition ${active ? "border-cyan-300/60 bg-cyan-400/10" : "border-cyan-300/10 bg-white/[0.02] hover:border-cyan-300/30"}`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-white">{c.name}</span>
                          {active ? <Badge tone="cyan">Active</Badge> : <span className="mono text-[10px] text-slate-500">{c.code}</span>}
                        </span>
                        <span className="text-[11px] text-slate-400">{c.state}</span>
                        <span className="mono text-[10px] text-slate-500">{c.lat.toFixed(3)}°N, {c.lon.toFixed(3)}°E · DEM {c.demElevationM} m</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </GlassPanel>

          <div data-tour="roadguard">
            <RoadGuardPanel compact />
          </div>

          <GlassPanel className="space-y-3 p-4" data-tour="cities-map">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-white">{mapTab === "plan" ? `${city.name} · representative plan` : "Supported cities · coordinates"}</h2>
              <Tabs
                items={[
                  { id: "plan", label: "Representative plan" },
                  { id: "national", label: "National overview" },
                ]}
                value={mapTab}
                onChange={setMapTab}
                label="Map view"
              />
            </div>
            {mapTab === "plan" ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <Tabs
                    items={[
                      { id: "depth", label: "Simulated depth" },
                      { id: "elevation", label: "Elevation" },
                      { id: "plan", label: "Base plan" },
                    ]}
                    value={mapMode}
                    onChange={(v) => setMapMode(v as typeof mapMode)}
                    label="Plan colouring"
                  />
                  <span className="text-[10px] text-slate-500">Click a zone to inspect it in the simulator.</span>
                </div>
                <CityPlanMap
                  city={city}
                  depthByZone={scenario.zones.map((z) => z.peakDepthM)}
                  mode={mapMode}
                  selectedZone={selectedZone}
                  height={400}
                  onSelectZone={(i) => {
                    selectZone(i);
                    setView("simulator");
                  }}
                />
                <PlanLegend mode={mapMode === "plan" ? "plan" : "depth"} />
                <p className="text-[10px] text-slate-500">
                  Procedural representative layout generated from the synthetic zone model. It is not a survey or a basemap, and roads, buildings and water bodies are illustrative. Water bodies and channels indicate existing representative infrastructure; hypothetical fixes are only shown in the 3D layers.
                </p>
              </>
            ) : (
              <>
                <SchematicMap ariaLabel="Schematic map of supported city presets" points={points} selectedId={activeLocation.cityId} onSelect={(id) => select(id as CityId)} height={380} />
                <p className="text-[10px] text-slate-500">Schematic latitude/longitude plot with graticule, not a geographic basemap. Coordinates: approximate public reference values (rounded). Click a marker to switch the active city.</p>
              </>
            )}
          </GlassPanel>
        </div>

        <aside className="space-y-4">
          <DataCard
            title={`Live weather · ${activeLocation.name}`}
            icon={CloudRain}
            state={weather ?? { status: "idle", origin: "none", data: null, source: "Open-Meteo forecast API", lastSuccessAt: null, error: null }}
            onRefresh={() => void refreshWeather()}
            emptyText="Request weather for this city."
          >
            {(w) => (
              <div className="space-y-2">
                <p className="text-sm text-slate-200">
                  <span className="font-display text-2xl text-white">{fmtTemp(w.temperatureC, prefs.temperatureUnit)}</span>
                  <span className="ml-2 text-xs text-slate-400">{weatherLabel(w.weatherCode)} · rain now {fmtRain(w.precipitationMm, prefs.rainfallUnit)}</span>
                </p>
                <ul className="space-y-1">
                  {w.daily.slice(0, 7).map((d) => (
                    <li key={d.date} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.02] px-2 py-1 text-[10px]">
                      <span className="w-16 text-slate-400">{new Date(d.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" })}</span>
                      <span className="flex-1 truncate text-slate-300">{weatherLabel(d.weatherCode)}</span>
                      <span className="mono text-slate-100">{fmtInt(d.minTempC)}–{fmtInt(d.maxTempC)}°</span>
                      <span className="mono w-10 text-right text-cyan-300">{d.precipitationMm.toFixed(1)}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[9px] text-slate-500">7-day forecast · source {w.source}</p>
              </div>
            )}
          </DataCard>

          <GlassPanel className="space-y-3 p-4">
            <h2 className="font-display text-sm font-semibold text-white">{city.name} · data provenance</h2>
            <dl className="space-y-2 text-[11px]">
              <div>
                <dt className="text-slate-400">Coordinates (reference, rounded)</dt>
                <dd className="mono text-slate-100">{city.lat.toFixed(4)}, {city.lon.toFixed(4)} · {city.timezone}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Elevation (Open-Meteo DEM)</dt>
                <dd className="mono text-slate-100">{city.demElevationM} m (model baseline{city.syntheticLocation ? "; assumed" : ""})</dd>
              </div>
              <div>
                <dt className="text-slate-400">Synthetic parameters</dt>
                <dd className="text-slate-100">Relief ±{city.reliefM} m; density {Math.round(city.means.density * 100)}%; drainage {city.means.drainageMmH} mm/h; infiltration {city.means.soilMmH} mm/h{city.syntheticLocation ? " (assumed from nearest bundled profile)" : ""}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Representative localities</dt>
                <dd className="text-slate-100">{city.localities.slice(0, 8).join(", ")}…</dd>
              </div>
            </dl>
            <p className="rounded-lg bg-amber-400/5 px-2.5 py-2 text-[11px] leading-snug text-amber-100/90">{city.notes}</p>
          </GlassPanel>

          <Button variant="primary" icon={MapPin} onClick={() => setView("simulator")} className="w-full">
            Open 3D model for {city.name}
          </Button>
        </aside>
      </div>
    </div>
  );
}
