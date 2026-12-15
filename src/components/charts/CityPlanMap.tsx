"use client";

// Interactive top-down plan of the representative city. Roads, buildings, parks, water bodies,
// channels and the 5×5 zone grid are drawn from the same procedural geometry as the 3D scene.
// Depths are the simulated per-zone values; this is a model map, not a geographic basemap.

import { useMemo } from "react";
import type { CityModel } from "@/lib/types";
import { getCityGeometry } from "@/components/city3d/buildCity";
import { classifyDepth, DEPTH_CLASS_COLORS, DEPTH_CLASS_DESCRIPTIONS, ROAD_ACCESS_COLORS } from "@/lib/risk";
import { classifyRoadAccess } from "@/lib/risk";
import { WORLD_HALF } from "@/components/city3d/buildCity";

const SIZE = 440;
const PAD = 12;

export function CityPlanMap({
  city,
  depthByZone,
  selectedZone = null,
  onSelectZone,
  mode = "depth",
  height = 340,
  showLabels = true,
}: {
  city: CityModel;
  depthByZone: number[];
  selectedZone?: number | null;
  onSelectZone?: (index: number) => void;
  mode?: "depth" | "elevation" | "plan";
  height?: number;
  showLabels?: boolean;
}) {
  const geo = useMemo(() => getCityGeometry(city), [city]);
  const scale = (SIZE - PAD * 2) / (WORLD_HALF * 2);
  const px = (x: number) => PAD + (x + WORLD_HALF) * scale;
  const py = (z: number) => PAD + (z + WORLD_HALF) * scale;

  const elevMin = Math.min(...city.zones.map((z) => z.elevationM));
  const elevMax = Math.max(...city.zones.map((z) => z.elevationM));

  const buildings = useMemo(
    () =>
      geo.buildings
        .filter((b) => Math.abs(b.x) < WORLD_HALF && Math.abs(b.z) < WORLD_HALF)
        .map((b) => ({ b, x: px(b.x - b.w / 2), y: py(b.z - b.d / 2), w: b.w * scale, h: b.d * scale })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo],
  );

  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ height }} className="w-full rounded-xl bg-[#06111f]" role="img" aria-label={`Representative plan of ${city.name} with simulated zone depths`}>
      <defs>
        <pattern id="plan-grid" width="22" height="22" patternUnits="userSpaceOnUse">
          <path d="M22 0H0V22" fill="none" stroke="rgba(34,211,238,0.06)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={SIZE} height={SIZE} fill="url(#plan-grid)" />
      {/* terrain plate */}
      <rect x={PAD} y={PAD} width={SIZE - PAD * 2} height={SIZE - PAD * 2} rx="6" fill="#172a31" stroke="rgba(34,211,238,0.25)" />

      {/* zone shading */}
      {city.zones.map((z, i) => {
        const depth = depthByZone[i] ?? 0;
        const cls = classifyDepth(depth);
        const fill =
          mode === "depth"
            ? DEPTH_CLASS_COLORS[cls]
            : mode === "elevation"
              ? `hsl(${200 - ((z.elevationM - elevMin) / Math.max(1, elevMax - elevMin)) * 70} 45% ${28 + ((z.elevationM - elevMin) / Math.max(1, elevMax - elevMin)) * 26}%)`
              : "#1b333d";
        const opacity = mode === "depth" ? (depth < 0.005 ? 0.14 : 0.24 + Math.min(0.4, depth)) : 0.42;
        const x = px(z.x - 30);
        const y = py(z.z - 30);
        const size = 60 * scale;
        return <rect key={z.id} x={x} y={y} width={size} height={size} fill={fill} opacity={opacity} rx="3" />;
      })}

      {/* parks */}
      {geo.parkTiles.map((p, i) => (
        <rect key={`park-${i}`} x={px(p.x - p.sx / 2)} y={py(p.z - p.sz / 2)} width={p.sx * scale} height={p.sz * scale} fill="#2f7d4a" opacity="0.55" rx="2" />
      ))}

      {/* roads */}
      {geo.roadItems.map((r, i) => (
        <rect
          key={`road-${i}`}
          x={px(r.x - r.sx / 2)}
          y={py(r.z - r.sz / 2)}
          width={Math.max(1, r.sx * scale)}
          height={Math.max(1, r.sz * scale)}
          fill={mode === "plan" ? "#3c4c5f" : "#2c3a4b"}
        />
      ))}

      {/* channels */}
      {geo.channels.map((c, i) => (
        <rect key={`ch-${i}`} x={px(c.x - c.sx / 2)} y={py(c.z - c.sz / 2)} width={Math.max(1, c.sx * scale)} height={Math.max(1, c.sz * scale)} fill="#1d4ed8" opacity="0.85" />
      ))}

      {/* water bodies */}
      {geo.ponds.map((p, i) => (
        <ellipse key={`pond-${i}`} cx={px(p.x)} cy={py(p.z)} rx={p.r * scale} ry={p.r * scale} fill="#2563eb" opacity="0.8" />
      ))}

      {/* buildings */}
      {buildings.map(({ b, x, y, w, h }) => (
        <rect
          key={`b-${b.index}`}
          x={x}
          y={y}
          width={Math.max(0.8, w)}
          height={Math.max(0.8, h)}
          fill={mode === "depth" ? "#cbd5e1" : "#9fb3c8"}
          opacity={0.55 + Math.min(0.4, b.h / 12)}
          rx="0.5"
        />
      ))}

      {/* zone grid + interactive hit areas */}
      {city.zones.map((z, i) => {
        const x = px(z.x - 30);
        const y = py(z.z - 30);
        const size = 60 * scale;
        const active = selectedZone === i;
        const cls = classifyDepth(depthByZone[i] ?? 0);
        return (
          <g key={`zone-${z.id}`}>
            <rect x={x} y={y} width={size} height={size} fill="none" stroke="rgba(148,197,230,0.22)" strokeWidth="1" />
            {onSelectZone ? (
              <rect
                x={x}
                y={y}
                width={size}
                height={size}
                fill="transparent"
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`${z.id} ${z.locality}: simulated depth ${(depthByZone[i] ?? 0).toFixed(2)} m, class ${cls}. Zone elevation ${z.elevationM.toFixed(1)} metres.`}
                onClick={() => onSelectZone(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectZone(i);
                  }
                }}
              >
                <title>{`${z.locality} — ${(depthByZone[i] ?? 0).toFixed(2)} m (${cls})`}</title>
              </rect>
            ) : null}
            {active ? <rect x={x} y={y} width={size} height={size} fill="none" stroke="#e0faff" strokeWidth="2" style={{ filter: "drop-shadow(0 0 6px rgba(34,211,238,0.9))" }} /> : null}
            {showLabels ? (
              <text x={x + size / 2} y={y + size / 2} textAnchor="middle" fontSize="8" fill="#e2f4ff" pointerEvents="none" opacity="0.9">
                {z.id.split("-")[1]}
              </text>
            ) : null}
          </g>
        );
      })}

      {/* compass + attribution */}
      <g transform={`translate(${SIZE - 58}, 30)`} opacity="0.8">
        <line x1="0" y1="12" x2="0" y2="-10" stroke="#93c5fd" strokeWidth="1.5" />
        <polygon points="0,-14 -4,-6 4,-6" fill="#93c5fd" />
        <text x="0" y="24" textAnchor="middle" fontSize="9" fill="#93c5fd">N</text>
      </g>
      <text x={PAD + 2} y={SIZE - 2} fontSize="8" fill="#5f7896">
        Procedural representative model · coordinates reference-only · depth colours are illustrative
      </text>
    </svg>
  );
}

