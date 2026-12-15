"use client";

// CITYPULSE RoadGuard control surface.
//
// The panel answers four questions honestly: is monitoring on, how fresh is the
// position, what hazard records exist nearby, and what is their verification status.
// It never implies that a hazard was detected by GPS or that the road is safe.

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Primitives";
import { LocateFixed, MapPin, Radio, ShieldAlert } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import {
  DEFAULT_PROXIMITY_KM,
  createDemoHazards,
  filterNearbyHazards,
  hazardCategoryLabel,
  hazardNotificationKey,
  hazardSeverityLabel,
  hazardVerificationLabel,
  type HazardAlert,
} from "@/lib/roadguard";
import { geolocationPermissionStatus, watchCurrentLocation } from "@/lib/geolocation";
import { haversineKm } from "@/lib/location";
import { Toggle } from "@/components/ui/Primitives";

const RADIUS_OPTIONS = [0.5, 1.5, 3, 5];

function usePermissionLabel(): string {
  const [state, setState] = useState("Checking…");
  useEffect(() => {
    let alive = true;
    void geolocationPermissionStatus().then((status) => {
      if (!alive) return;
      setState(
        status === "granted"
          ? "Granted"
          : status === "denied"
            ? "Denied"
            : status === "unsupported"
              ? "Unsupported"
              : "Not requested yet",
      );
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

function PermissionStatus() {
  return <Status label="Location permission" value={usePermissionLabel()} />;
}

function PermissionInline() {
  return <span className="text-slate-200">{usePermissionLabel()}</span>;
}

export function RoadGuardPanel({ compact = false }: { compact?: boolean }) {
  const roadguard = useAppStore((s) => s.roadguard);
  const setRoadguard = useAppStore((s) => s.setRoadguard);
  const locateHere = useAppStore((s) => s.locateHere);
  const notify = useAppStore((s) => s.notify);

  const [radiusKm, setRadiusKm] = useState(DEFAULT_PROXIMITY_KM);
  const notifiedRef = useRef<Set<string>>(new Set());
  const watcherRef = useRef<(() => void) | null>(null);

  const stopWatching = () => {
    watcherRef.current?.();
    watcherRef.current = null;
  };

  // The watcher is stopped on unmount; starting and stopping it happen in event
  // handlers rather than in an effect, so enabling never cascades a render.
  useEffect(() => stopWatching, []);

  const location = useAppStore((s) => s.activeLocation);


  // Notify once per hazard record as it enters the configured radius.
  useEffect(() => {
    if (!roadguard.enabled || !roadguard.fix) return;
    const alerts = filterNearbyHazards(roadguard.hazards, roadguard.fix, { radiusKm });
    for (const alert of alerts) {
      const key = hazardNotificationKey(alert.hazard);
      if (notifiedRef.current.has(key)) continue;
      notifiedRef.current.add(key);
      notify({
        category: "system",
        title: `RoadGuard · ${hazardCategoryLabel(alert.hazard.category)} nearby`,
        message: `${alert.distanceKm.toFixed(2)} km away · ${hazardVerificationLabel(alert.hazard.verification)}. ${alert.hazard.description}`,
        source: "CITYPULSE RoadGuard",
      });
    }
  }, [roadguard.enabled, roadguard.fix, roadguard.hazards, radiusKm, notify]);

  // Demonstration mode needs a position to place the fixtures; when GPS has not
  // produced a fix yet, the active location is used and labelled as simulated.
  const simulatedFix = roadguard.demo && !roadguard.fix
    ? { lat: location.lat, lon: location.lon, accuracyM: 12, at: new Date().toISOString() }
    : null;
  const fixForAlerts = roadguard.fix ?? simulatedFix;
  const alerts: HazardAlert[] = roadguard.enabled && fixForAlerts
    ? filterNearbyHazards(roadguard.hazards, fixForAlerts, { radiusKm })
    : [];

  const handleEnable = (enabled: boolean) => {
    if (!enabled) {
      stopWatching();
      setRoadguard({ enabled: false, monitoring: false });
      return;
    }
    setRoadguard({ enabled: true });
    if (!roadguard.fix) void locateHere();
  };

  const handleMonitor = (monitoring: boolean) => {
    if (!monitoring) {
      stopWatching();
      setRoadguard({ monitoring: false });
      return;
    }
    setRoadguard({ monitoring: true });
    if (!roadguard.fix) void locateHere();
    const watch = watchCurrentLocation((reading) => {
      setRoadguard({ fix: { lat: reading.lat, lon: reading.lon, accuracyM: reading.accuracyM, at: reading.timestamp } });
    });
    watcherRef.current = () => watch.stop();
  };

  const handleDemo = (demo: boolean) => {
    setRoadguard(demo ? { demo: true, hazards: location ? createDemoHazards(location) : [] } : { demo: false, hazards: [] });
  };

  const distanceToActive = roadguard.fix
    ? haversineKm(roadguard.fix, { lat: location.lat, lon: location.lon })
    : null;

  return (
    <div
      className={`rounded-2xl border border-cyan-300/15 bg-[#061426]/70 p-4 ${compact ? "" : "space-y-3"}`}
      data-tour={compact ? undefined : "roadguard"}
      aria-label="CITYPULSE RoadGuard"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-cyan-300/20 bg-cyan-400/10 text-cyan-300">
            <Radio className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-white">CITYPULSE RoadGuard</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              Awareness of reported road hazards near you — not a hazard detector and not a safety guarantee.
            </p>
          </div>
        </div>
        <Toggle
          label="Enable RoadGuard"
          checked={roadguard.enabled}
          onChange={handleEnable}
        />
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
        <Status label="Monitoring" value={roadguard.monitoring ? "Continuous" : roadguard.enabled ? "One-shot" : "Off"} />
        <PermissionStatus />
        <Status
          label="Position"
          value={roadguard.fix ? `${Math.round(roadguard.fix.accuracyM)} m accuracy` : simulatedFix ? "Simulated (demo)" : "Not yet available"}
        />
        <Status label="Last fix" value={roadguard.fix ? new Date(roadguard.fix.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"} />
        <Status
          label="Nearby"
          value={roadguard.enabled ? `${alerts.length} within ${radiusKm.toFixed(1)} km` : "—"}
        />
      </div>

      {roadguard.enabled ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <span>Alert radius</span>
            <div className="flex gap-1" role="group" aria-label="Proximity alert radius">
              {RADIUS_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={radiusKm === option}
                  onClick={() => setRadiusKm(option)}
                  className={`rounded-lg border px-2 py-0.5 font-medium ${radiusKm === option ? "border-cyan-300/50 bg-cyan-400/15 text-cyan-100" : "border-cyan-300/15 text-slate-400 hover:text-white"}`}
                >
                  {option < 1 ? `${option * 1000} m` : `${option} km`}
                </button>
              ))}
            </div>
            <Toggle label="Continuous monitoring" checked={roadguard.monitoring} onChange={handleMonitor} />
            <Toggle label="Demonstration records" checked={roadguard.demo} onChange={handleDemo} />
          </div>

          {roadguard.demo ? (
            <p className="rounded-lg border border-amber-300/20 bg-amber-400/8 px-3 py-2 text-[11px] text-amber-100">
              Demonstration mode is on: the records below are synthetic fixtures placed around the active location so the alert workflow can be inspected safely. Without a GPS fix a simulated 12 m position is used. They are not real reports.
            </p>
          ) : null}

          {alerts.length === 0 ? (
            <p className="rounded-lg border border-cyan-300/10 bg-white/[0.02] px-3 py-2 text-[11px] text-slate-400">
              {roadguard.hazards.length === 0
                ? "No hazard records are loaded for this area. This does not confirm that the road is safe."
                : "No loaded hazard records fall inside the selected radius."}
            </p>
          ) : (
            <ul className="space-y-2">
              {alerts.map((alert) => (
                <li key={alert.hazard.id} className="rounded-xl border border-cyan-300/12 bg-white/[0.03] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-200">
                      {hazardCategoryLabel(alert.hazard.category)}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${alert.hazard.severity === "high" ? "bg-red-500/15 text-red-200" : alert.hazard.severity === "moderate" ? "bg-amber-400/15 text-amber-200" : "bg-slate-400/15 text-slate-300"}`}>
                      {hazardSeverityLabel(alert.hazard.severity)}
                    </span>
                    <span className="text-[10px] text-slate-500">{alert.distanceKm.toFixed(2)} km</span>
                    <span className="ml-auto text-[10px] text-slate-500">{hazardVerificationLabel(alert.hazard.verification)}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-snug text-slate-200">{alert.hazard.description}</p>
                  <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    {alert.hazard.locality} · reported {new Date(alert.hazard.reportedAt).toLocaleString()}
                  </p>
                  {alert.hazard.verification !== "verified" ? (
                    <p className="mt-1.5 text-[10px] text-amber-200/90">
                      Unverified location and conditions. Avoid entering floodwater; treat the reported position as approximate.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {distanceToActive !== null ? (
            <p className="text-[10px] text-slate-500">
              Your last fix is {distanceToActive.toFixed(1)} km from the active city centre; RoadGuard distances are measured from the position fix, not from the city marker.
            </p>
          ) : null}
        </div>
      ) : (
        <p className="flex items-center gap-2 text-[11px] text-slate-400">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          Enable RoadGuard to receive in-app warnings when a reported hazard is within a configurable radius of your last known position.
        </p>
      )}
    </div>
  );
}

function Status({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] px-2.5 py-1.5">
      <p className="text-[9px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mono truncate text-[11px] text-slate-200">{value}</p>
    </div>
  );
}

/**
 * Compact RoadGuard entry point in the global header: a shield button that opens a
 * small status/enable panel. RoadGuard stays a feature inside the existing dashboard —
 * it does not add a tenth sidebar module.
 */
export function RoadGuardHeaderButton() {
  const [open, setOpen] = useState(false);
  const roadguard = useAppStore((s) => s.roadguard);
  const setRoadguard = useAppStore((s) => s.setRoadguard);
  const locateHere = useAppStore((s) => s.locateHere);
  const setView = useAppStore((s) => s.setView);
  const alerts = roadguard.enabled && roadguard.fix
    ? filterNearbyHazards(roadguard.hazards, roadguard.fix, { radiusKm: DEFAULT_PROXIMITY_KM })
    : [];

  return (
    <div className="relative">
      <Button
        variant="secondary"
        size="icon"
        icon={ShieldAlert}
        aria-label="RoadGuard — hazard awareness"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      />
      {open ? (
        <div
          role="dialog"
          aria-label="RoadGuard"
          className="absolute right-0 top-11 z-50 w-[19rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-cyan-300/20 bg-[#061426]/98 p-3 shadow-2xl shadow-black/60 backdrop-blur-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] text-cyan-300/80">CITYPULSE RoadGuard</p>
              <h2 className="mt-0.5 font-display text-sm font-semibold text-white">Reported road hazards nearby</h2>
            </div>
            <Button variant="ghost" size="sm" aria-label="Close RoadGuard" onClick={() => setOpen(false)}>Close</Button>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
            Alerts come from hazard records, never from GPS detection: a drain under water cannot be seen from the road.
          </p>

          <dl className="mt-2 space-y-1 text-[11px]">
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Monitoring</dt><dd className="text-slate-200">{roadguard.monitoring ? "Continuous" : roadguard.enabled ? "One-shot" : "Off"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Permission</dt><dd className="text-slate-200"><PermissionInline /></dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Position</dt><dd className="text-slate-200">{roadguard.fix ? `${Math.round(roadguard.fix.accuracyM)} m accuracy` : "Not yet available"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Nearby</dt><dd className="text-slate-200">{roadguard.enabled ? `${alerts.length} within ${DEFAULT_PROXIMITY_KM.toFixed(1)} km` : "—"}</dd></div>
          </dl>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {roadguard.enabled ? (
              <Button size="sm" variant="secondary" onClick={() => { setRoadguard({ enabled: false, monitoring: false }); setOpen(false); }}>Disable RoadGuard</Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => { setRoadguard({ enabled: true }); void locateHere(); }}>Enable RoadGuard</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => { setView("cities"); setOpen(false); }}>View reported hazards on map</Button>
            <Button size="sm" variant="ghost" onClick={() => { setView("command"); setOpen(false); }}>Open in Command Center</Button>
          </div>
          <p className="mt-2 text-[10px] leading-snug text-slate-500">
            No records nearby does not confirm that the road is safe. Do not interact with this panel while driving.
          </p>
        </div>
      ) : null}
    </div>
  );
}
