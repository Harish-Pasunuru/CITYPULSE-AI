"use client";

import { useMemo, useState } from "react";
import { Activity, ExternalLink, Info, ShieldQuestion } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { refreshEarthquakes } from "@/lib/api";
import { DataCard } from "@/components/ui/DataCard";
import { Badge, Dropdown, GlassPanel, RangeField, SectionHeader } from "@/components/ui/Primitives";
import { BarRows, SchematicMap, type MapPoint } from "@/components/charts/Charts";
import { fmtDateTime, fmtInt } from "@/lib/format";
import { CITY_LIST } from "@/lib/cities";
import { GLOBAL_BOX, INDIA_REGION_BOX, inBox, type GeoBox } from "@/lib/utils";
import type { DataState, QuakeEvent, QuakeFeed } from "@/lib/types";

type Region = "india" | "global";
type TimeWindow = "24h" | "7d" | "all";

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

const REGION_BOX: Record<Region, GeoBox> = { india: INDIA_REGION_BOX, global: GLOBAL_BOX };

function magColor(mag: number): string {
  if (mag >= 6) return "#ef4444";
  if (mag >= 5) return "#fbbf24";
  return "#22d3ee";
}

export function EarthquakeView() {
  const quakes = useAppStore((s) => s.quakes) as DataState<QuakeFeed>;
  const [minMag, setMinMag] = useState(4.5);
  const [region, setRegion] = useState<Region>("india");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("7d");
  const [scenarioId, setScenarioId] = useState<string | null>(null);

  const allEvents = useMemo(() => quakes.data?.events ?? [], [quakes.data]);
  /** Anchor time comes from the feed itself so rendering stays pure. */
  const referenceTime = useMemo(() => {
    const iso = quakes.data?.feedGeneratedAt ?? allEvents[0]?.timeIso;
    if (!iso) return null;
    const t = new Date(iso).getTime();
    return Number.isNaN(t) ? null : t;
  }, [quakes.data, allEvents]);

  const events = useMemo(() => {
    const windowMs = timeWindow === "24h" ? 24 * 3600_000 : timeWindow === "7d" ? 7 * 24 * 3600_000 : Number.POSITIVE_INFINITY;
    return allEvents
      .filter((e) => e.mag >= minMag && inBox(e.lat, e.lon, REGION_BOX[region]))
      .filter((e) => (referenceTime === null ? true : referenceTime - new Date(e.timeIso).getTime() <= windowMs))
      .sort((a, b) => b.timeIso.localeCompare(a.timeIso));
  }, [allEvents, minMag, region, timeWindow, referenceTime]);

  const scenarioEvent = useMemo(
    () => allEvents.find((e) => e.id === scenarioId) ?? allEvents.find((e) => inBox(e.lat, e.lon, INDIA_REGION_BOX)) ?? allEvents[0] ?? null,
    [allEvents, scenarioId],
  );

  const distances = useMemo(() => {
    if (!scenarioEvent) return [];
    return CITY_LIST.map((c) => ({ name: c.name, km: haversineKm(scenarioEvent.lat, scenarioEvent.lon, c.lat, c.lon) })).sort((a, b) => a.km - b.km);
  }, [scenarioEvent]);

  const points: MapPoint[] = events.map((e: QuakeEvent) => ({
    id: e.id,
    lat: e.lat,
    lon: e.lon,
    label: `M${e.mag.toFixed(1)}`,
    color: magColor(e.mag),
    radius: 3 + Math.max(0, e.mag - 4) * 2,
  }));

  const bands = [
    { label: "M4.5–4.9", min: 4.5, max: 5 },
    { label: "M5.0–5.9", min: 5, max: 6 },
    { label: "M6.0+", min: 6, max: 99 },
  ].map((b) => ({
    label: b.label,
    value: events.filter((e) => e.mag >= b.min && e.mag < b.max).length,
  }));
  const maxBand = Math.max(1, ...bands.map((b) => b.value));

  const selected = events.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Earthquake Monitor"
        subtitle="Recorded USGS catalogue events with source and date. This module is monitoring information, not an early-warning system and not an official alert. For official advisories, consult national and state authorities."
        icon={<Activity className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={<Badge tone="muted">Recorded data · not an alert</Badge>}
      />

      <div className="grid gap-4 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <DataCard
            title="USGS M4.5+ feed (7 days)"
            icon={Activity}
            state={quakes}
            onRefresh={() => void refreshEarthquakes()}
            emptyText="Earthquake feed has not been requested yet."
          >
            {(f) => (
              <div className="space-y-1 text-[11px] text-slate-400">
                <p>{f.sourceLabel}</p>
                <p>Feed generated: <span className="mono text-slate-300">{fmtDateTime(f.feedGeneratedAt)}</span></p>
                <p>Events in feed: <span className="mono text-slate-300">{f.events.length}</span></p>
              </div>
            )}
          </DataCard>

          <GlassPanel className="space-y-4 p-4" data-tour="quake-filters">
            <h2 className="font-display text-sm font-semibold text-white">Filters</h2>
            <RangeField label="Minimum magnitude" value={minMag} min={4.5} max={7.5} step={0.1} format={(v) => `M${v.toFixed(1)}`} onChange={setMinMag} />
            <Dropdown<Region>
              label="Region"
              value={region}
              onChange={setRegion}
              options={[
                { value: "india", label: "India & surroundings", hint: "Approx. box 6–37°N, 68–98°E" },
                { value: "global", label: "Global feed", hint: "All events in the feed" },
              ]}
            />
            <Dropdown<TimeWindow>
              label="Time window"
              value={timeWindow}
              onChange={setTimeWindow}
              options={[
                { value: "24h", label: "Last 24 hours" },
                { value: "7d", label: "Last 7 days (feed window)" },
                { value: "all", label: "All events in feed" },
              ]}
            />
            <div>
              <p className="mb-2 text-xs font-medium text-slate-300">Events by magnitude band</p>
              <BarRows rows={bands.map((b, i) => ({ label: b.label, value: b.value, max: maxBand, color: ["#22d3ee", "#fbbf24", "#ef4444"][i], display: String(b.value) }))} />
            </div>
            <p className="flex items-start gap-2 text-[11px] text-slate-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Magnitude filters and region boxes are display selections. Event positions are approximate and the feed can be revised by USGS.
            </p>
          </GlassPanel>
        </div>

        <div className="space-y-4">
          <GlassPanel className="space-y-3 p-4" data-tour="quake-map">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-white">Event map (schematic)</h2>
              <Badge tone="cyan">{events.length} events shown</Badge>
            </div>
            <SchematicMap
              ariaLabel="Schematic map of recorded earthquake events in the selected region"
              points={points}
              bbox={REGION_BOX[region]}
              selectedId={selectedId}
              onSelect={setSelectedId}
              height={300}
            />
            <p className="text-[11px] text-slate-500">Schematic lat/lon plot, not a basemap. Marker size scales with magnitude; colours: cyan &lt; M5, amber M5–5.9, red M6+.</p>
          </GlassPanel>

          <GlassPanel className="space-y-3 p-4">
            <div className="flex items-start gap-2">
              <ShieldQuestion className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
              <div>
                <h2 className="font-display text-sm font-semibold text-white">Educational distance view — not a prediction</h2>
                <p className="text-[11px] text-slate-400">
                  CITYPULSE AI does not predict earthquakes. This panel only helps interpret a recorded event: it shows great-circle distances from the event to the supported city presets. No attenuation, shaking intensity or damage is computed.
                </p>
              </div>
            </div>
            {scenarioEvent ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="cyan">Selected event</Badge>
                  <span className="text-xs text-slate-200">{scenarioEvent.place}</span>
                  <span className="mono text-xs" style={{ color: magColor(scenarioEvent.mag) }}>M{scenarioEvent.mag.toFixed(1)}</span>
                  <span className="mono text-[10px] text-slate-500">{scenarioEvent.lat.toFixed(2)}, {scenarioEvent.lon.toFixed(2)}</span>
                </div>
                <svg viewBox="0 0 320 140" className="w-full rounded-xl bg-[#06111f]" role="img" aria-label="Illustrative distance bands between the selected earthquake and supported cities">
                  {[0.25, 0.5, 0.75].map((r, i) => (
                    <circle key={r} cx="40" cy="70" r={28 + i * 30} fill="none" stroke="rgba(56,189,248,0.25)" strokeDasharray="4 4" />
                  ))}
                  <circle cx="40" cy="70" r="5" fill="#f87171" />
                  <text x="40" y="60" textAnchor="middle" fontSize="8" fill="#fca5a5">event</text>
                  {distances.slice(0, 6).map((d, i) => {
                    const y = 22 + i * 20;
                    const x = Math.min(300, 48 + Math.log10(Math.max(10, d.km)) * 88);
                    return (
                      <g key={d.name}>
                        <line x1="46" y1="70" x2={x} y2={y} stroke="rgba(148,197,230,0.25)" />
                        <circle cx={x} cy={y} r="2.5" fill="#22d3ee" />
                        <text x={x + 4} y={y + 3} fontSize="7.5" fill="#a9bdd6">{d.name} · {fmtInt(d.km)} km</text>
                      </g>
                    );
                  })}
                </svg>
                <p className="text-[10px] text-slate-500">
                  Distances are geometric straight-line values (haversine, mean Earth radius 6371 km) to representative city-centre coordinates. They are not travel times, shake maps or impact estimates.
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-400">Load the feed to select a recorded event.</p>
            )}
          </GlassPanel>

          <GlassPanel className="p-0" data-tour="quake-list">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-xs">
                <caption className="px-4 pt-4 text-left font-display text-sm font-semibold text-white">Recorded events</caption>
                <thead>
                  <tr className="border-b border-cyan-300/10 text-slate-400">
                    <th scope="col" className="px-4 py-2 font-medium">Time (local)</th>
                    <th scope="col" className="px-4 py-2 font-medium">Magnitude</th>
                    <th scope="col" className="px-4 py-2 font-medium">Location</th>
                    <th scope="col" className="px-4 py-2 font-medium">Depth</th>
                    <th scope="col" className="px-4 py-2 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {events.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No events match the current filters in the loaded data.
                      </td>
                    </tr>
                  ) : null}
                  {events.map((e) => (
                    <tr
                      key={e.id}
                      onClick={() => {
                        setSelectedId(e.id);
                        setScenarioId(e.id);
                      }}
                      className={`cursor-pointer border-b border-cyan-300/5 transition hover:bg-cyan-400/5 ${selectedId === e.id ? "bg-cyan-400/10" : ""}`}
                    >
                      <td className="mono px-4 py-2 text-slate-300">{fmtDateTime(e.timeIso)}</td>
                      <td className="px-4 py-2">
                        <span className="mono font-semibold" style={{ color: magColor(e.mag) }}>M{e.mag.toFixed(1)}</span>
                      </td>
                      <td className="px-4 py-2 text-slate-200">{e.place}</td>
                      <td className="mono px-4 py-2 text-slate-300">{e.depthKm.toFixed(1)} km</td>
                      <td className="px-4 py-2">
                        <a href={e.url} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-1 rounded text-cyan-300 hover:underline" onClick={(ev) => ev.stopPropagation()}>
                          USGS <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassPanel>
          {selected ? (
            <p className="text-xs text-slate-400">
              Selected: <span className="text-slate-200">{selected.place}</span> · M{selected.mag.toFixed(1)} · {selected.depthKm.toFixed(1)} km depth.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
