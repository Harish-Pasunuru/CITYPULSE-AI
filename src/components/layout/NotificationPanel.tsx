"use client";

import { useEffect, useState } from "react";
import { Activity, AlertCircle, Bell, Bookmark, CheckCheck, Database, Info, Trash2, X } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { Button } from "@/components/ui/Primitives";
import { fmtRelative } from "@/lib/format";
import type { NotificationCategory } from "@/lib/types";

const FILTERS: Array<{ id: NotificationCategory | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "simulation", label: "Simulation" },
  { id: "data", label: "Data" },
  { id: "earthquake", label: "Earthquake" },
  { id: "scenario", label: "Scenario" },
  { id: "system", label: "System" },
];

const SEVERITY: Record<NotificationCategory, { label: string; tone: string; border: string }> = {
  earthquake: { label: "High attention", tone: "text-red-200 ring-red-300/25 bg-red-500/10", border: "border-l-red-400" },
  data: { label: "Medium", tone: "text-amber-200 ring-amber-300/25 bg-amber-400/10", border: "border-l-amber-300" },
  simulation: { label: "Info", tone: "text-cyan-200 ring-cyan-300/25 bg-cyan-400/10", border: "border-l-cyan-300" },
  scenario: { label: "Info", tone: "text-emerald-200 ring-emerald-300/25 bg-emerald-400/10", border: "border-l-emerald-300" },
  system: { label: "System", tone: "text-slate-200 ring-slate-300/20 bg-slate-400/10", border: "border-l-slate-400" },
};

const ICONS: Record<NotificationCategory, typeof Bell> = {
  simulation: Activity,
  data: Database,
  earthquake: AlertCircle,
  scenario: Bookmark,
  system: Info,
};

export function NotificationPanel() {
  const open = useAppStore((s) => s.notificationsOpen);
  const setOpen = useAppStore((s) => s.setNotificationsOpen);
  const notifications = useAppStore((s) => s.notifications);
  const markRead = useAppStore((s) => s.markNotificationRead);
  const markAll = useAppStore((s) => s.markAllNotificationsRead);
  const clear = useAppStore((s) => s.clearNotifications);
  const [filter, setFilter] = useState<NotificationCategory | "all">("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  if (!open) return null;
  const visible = notifications.filter((n) => (filter === "all" || n.category === filter) && (!unreadOnly || !n.read));
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="fixed inset-0 z-[65]">
      <button type="button" aria-label="Close notifications" className="absolute inset-0 bg-black/40 fade-in" onClick={() => setOpen(false)} />
      <aside role="dialog" aria-modal="true" aria-label="Notifications" className="drawer-enter glass-strong absolute inset-y-0 right-0 flex w-full max-w-md flex-col rounded-none border-l border-cyan-300/15">
        <header className="flex items-center justify-between gap-3 border-b border-cyan-300/10 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Notifications</h2>
            <p className="text-xs text-slate-400">{unread} unread · source labelled on every item</p>
          </div>
          <Button variant="ghost" size="icon" icon={X} aria-label="Close notifications" onClick={() => setOpen(false)} />
        </header>
        <div className="flex flex-wrap gap-1.5 border-b border-cyan-300/10 px-5 py-3" role="group" aria-label="Filter by category">
          <button
            type="button"
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly((v) => !v)}
            className={`focusable rounded-full px-3 py-1 text-xs transition ${unreadOnly ? "bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/40" : "text-slate-400 hover:bg-white/5 hover:text-slate-100"}`}
          >
            Unread only
          </button>
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`focusable rounded-full px-3 py-1 text-xs transition ${filter === f.id ? "bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/40" : "text-slate-400 hover:bg-white/5 hover:text-slate-100"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <ul className="flex-1 space-y-2 overflow-auto p-4">
          {visible.length === 0 ? (
            <li className="grid place-items-center gap-2 py-16 text-center text-sm text-slate-400">
              <Bell className="h-7 w-7 text-cyan-300/60" aria-hidden="true" />
              No notifications in this category.
            </li>
          ) : null}
          {visible.map((n) => {
            const Icon = ICONS[n.category];
            return (
              <li key={n.id} className={`rounded-xl border border-l-4 p-3.5 transition ${SEVERITY[n.category].border} ${n.read ? "border-white/5 bg-white/[0.02]" : "border-cyan-300/25 bg-cyan-400/[0.05]"}`}>
                <div className="flex items-start gap-3">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${n.read ? "text-slate-500" : "text-cyan-300"}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-100">
                      {n.title}
                      {!n.read ? <span className="sr-only"> (unread)</span> : null}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{n.message}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-medium ring-1 ${SEVERITY[n.category].tone}`}>{SEVERITY[n.category].label}</span>
                      <span className="text-slate-400">{n.source}</span> · {fmtRelative(n.createdAt, now)} · {n.category}
                    </p>
                  </div>
                  {!n.read ? (
                    <Button size="sm" variant="ghost" icon={CheckCheck} onClick={() => markRead(n.id)} aria-label={`Mark "${n.title}" as read`}>
                      Read
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        <footer className="flex flex-wrap justify-between gap-2 border-t border-cyan-300/10 px-5 py-3">
          <Button variant="secondary" size="sm" icon={CheckCheck} onClick={markAll} disabled={unread === 0}>
            Mark all as read
          </Button>
          <Button variant="ghost" size="sm" icon={Trash2} onClick={clear} disabled={notifications.length === 0}>
            Clear all
          </Button>
        </footer>
      </aside>
    </div>
  );
}