export function PlanLegend({ mode = "depth" }: { mode?: "depth" | "elevation" | "plan" }) {
  if (mode === "depth") {
    return (
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-300">
        {(["Low", "Moderate", "High", "Severe"] as const).map((c) => (
          <li key={c} className="flex items-center gap-1.5">
            <span className="legend-swatch" style={{ background: DEPTH_CLASS_COLORS[c] }} aria-hidden="true" />
            <span className="font-medium">{c}</span>
            <span className="text-slate-500">{DEPTH_CLASS_DESCRIPTIONS[c]}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-300">
      <li className="flex items-center gap-1.5"><span className="legend-swatch bg-[#2c3a4b]" aria-hidden="true" /> Roads</li>
      <li className="flex items-center gap-1.5"><span className="legend-swatch bg-[#2f7d4a]" aria-hidden="true" /> Parks</li>
      <li className="flex items-center gap-1.5"><span className="legend-swatch bg-[#2563eb]" aria-hidden="true" /> Water bodies</li>
      <li className="flex items-center gap-1.5"><span className="legend-swatch bg-[#1d4ed8]" aria-hidden="true" /> Channels</li>
      <li className="flex items-center gap-1.5"><span className="legend-swatch" style={{ background: ROAD_ACCESS_COLORS.moderate }} aria-hidden="true" /> Road depth classes in 3D</li>
    </ul>
  );
}
