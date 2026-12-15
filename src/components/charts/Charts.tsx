"use client";

import { useId, type MouseEvent } from "react";
import { DEPTH_THRESHOLDS_M } from "@/lib/risk";

export interface ChartSeries {
  label: string;
  color: string;
  values: number[];
}

/** Multi-series line chart. Click or tap to seek (used for the simulation timeline). */
export function LineChart({
  series,
  cursor = null,
  onSeek,
  height = 150,
  ariaLabel,
  formatY = (v: number) => v.toFixed(0),
  xTicks = [],
}: {
  series: ChartSeries[];
  cursor?: number | null;
  onSeek?: (index: number) => void;
  height?: number;
  ariaLabel: string;
  formatY?: (v: number) => string;
  xTicks?: Array<{ index: number; label: string }>;
}) {
  const gid = useId().replace(/:/g, "");
  const W = 600;
  const H = height;
  const padL = 56;
  const padR = 12;
  const padT = 10;
  const padB = 22;
  const n = Math.max(2, ...series.map((s) => s.values.length));
  const yMax = Math.max(1e-9, ...series.flatMap((s) => s.values));
  const x = (i: number) => padL + (i / (n - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - v / yMax) * (H - padT - padB);
  const path = (vals: number[]) => vals.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  const handle = (e: MouseEvent<SVGSVGElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.round(((px - padL) / (W - padL - padR)) * (n - 1));
    onSeek(Math.min(n - 1, Math.max(0, idx)));
  };

  const first = series[0];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={ariaLabel}
      className={`h-auto w-full select-none ${onSeek ? "cursor-crosshair" : ""}`}
      onClick={onSeek ? handle : undefined}
    >
      <defs>
        <linearGradient id={`${gid}-area`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={first?.color ?? "#22d3ee"} stopOpacity="0.35" />
          <stop offset="100%" stopColor={first?.color ?? "#22d3ee"} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((t) => {
        const yy = padT + t * (H - padT - padB);
        return (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={yy} y2={yy} stroke="rgba(125,211,252,0.12)" strokeDasharray="3 4" />
            <text x={padL - 6} y={yy + 3} textAnchor="end" fontSize="10" fill="#7f97b5" className="mono">
              {formatY(yMax * (1 - t))}
            </text>
          </g>
        );
      })}
      {first ? <path d={`${path(first.values)} L${x(n - 1)},${H - padB} L${x(0)},${H - padB} Z`} fill={`url(#${gid}-area)`} /> : null}
      {series.map((s) => (
        <path key={s.label} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {xTicks.map((t) => (
        <text key={`${t.index}-${t.label}`} x={x(t.index)} y={H - 6} textAnchor="middle" fontSize="10" fill="#7f97b5">
          {t.label}
        </text>
      ))}
      {cursor !== null && cursor !== undefined && first ? (
        <g>
          <line x1={x(Math.min(cursor, n - 1))} x2={x(Math.min(cursor, n - 1))} y1={padT} y2={H - padB} stroke="#e0faff" strokeOpacity="0.7" strokeDasharray="4 3" />
          {series.map((s) => (
            <circle key={s.label} cx={x(Math.min(cursor, n - 1))} cy={y(s.values[Math.min(cursor, s.values.length - 1)] ?? 0)} r={3.5} fill={s.color} stroke="#071425" strokeWidth={1.5} />
          ))}
        </g>
      ) : null}
    </svg>
  );
}

export interface HeatItem {
  label: string;
  value: string;
  color: string;
  ariaLabel: string;
}

/** Compact grid of colour-coded cells (zone risk map). Each cell is a keyboard-accessible button. */
export function HeatGrid({
  items,
  cols = 5,
  selected = null,
  onSelect,
}: {
  items: HeatItem[];
  cols?: number;
  selected?: number | null;
  onSelect?: (index: number) => void;
}) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} role="group" aria-label="Zone risk grid">
      {items.map((item, i) => {
        const active = selected === i;
        return (
          <button
            key={`${item.label}-${i}`}
            type="button"
            aria-label={item.ariaLabel}
            aria-pressed={active}
            disabled={!onSelect}
            onClick={() => onSelect?.(i)}
            className="heat-cell focusable relative flex aspect-square flex-col justify-between rounded-lg border border-white/10 p-1.5 text-left disabled:cursor-default"
            style={{ background: item.color }}
          >
            <span className="text-[10px] font-semibold leading-none text-slate-950/85">{item.label}</span>
            <span className="mono text-[10px] font-semibold leading-none text-slate-950">{item.value}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface MapPoint {
  id: string;
  lat: number;
  lon: number;
  label: string;
  color: string;
  radius?: number;
}

export const INDIA_BBOX = { minLat: 6, maxLat: 37, minLon: 68, maxLon: 98 } as const;

/**
 * Schematic lat/lon plot with graticule. It is NOT a basemap or a geographic projection service;
 * it places points in their approximate coordinates for orientation only.
 */
export function SchematicMap({
  points,
  bbox = INDIA_BBOX,
  selectedId = null,
  onSelect,
  height = 260,
  ariaLabel,
}: {
  points: MapPoint[];
  bbox?: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  height?: number;
  ariaLabel: string;
}) {
  const W = 600;
  const H = height;
  const x = (lon: number) => ((lon - bbox.minLon) / (bbox.maxLon - bbox.minLon)) * W;
  const y = (lat: number) => ((bbox.maxLat - lat) / (bbox.maxLat - bbox.minLat)) * H;
  const lines: number[] = [];
  for (let lon = Math.ceil(bbox.minLon / 5) * 5; lon <= bbox.maxLon; lon += 5) lines.push(lon);
  const latLines: number[] = [];
  for (let lat = Math.ceil(bbox.minLat / 5) * 5; lat <= bbox.maxLat; lat += 5) latLines.push(lat);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="h-auto w-full rounded-xl bg-[#06111f]">
      {lines.map((lon) => (
        <g key={`lon-${lon}`}>
          <line x1={x(lon)} x2={x(lon)} y1={0} y2={H} stroke="rgba(56,189,248,0.10)" />
          <text x={x(lon) + 3} y={H - 4} fontSize="9" fill="#5f7896">{lon}°E</text>
        </g>
      ))}
      {latLines.map((lat) => (
        <g key={`lat-${lat}`}>
          <line x1={0} x2={W} y1={y(lat)} y2={y(lat)} stroke="rgba(56,189,248,0.10)" />
          <text x={4} y={y(lat) - 3} fontSize="9" fill="#5f7896">{lat}°N</text>
        </g>
      ))}
      {points.map((p) => {
        const active = selectedId === p.id;
        const r = p.radius ?? 5;
        const cx = x(p.lon);
        const cy = y(p.lat);
        return (
          <g
            key={p.id}
            role={onSelect ? "button" : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={p.label}
            onClick={onSelect ? () => onSelect(p.id) : undefined}
            onKeyDown={
              onSelect
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(p.id);
                    }
                  }
                : undefined
            }
            className={onSelect ? "cursor-pointer focus:outline-none" : ""}
          >
            <circle cx={cx} cy={cy} r={r + (active ? 6 : 3)} fill={p.color} opacity={active ? 0.25 : 0.12} />
            <circle cx={cx} cy={cy} r={r} fill={p.color} stroke={active ? "#e0faff" : "#06111f"} strokeWidth={active ? 2 : 1} />
            <text x={cx + r + 4} y={cy + 3} fontSize="10" fill={active ? "#e0faff" : "#a9bdd6"}>
              {p.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function BarRows({ rows }: { rows: Array<{ label: string; value: number; max: number; color: string; display: string }> }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex justify-between gap-2 text-xs">
            <span className="truncate text-slate-300">{r.label}</span>
            <span className="mono shrink-0 text-slate-100">{r.display}</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${r.max > 0 ? Math.min(100, (r.value / r.max) * 100) : 0}%`, background: r.color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export const DEPTH_MARKERS = [DEPTH_THRESHOLDS_M.moderate, DEPTH_THRESHOLDS_M.high, DEPTH_THRESHOLDS_M.severe];
