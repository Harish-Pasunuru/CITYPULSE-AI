"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Animated numeric counter. Starts at 0 and eases to the target; updates animate from the previous
 * value. Respects reduced-motion (jumps straight to the value) and keeps the accessible text exact.
 */
export function AnimatedNumber({
  value,
  format,
  durationMs = 900,
  reduce = false,
  className = "",
}: {
  value: number;
  format: (value: number) => string;
  durationMs?: number;
  reduce?: boolean;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (reduce) {
      fromRef.current = value;
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = from + (value - from) * eased;
      setDisplay(next);
      if (p < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
        setDisplay(value);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      fromRef.current = value;
    };
  }, [value, durationMs, reduce]);

  const shown = reduce ? value : display;
  return (
    <span className={className}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
