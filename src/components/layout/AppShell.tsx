"use client";

import { Suspense, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import dynamic from "next/dynamic";
import {
  Activity,
  Bell,
  Bookmark,
  Box,
  BookOpen,
  FileText,
  Lightbulb,
  LayoutDashboard,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Search,
  Settings,
  SplitSquareHorizontal,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { refreshEarthquakes, refreshWeather } from "@/lib/api";
import { CITY_LIST } from "@/lib/cities";
import type { ViewId } from "@/lib/types";
import { Button, Tooltip } from "@/components/ui/Primitives";
import { LocationSelector } from "@/components/location/LocationSelector";
import { RoadGuardHeaderButton } from "@/components/roadguard/RoadGuardPanel";
import { ToastViewport } from "@/components/ui/Overlays";
import { CityPulseLogo, CityPulseMark, Splash } from "@/components/brand/Logo";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { NotificationPanel } from "@/components/layout/NotificationPanel";
import { SettingsDialog } from "@/components/layout/SettingsDialog";
import { PresentationMode } from "@/components/presentation/PresentationMode";
import { TourProvider, useTour } from "@/components/tour/TourProvider";
import { CommandCenterView } from "@/views/CommandCenter";
import { AdvisorView } from "@/views/AdvisorView";
import { EarthquakeView } from "@/views/EarthquakeView";
import { CitiesView } from "@/views/CitiesView";
import { ScenariosView } from "@/views/ScenariosView";
import { ReportsView } from "@/views/ReportsView";
import { ModelView } from "@/views/ModelView";

// Heavy 3D and comparison modules are loaded on demand, never on the initial command-centre bundle.
const SimulatorView = dynamic(() => import("@/views/SimulatorView").then((m) => m.SimulatorView), {
  ssr: false,
  loading: () => <ViewSkeleton label="Loading 3D simulator workspace…" />,
});
const ComparisonView = dynamic(() => import("@/views/ComparisonView").then((m) => m.ComparisonView), {
  ssr: false,
  loading: () => <ViewSkeleton label="Loading before / after comparison…" />,
});

interface NavItem {
  id: ViewId;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { id: "command", label: "Command Center", icon: LayoutDashboard },
  { id: "simulator", label: "3D Simulator", icon: Box },
  { id: "comparison", label: "Before / After", icon: SplitSquareHorizontal },
  { id: "advisor", label: "AI Solution Advisor", icon: Lightbulb },
  { id: "earthquakes", label: "Earthquake Monitor", icon: Activity },
  { id: "cities", label: "Cities & Map", icon: MapPin },
  { id: "scenarios", label: "Scenarios", icon: Bookmark },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "model", label: "Model & Data", icon: BookOpen },
];


/** Short, module-specific descriptions shown on hover/focus (Feature One). */
const NAV_DESCRIPTIONS: Record<ViewId, string> = {
  command: "View live city conditions and risk overview.",
  simulator: "Simulate rainfall and urban waterlogging.",
  comparison: "Compare conditions before and after interventions.",
  advisor: "Explore recommended flood mitigation measures.",
  earthquakes: "Track recent earthquakes and seismic activity.",
  cities: "Search cities and explore geographic locations.",
  scenarios: "Create, save and manage simulations.",
  reports: "Review and export simulation reports.",
  model: "Understand data sources and model assumptions.",
};

function ViewSkeleton({ label }: { label: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center" role="status">
      <div className="flex flex-col items-center gap-3 text-sm text-slate-400">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-300/30 border-t-cyan-300" aria-hidden="true" />
        {label}
      </div>
    </div>
  );
}

function renderView(view: ViewId): ReactNode {
  switch (view) {
    case "command":
      return <CommandCenterView />;
    case "simulator":
      return <SimulatorView />;
    case "comparison":
      return <ComparisonView />;
    case "advisor":
      return <AdvisorView />;
    case "earthquakes":
      return <EarthquakeView />;
    case "cities":
      return <CitiesView />;
    case "scenarios":
      return <ScenariosView />;
    case "reports":
      return <ReportsView />;
    case "model":
      return <ModelView />;
  }
}

function NavButton({ item, collapsed, active, onClick }: { item: NavItem; collapsed: boolean; active: boolean; onClick: () => void }) {
  const Icon = item.icon;
  const descriptionId = useId();
  const button = (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-describedby={descriptionId}
      className={`nav-item w-full ${collapsed ? "justify-center px-0" : ""}`}
    >
      <Icon className="nav-icon h-[18px] w-[18px]" aria-hidden="true" />
      {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
    </button>
  );
  return (
    <span className={`group/nav relative inline-flex w-full ${collapsed ? "justify-center" : ""}`}>
      {button}
      <span
        id={descriptionId}
        role="tooltip"
        className={`nav-description pointer-events-none absolute z-[70] rounded-lg border border-cyan-300/25 bg-[#0b1d33] px-2.5 py-1.5 text-[11px] font-normal leading-snug text-slate-100 shadow-xl opacity-0 transition-opacity duration-150 group-hover/nav:opacity-100 group-focus-within/nav:opacity-100 ${
          collapsed
            ? "left-full top-1/2 ml-2 w-max max-w-[15rem] -translate-y-1/2"
            : "left-1/2 top-full mt-1.5 w-max max-w-[15rem] -translate-x-1/2"
        }`}
      >
        {NAV_DESCRIPTIONS[item.id]}
      </span>
    </span>
  );
}

function DesktopSidebar() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const setCollapsed = useAppStore((s) => s.setSidebarCollapsed);
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const startPresentation = useAppStore((s) => s.startPresentation);
  return (
    <aside
      aria-label="Primary navigation"
      className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-cyan-300/10 bg-[#050f1f]/85 backdrop-blur-xl transition-[width] duration-300 ease-out lg:flex ${collapsed ? "w-[4.5rem]" : "w-64"}`}
    >
      <div className={`flex h-16 items-center border-b border-cyan-300/10 ${collapsed ? "justify-center" : "px-4"}`}>
        {collapsed ? <CityPulseMark size={30} /> : <CityPulseLogo compact />}
      </div>
      <nav aria-label="Modules" className="flex-1 space-y-1 overflow-y-auto p-3">
        {NAV.map((item) => (
          <NavButton key={item.id} item={item} collapsed={collapsed} active={view === item.id} onClick={() => setView(item.id)} />
        ))}
      </nav>
      <div className={`space-y-2 border-t border-cyan-300/10 p-3 ${collapsed ? "flex flex-col items-center" : ""}`}>
        <Tooltip label="Start guided presentation" side="bottom" className={collapsed ? "" : "w-full"}>
          <Button
            variant="primary"
            size={collapsed ? "icon" : "md"}
            icon={Presentation}
            onClick={startPresentation}
            className={collapsed ? "" : "w-full"}
            aria-label="Start guided presentation"
          >
            {collapsed ? null : "Presentation mode"}
          </Button>
        </Tooltip>
        <Tooltip label={collapsed ? "Expand sidebar" : "Collapse sidebar"} side="bottom">
          <Button
            variant="ghost"
            size="icon"
            icon={collapsed ? PanelLeftOpen : PanelLeftClose}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          />
        </Tooltip>
      </div>
    </aside>
  );
}

function MobileDrawer() {
  const open = useAppStore((s) => s.mobileNavOpen);
  const setOpen = useAppStore((s) => s.setMobileNavOpen);
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] lg:hidden">
      <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-black/60 backdrop-blur-sm fade-in" onClick={() => setOpen(false)} />
      <aside aria-label="Mobile navigation" className="drawer-enter absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-cyan-300/10 bg-[#050f1f]">
        <div className="flex h-16 items-center justify-between border-b border-cyan-300/10 px-4">
          <CityPulseLogo compact />
          <Button variant="ghost" size="icon" icon={X} aria-label="Close navigation" onClick={() => setOpen(false)} />
        </div>
        <nav aria-label="Modules" className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV.map((item) => (
            <NavButton key={item.id} item={item} collapsed={false} active={view === item.id} onClick={() => setView(item.id)} />
          ))}
        </nav>
      </aside>
    </div>
  );
}

