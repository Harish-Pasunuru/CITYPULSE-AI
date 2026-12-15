"use client";

import { useSyncExternalStore } from "react";
import type { ReducedMotionPref } from "@/lib/types";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(QUERY).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

/** Resolves the user's reduced-motion preference: an explicit on/off setting overrides the OS setting. */
export function useReducedMotion(pref: ReducedMotionPref): boolean {
  const system = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (pref === "on") return true;
  if (pref === "off") return false;
  return system;
}
