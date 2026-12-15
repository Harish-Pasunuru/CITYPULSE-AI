"use client";

import { useEffect, useState } from "react";

export const TAGLINE = "Predict Risks. Simulate Impacts. Protect Cities.";

/** Geometric hexagon with a cyan lightning bolt: the CITYPULSE AI mark. */
export function CityPulseMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  const id = "cp-grad";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#67e8f9" />
          <stop offset="0.55" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <path d="M32 5 L55 18.5 V45.5 L32 59 L9 45.5 V18.5 Z" stroke={`url(#${id})`} strokeWidth="2.5" strokeLinejoin="round" fill="rgba(34,211,238,0.06)" />
      <path d="M36.5 14 L22 34.5 H31.5 L27 50 L43 28.5 H33.5 Z" fill={`url(#${id})`} />
    </svg>
  );
}

export function CityPulseLogo({ showTagline = false, compact = false }: { showTagline?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <CityPulseMark size={compact ? 30 : 38} />
      <div className="min-w-0 leading-tight">
        <p className="font-display text-[15px] font-bold tracking-[0.08em] text-white">
          CITY<span className="text-cyan-300">PULSE</span>
          <span className="ml-1 text-cyan-300">AI</span>
        </p>
        {showTagline ? <p className="truncate text-[11px] text-slate-400">{TAGLINE}</p> : null}
      </div>
    </div>
  );
}

/** Short, polished loading screen shown while the command centre initialises. */
export function Splash({ reduced }: { reduced: boolean }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setLeaving(true), reduced ? 150 : 1250);
    return () => window.clearTimeout(t);
  }, [reduced]);
  return (
    <div
      role="status"
      aria-label="Loading CITYPULSE AI"
      className={`fixed inset-0 z-[90] grid place-items-center bg-[#040b16] transition-opacity duration-500 ${leaving ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="splash-logo">
          <CityPulseMark size={72} />
        </div>
        <div>
          <p className="font-display text-xl font-bold tracking-[0.12em] text-white">
            CITY<span className="text-cyan-300">PULSE</span> AI
          </p>
          <p className="mt-1 text-xs text-slate-400">{TAGLINE}</p>
        </div>
        <div className="h-1 w-48 overflow-hidden rounded-full bg-cyan-300/10">
          <div className={reduced ? "h-full w-full bg-cyan-400" : "splash-bar h-full bg-gradient-to-r from-cyan-300 to-blue-500"} />
        </div>
        <p className="text-[11px] text-slate-500">Loading representative city model and offline demonstration data…</p>
      </div>
    </div>
  );
}