function TopBar() {
  const view = useAppStore((s) => s.view);
  const startTour = useTour().startTour;
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const setNotificationsOpen = useAppStore((s) => s.setNotificationsOpen);
  const startPresentation = useAppStore((s) => s.startPresentation);
  const unread = useAppStore((s) => s.notifications.filter((n) => !n.read).length);
  const title = NAV.find((n) => n.id === view)?.label ?? "Command Center";
  return (
    <header className="sticky top-0 z-40 border-b border-cyan-300/10 bg-[#040b16]/75 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon" icon={Menu} aria-label="Open navigation" className="lg:hidden" onClick={() => setMobileNavOpen(true)} />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">CITYPULSE AI · Command centre</p>
          <p className="font-display truncate text-sm font-semibold text-white">{title}</p>
        </div>
        <div className="hidden w-[13rem] max-w-[34vw] sm:block lg:w-[22rem] lg:max-w-[42vw]">
          <LocationSelector variant="compact" />
        </div>
        <Tooltip label="Command palette (Ctrl+K)" side="bottom">
          <Button variant="secondary" size="icon" icon={Search} aria-label="Open command palette (Ctrl+K)" onClick={() => setPaletteOpen(true)} />
        </Tooltip>
        <Tooltip label="RoadGuard — reported hazard awareness" side="bottom">
          <RoadGuardHeaderButton />
        </Tooltip>
        <Tooltip label="Presentation mode" side="bottom" className="hidden sm:inline-flex">
          <Button variant="secondary" size="icon" icon={Presentation} aria-label="Start presentation mode" onClick={startPresentation} />
        </Tooltip>
        <Tooltip label="Take a guided tour of this module" side="bottom">
          <Button variant="ghost" size="icon" icon={BookOpen} aria-label="Take a guided tour of this module" onClick={() => startTour(view)} />
        </Tooltip>
        <Tooltip label="Notifications" side="bottom">
          <button
            type="button"
            aria-label={`Notifications, ${unread} unread`}
            onClick={() => setNotificationsOpen(true)}
            className="btn btn-secondary btn-icon relative"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {unread > 0 ? (
              <span className="mono absolute -right-1 -top-1 grid h-4.5 min-w-[1.1rem] place-items-center rounded-full bg-cyan-400 px-1 text-[10px] font-bold text-slate-950 shadow-[0_0_10px_rgba(34,211,238,0.8)]">
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null}
          </button>
        </Tooltip>
        <Button variant="ghost" size="icon" icon={Settings} aria-label="Open settings" onClick={() => setSettingsOpen(true)} />
      </div>
    </header>
  );
}

export function CityPulseApp() {
  return (
    <TourProvider>
      <CityPulseAppInner />
    </TourProvider>
  );
}

function CityPulseAppInner() {
  const view = useAppStore((s) => s.view);
  const hydrate = useAppStore((s) => s.hydrate);
  const prefs = useAppStore((s) => s.prefs);
  const activeLocation = useAppStore((s) => s.activeLocation);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const presentationActive = useAppStore((s) => s.presentation.active);
  const reduced = useReducedMotion(prefs.reducedMotion);
  const [splash, setSplash] = useState(true);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = prefs.reducedMotion;
  }, [prefs.reducedMotion]);

  useEffect(() => {
    const t = window.setTimeout(() => setSplash(false), reduced ? 250 : 1900);
    return () => window.clearTimeout(t);
  }, [reduced]);

  useEffect(() => {
    void refreshWeather();
  }, [activeLocation]);

  useEffect(() => {
    void refreshEarthquakes();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const s = useAppStore.getState();
        s.setPaletteOpen(!s.paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <MotionConfig reducedMotion={prefs.reducedMotion === "on" ? "always" : prefs.reducedMotion === "off" ? "never" : "user"}>
    <div className="relative min-h-screen overflow-x-hidden">
      <div className="ambient-bg" aria-hidden="true" />
      <a href="#main" className="focusable sr-only z-[100] rounded-lg bg-cyan-300 px-3 py-2 text-slate-950 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      {splash ? <Splash reduced={reduced} /> : null}
      <DesktopSidebar />
      <MobileDrawer />
      <div className={`relative z-10 flex min-h-screen flex-col transition-[padding] duration-300 ease-out ${collapsed ? "lg:pl-[4.5rem]" : "lg:pl-64"}`}>
        <TopBar />
        <main id="main" tabIndex={-1} className={`flex-1 px-3 pt-4 outline-none sm:px-6 sm:pt-5 lg:px-8 ${presentationActive ? "pb-64" : "pb-10"}`}>
          <ErrorBoundary key={view} label={view}>
            <Suspense fallback={<ViewSkeleton label="Loading module…" />}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={view}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
                  transition={{ duration: reduced ? 0 : 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  {renderView(view)}
                </motion.div>
              </AnimatePresence>
            </Suspense>
          </ErrorBoundary>
          <footer className="mt-10 border-t border-cyan-300/10 pt-4 text-[11px] leading-relaxed text-slate-500">
            CITYPULSE AI outputs are simulated, illustrative and for demonstration. They are not official flood, earthquake or evacuation warnings.
            Live weather is from Open-Meteo; earthquakes are recorded USGS catalogue events. Keyboard shortcut: Ctrl+K opens the command palette.
          </footer>
        </main>
      </div>
      <PresentationMode />
      <ToastViewport />
      <CommandPalette />
      <NotificationPanel />
      <SettingsDialog />
    </div>
    </MotionConfig>
  );
}
