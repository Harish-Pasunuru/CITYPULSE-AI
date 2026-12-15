"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { Activity, Bookmark, Box, BookOpen, FileText, Lightbulb, LayoutDashboard, MapPin, Presentation, RefreshCw, Settings, SplitSquareHorizontal, Search } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { Modal } from "@/components/ui/Overlays";
import { CITY_LIST } from "@/lib/cities";
import { refreshEarthquakes, refreshWeather } from "@/lib/api";
import type { CityId, ViewId } from "@/lib/types";

interface Command {
  id: string;
  label: string;
  group: string;
  keywords: string;
  icon: typeof Search;
  run: () => void;
}

export function CommandPalette() {
  const open = useAppStore((s) => s.paletteOpen);
  const setOpen = useAppStore((s) => s.setPaletteOpen);
  if (!open) return null;
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Command palette" width="max-w-xl">
      <PaletteBody />
    </Modal>
  );
}

/** Mounted only while open, so query and selection reset naturally on each opening. */
function PaletteBody() {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const store = useAppStore;

  const commands = useMemo<Command[]>(() => {
    const go = (view: ViewId) => () => {
      store.getState().setView(view);
      store.getState().setPaletteOpen(false);
    };
    const views: Array<{ id: ViewId; label: string; icon: typeof Search; keywords: string }> = [
      { id: "command", label: "Go to Command Center", icon: LayoutDashboard, keywords: "dashboard overview home" },
      { id: "simulator", label: "Open 3D Simulator", icon: Box, keywords: "3d city simulation rainfall waterlogging" },
      { id: "comparison", label: "Open Before / After comparison", icon: SplitSquareHorizontal, keywords: "compare intervention improvement" },
      { id: "advisor", label: "Open AI Solution Advisor", icon: Lightbulb, keywords: "recommendations advice infrastructure" },
      { id: "earthquakes", label: "Open Earthquake Monitor", icon: Activity, keywords: "earthquake usgs seismic" },
      { id: "cities", label: "Open Cities & Map", icon: MapPin, keywords: "city search coordinates map" },
      { id: "scenarios", label: "Open saved scenarios", icon: Bookmark, keywords: "scenario save load compare export" },
      { id: "reports", label: "Open reports & export", icon: FileText, keywords: "report print csv json" },
      { id: "model", label: "Open model & data information", icon: BookOpen, keywords: "assumptions equations documentation" },
    ];
    const list: Command[] = views.map((v) => ({
      id: `view-${v.id}`,
      label: v.label,
      group: "Modules",
      keywords: v.keywords,
      icon: v.icon,
      run: go(v.id),
    }));
    list.push({
      id: "presentation",
      label: "Start guided presentation",
      group: "Demonstration",
      keywords: "demo demonstration hackathon presenter",
      icon: Presentation,
      run: () => {
        store.getState().startPresentation();
        store.getState().setPaletteOpen(false);
      },
    });
    list.push({
      id: "settings",
      label: "Open settings",
      group: "Settings",
      keywords: "preferences units reduced motion quality demo",
      icon: Settings,
      run: () => {
        store.getState().setPaletteOpen(false);
        store.getState().setSettingsOpen(true);
      },
    });
    list.push({
      id: "refresh-data",
      label: "Refresh weather and earthquake data",
      group: "Data",
      keywords: "refresh reload live weather quake",
      icon: RefreshCw,
      run: () => {
        const cityId = store.getState().cityId;
        void refreshWeather(cityId);
        void refreshEarthquakes();
        store.getState().setPaletteOpen(false);
      },
    });
    CITY_LIST.forEach((c) => {
      list.push({
        id: `city-${c.id}`,
        label: `Switch city: ${c.name}`,
        group: "Cities",
        keywords: `${c.name} ${c.state} ${c.code} city`,
        icon: MapPin,
        run: () => {
          store.getState().setCity(c.id as CityId);
          store.getState().setPaletteOpen(false);
        },
      });
    });
    store.getState().scenarios.forEach((s) => {
      list.push({
        id: `scenario-${s.id}`,
        label: `Load scenario: ${s.name}`,
        group: "Saved scenarios",
        keywords: `${s.name} scenario load`,
        icon: Bookmark,
        run: () => {
          store.getState().loadScenario(s.id);
          store.getState().setPaletteOpen(false);
        },
      });
    });
    list.push({
      id: "report-now",
      label: "Generate report for current scenario",
      group: "Reports",
      keywords: "generate report export current",
      icon: FileText,
      run: go("reports"),
    });
    return list;
  }, [store]);

  const q = query.trim().toLowerCase();
  const results = useMemo(
    () =>
      commands.filter((c) => {
        if (!q) return true;
        return `${c.label} ${c.group} ${c.keywords}`.toLowerCase().includes(q);
      }),
    [commands, q],
  );

  const safeActive = results.length === 0 ? -1 : Math.min(active, results.length - 1);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter" && safeActive >= 0) {
      e.preventDefault();
      results[safeActive].run();
    }
  };

  return (
    <div className="space-y-3">
      <label className="relative block">
        <span className="sr-only">Search commands, cities and scenarios</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-300/80" aria-hidden="true" />
        <input
          autoFocus
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKey}
          placeholder="Search modules, cities, scenarios…"
          aria-controls="palette-results"
          aria-activedescendant={safeActive >= 0 ? `palette-${results[safeActive].id}` : undefined}
          className="focusable w-full rounded-xl border border-cyan-300/20 bg-[#06111f] py-2.5 pl-10 pr-3 text-sm text-slate-100 placeholder:text-slate-500"
        />
      </label>
      <ul id="palette-results" role="listbox" aria-label="Commands" className="max-h-[50vh] space-y-0.5 overflow-auto">
        {results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-slate-400">No matches. Try a city name or a module.</li> : null}
        {results.map((c, i) => {
          const Icon = c.icon;
          const isActive = i === safeActive;
          return (
            <li key={c.id} id={`palette-${c.id}`} role="option" aria-selected={isActive}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => c.run()}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${isActive ? "bg-cyan-400/15 text-cyan-50" : "text-slate-200 hover:bg-cyan-400/10"}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-cyan-300" : "text-slate-400"}`} aria-hidden="true" />
                <span className="flex-1 truncate">{c.label}</span>
                <span className="text-[10px] uppercase tracking-wide text-slate-500">{c.group}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-slate-500">Use ↑ ↓ to move, Enter to run, Esc to close.</p>
    </div>
  );
}
