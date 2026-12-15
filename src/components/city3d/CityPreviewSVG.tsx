"use client";

// Lightweight isometric preview of the procedural city. It is a static SVG (no WebGL context) so the
// dashboard can show the city instantly without paying for a second renderer.

import { useMemo } from "react";
import type { CityModel, SimulationResult } from "@/lib/types";
import { getCityGeometry, type CityGeometry } from "@/components/city3d/buildCity";
import { classifyDepth, DEPTH_CLASS_COLORS } from "@/lib/risk";

const COS = Math.cos(Math.PI / 6);
const SIN = Math.sin(Math.PI / 6);

const KIND_TINT: Record<string, string> = {
  house: "#e7d3bd",
  apartment: "#d8d1c4",
  office: "#9bb0c6",
  skyscraper: "#6fa0c9",
  mall: "#f1efe9",
  hospital: "#eef4f7",
  school: "#e8c36a",
  public: "#b8b3a7",
  parking: "#7d8796",
};

function shade(hex: string, factor: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

export function CityPreviewSVG({
  city,
  result,
  height = 210,
  showWater = true,
  night = false,
}: {
  city: CityModel;
  result: SimulationResult;
  height?: number;
  showWater?: boolean;
  night?: boolean;
}) {
  const geo: CityGeometry = useMemo(() => getCityGeometry(city), [city]);
  const step = result.steps[result.steps.length - 1];
  const depths = result.zones.map((z) => z.peakDepthM);

  const scene = useMemo(() => {
    const scale = 1.35;
    const proj = (x: number, y: number, z: number): [number, number] => [(x - z) * COS, (x + z) * SIN - y];

    // Fit the whole city into the viewBox instead of using a fixed guess.
    const cityHalf = 150 * scale;
    const corners: Array<[number, number]> = [
      proj(-cityHalf, 0, -cityHalf),
      proj(cityHalf, 0, -cityHalf),
      proj(cityHalf, 0, cityHalf),
      proj(-cityHalf, 0, cityHalf),
      proj(-cityHalf, 0, cityHalf),
    ];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    const pad = 26;
    const vx = Math.min(...xs) - pad;
    const vy = Math.min(...ys) - pad;
    const vw = Math.max(...xs) - Math.min(...xs) + pad * 2;
    const vh = Math.max(...ys) - Math.min(...ys) + pad * 2;
    const place = (x: number, y: number, z: number): [number, number] => {
      const [px, py] = proj(x, y, z);
      return [px, py];
    };

    const order = geo.buildings
      .slice()
      .sort((a, b) => a.x + a.z - (b.x + b.z))
      .filter((b) => Math.abs(b.x) < 148 && Math.abs(b.z) < 148);
    const buildings = order.map((b) => {
      const baseY = geo.heightAt(b.x, b.z) * scale;
      const h = b.h * scale * 1.15;
      const w = (b.w / 2) * scale;
      const d = (b.d / 2) * scale;
      const cornersB = [
        place(b.x * scale - w, baseY, b.z * scale - d),
        place(b.x * scale + w, baseY, b.z * scale - d),
        place(b.x * scale + w, baseY, b.z * scale + d),
        place(b.x * scale - w, baseY, b.z * scale + d),
      ];
      const top = cornersB.map(([x, y]) => [x, y - h] as [number, number]);
      const tint = night ? shade(KIND_TINT[b.kind] ?? "#d8d1c4", 0.55) : KIND_TINT[b.kind] ?? "#d8d1c4";
      return { b, corners: cornersB, top, tint, h };
    });

    const ponds = geo.ponds.map((p) => {
      const c = place(p.x * scale, p.y * scale, p.z * scale);
      return { ...p, cx: c[0], cy: c[1], r: p.r * scale };
    });

    const roads = geo.roads
      .filter((r) => r.arterial || r.cls === "secondary")
      .map((r) => {
        const half = r.arterial ? 1.05 : 0.55;
        const len = r.len / 2;
        const a = r.horizontal
          ? place((r.x - len) * scale, geo.heightAt(r.x - len, r.z) * scale, (r.z - half) * scale)
          : place((r.x - half) * scale, geo.heightAt(r.x - half, r.z - len) * scale, (r.z - len) * scale);
        const b2 = r.horizontal
          ? place((r.x + len) * scale, geo.heightAt(r.x + len, r.z) * scale, (r.z + half) * scale)
          : place((r.x + half) * scale, geo.heightAt(r.x + half, r.z + len) * scale, (r.z + len) * scale);
        return { a, b: b2, arterial: r.arterial };
      });

    return { buildings, ponds, roads, viewBox: `${vx.toFixed(0)} ${vy.toFixed(0)} ${vw.toFixed(0)} ${vh.toFixed(0)}`, scale, place };
  }, [geo, night]);

  const water = useMemo(() => {
    return city.zones
      .map((z, i) => {
        const d = depths[i];
        if (d < 0.02) return null;
        const half = 30 * scene.scale * 0.72;
        const baseY = geo.heightAt(z.x, z.z) * scene.scale;
        const points = [
          scene.place(z.x * scene.scale - half, baseY, z.z * scene.scale - half),
          scene.place(z.x * scene.scale + half, baseY, z.z * scene.scale - half),
          scene.place(z.x * scene.scale + half, baseY, z.z * scene.scale + half),
          scene.place(z.x * scene.scale - half, baseY, z.z * scene.scale + half),
        ]
          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
          .join(" ");
        return {
          i,
          d,
          color: DEPTH_CLASS_COLORS[classifyDepth(d)],
          opacity: 0.2 + Math.min(0.38, d * 1.2),
          points,
          label: z.locality,
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
  }, [city, depths, geo, scene]);

  return (
    <svg
      viewBox={scene.viewBox}
      style={{ height }}
      className="w-full"
      role="img"
      aria-label={`Isometric preview of the representative ${city.name} model with simulated peak water depth`}
    >
      <defs>
        <linearGradient id="cp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={night ? "#08182c" : "#0d2a44"} />
          <stop offset="100%" stopColor={night ? "#040d18" : "#07182a"} />
        </linearGradient>
      </defs>
      <rect x="-1000" y="-800" width="2000" height="1600" fill="url(#cp-sky)" />
      <g opacity="0.45">
        {Array.from({ length: 17 }).map((_, i) => (
          <line key={i} x1={-420 + i * 54} y1={-260} x2={-420 + i * 54} y2={260} stroke="rgba(34,211,238,0.07)" strokeWidth="1" />
        ))}
        {Array.from({ length: 11 }).map((_, i) => (
          <line key={`h${i}`} x1={-430} y1={-250 + i * 50} x2={430} y2={-250 + i * 50} stroke="rgba(34,211,238,0.07)" strokeWidth="1" />
        ))}
      </g>

      {/* terrain plate */}
      <polygon
        points={[
          scene.place(-150 * scene.scale, 0, -150 * scene.scale),
          scene.place(150 * scene.scale, 0, -150 * scene.scale),
          scene.place(150 * scene.scale, 0, 150 * scene.scale),
          scene.place(-150 * scene.scale, 0, 150 * scene.scale),
        ]
          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
          .join(" ")}
        fill={night ? "#0a1a23" : "#22343c"}
        stroke="rgba(34,211,238,0.25)"
        strokeWidth="1.5"
      />

      {scene.roads.map((r, i) => (
        <line key={`road-${i}`} x1={r.a[0]} y1={r.a[1]} x2={r.b[0]} y2={r.b[1]} stroke={r.arterial ? "#46586d" : "#33404f"} strokeWidth={r.arterial ? 4.2 : 2.2} strokeLinecap="round" />
      ))}

      {scene.ponds.map((p, i) => (
        <ellipse key={`pond-${i}`} cx={p.cx} cy={p.cy} rx={p.r} ry={p.r * 0.55} fill={night ? "#123a86" : "#2563eb"} opacity="0.8" />
      ))}

      {scene.buildings.map(({ b, corners, top, tint, h }, i) => {
        const left = `${corners[0][0]},${corners[0][1]} ${corners[3][0]},${corners[3][1]} ${top[3][0]},${top[3][1]} ${top[0][0]},${top[0][1]}`;
        const right = `${corners[3][0]},${corners[3][1]} ${corners[2][0]},${corners[2][1]} ${top[2][0]},${top[2][1]} ${top[3][0]},${top[3][1]}`;
        const roofPts = top.map(([x, y]) => `${x},${y}`).join(" ");
        if (h < 2) return null;
        return (
          <g key={`b-${i}`}>
            <polygon points={left} fill={shade(tint, night ? 0.5 : 0.72)} />
            <polygon points={right} fill={shade(tint, night ? 0.38 : 0.58)} />
            <polygon points={roofPts} fill={shade(tint, night ? 0.6 : 0.95)} />
            {night && h > 12 ? (
              <polygon points={roofPts} fill="#fcd34d" opacity="0.18" />
            ) : null}
          </g>
        );
      })}

      {showWater
        ? water.map((w) => (
            <polygon key={`w-${w.i}`} points={w.points} fill={w.color} opacity={w.opacity}>
              <title>{`${w.label}: peak simulated depth ${w.d.toFixed(2)} m`}</title>
            </polygon>
          ))
        : null}

    </svg>
  );
}
