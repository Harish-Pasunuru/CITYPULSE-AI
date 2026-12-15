"use client";

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { Check, ChevronDown, Loader2, type LucideIcon } from "lucide-react";
import type { ConnectionStatus } from "@/lib/types";

// ---------- Button ----------
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "md" | "sm" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon: Icon,
  iconRight: IconRight,
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  const variantCls =
    variant === "primary" ? "btn-primary" : variant === "ghost" ? "btn-ghost" : variant === "danger" ? "btn-danger" : "btn-secondary";
  const sizeCls = size === "sm" ? "btn-sm" : size === "icon" ? "btn-icon" : "";
  return (
    <button
      type={type}
      className={`btn ${variantCls} ${sizeCls} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 btn-loading-spinner" aria-hidden="true" />
      ) : Icon ? (
        <Icon className="h-4 w-4 btn-arrow" aria-hidden="true" />
      ) : null}
      {children}
      {IconRight && !loading ? <IconRight className="h-4 w-4 btn-arrow" aria-hidden="true" /> : null}
    </button>
  );
}

// ---------- Tooltip (CSS-driven, shown on hover and keyboard focus) ----------
export function Tooltip({ label, children, side = "top", className = "" }: { label: string; children: ReactNode; side?: "top" | "bottom"; className?: string }) {
  const pos = side === "bottom" ? "top-full mt-2" : "bottom-full mb-2";
  return (
    <span className={`has-tooltip relative inline-flex ${className}`}>
      {children}
      <span
        role="tooltip"
        className={`tooltip-bubble absolute left-1/2 z-[60] -translate-x-1/2 whitespace-nowrap rounded-lg border border-cyan-300/25 bg-[#0b1d33] px-2.5 py-1.5 text-xs text-slate-100 shadow-xl ${pos}`}
      >
        {label}
      </span>
    </span>
  );
}

// ---------- Glass panel ----------
export function GlassPanel({ children, className = "", strong = false, ...rest }: HTMLAttributes<HTMLDivElement> & { strong?: boolean }) {
  return (
    <div className={`glass ${strong ? "glass-strong" : ""} ${className}`} {...rest}>
      {children}
    </div>
  );
}

// ---------- Badge ----------
const BADGE_TONES = {
  cyan: "bg-cyan-400/10 text-cyan-200 ring-cyan-300/25",
  ok: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/25",
  warn: "bg-amber-400/10 text-amber-200 ring-amber-300/25",
  bad: "bg-red-500/10 text-red-200 ring-red-300/25",
  violet: "bg-violet-400/10 text-violet-200 ring-violet-300/25",
  muted: "bg-slate-400/10 text-slate-300 ring-slate-300/20",
} as const;

export function Badge({ tone = "cyan", children, className = "", title }: { tone?: keyof typeof BADGE_TONES; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${BADGE_TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

// ---------- Connection status ----------
const STATUS_META: Record<ConnectionStatus, { label: string; color: string; tone: keyof typeof BADGE_TONES; pulse: boolean }> = {
  idle: { label: "Not loaded", color: "#94a3b8", tone: "muted", pulse: false },
  loading: { label: "Loading", color: "#22d3ee", tone: "cyan", pulse: true },
  connected: { label: "Connected", color: "#34d399", tone: "ok", pulse: true },
  cached: { label: "Cached", color: "#fbbf24", tone: "warn", pulse: false },
  offline: { label: "Offline", color: "#f87171", tone: "bad", pulse: false },
  "api-unavailable": { label: "API unavailable", color: "#f87171", tone: "bad", pulse: false },
  demo: { label: "Demo data", color: "#a78bfa", tone: "violet", pulse: false },
};

export function StatusPill({ status }: { status: ConnectionStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${BADGE_TONES[meta.tone]}`} role="status">
      <span className={`status-dot ${meta.pulse ? "pulse" : ""}`} style={{ color: meta.color, background: meta.color }} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

// ---------- Toggle switch ----------
export function Toggle({ checked, onChange, label, description, disabled = false }: { checked: boolean; onChange: (value: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm text-slate-100">
          {label}
        </label>
        {description ? <p className="text-xs text-slate-400">{description}</p> : null}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className="switch" />
    </div>
  );
}

// ---------- Range slider with value readout ----------
export function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const shown = format ? format(value) : String(value);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-slate-300">
          {label}
        </label>
        <span className="mono text-xs text-cyan-200">{shown}</span>
      </div>
      <input
        id={id}
        type="range"
        className="cp-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={shown}
        style={{ "--pct": `${pct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint ? <p className="text-[11px] leading-snug text-slate-500">{hint}</p> : null}
    </div>
  );
}

// ---------- Dropdown (animated popover, keyboard accessible) ----------
export interface DropdownOption<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
}

export function Dropdown<T extends string | number>({
  label,
  value,
  options,
  onChange,
  align = "left",
  disabled = false,
  className = "",
}: {
  label?: string;
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  align?: "left" | "right";
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerId = useId();
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label ? (
        <span className="mb-1 block text-xs font-medium text-slate-300" id={`${triggerId}-label`}>
          {label}
        </span>
      ) : null}
      <button
        id={triggerId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={label ? `${triggerId}-label ${triggerId}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="focusable flex w-full items-center justify-between gap-2 rounded-xl border border-cyan-300/15 bg-[#0a1a2e]/70 px-3 py-2 text-left text-sm text-slate-100 transition hover:border-cyan-300/40 disabled:opacity-50"
      >
        <span className="truncate">{current?.label ?? "Select…"}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-cyan-300 transition-transform duration-300 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={label ?? "Options"}
          className={`popover absolute z-50 mt-1.5 max-h-72 min-w-[12rem] overflow-auto rounded-xl border border-cyan-300/20 bg-[#0b1d33] p-1 shadow-2xl ${align === "right" ? "right-0" : "left-0"} w-full`}
        >
          {options.map((o) => (
            <li key={String(o.value)} role="option" aria-selected={o.value === value}>
              <button
                type="button"
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                  o.value === value ? "bg-cyan-400/15 text-cyan-100" : "text-slate-200 hover:bg-cyan-400/10"
                }`}
              >
                <span>
                  {o.label}
                  {o.hint ? <span className="block text-[11px] text-slate-400">{o.hint}</span> : null}
                </span>
                {o.value === value ? <Check className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ---------- Tabs ----------
export function Tabs({ items, value, onChange, label }: { items: Array<{ id: string; label: string }>; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-cyan-300/10">
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          type="button"
          aria-selected={value === it.id}
          tabIndex={value === it.id ? 0 : -1}
          onClick={() => onChange(it.id)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const idx = items.findIndex((x) => x.id === value);
            const next = items[(idx + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length];
            onChange(next.id);
          }}
          className="tab focusable rounded-t-lg"
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Progress ----------
export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const clamped = Math.min(1, Math.max(0, value));
  return (
    <div>
      {label ? <div className="mb-1 flex justify-between text-[11px] text-slate-400"><span>{label}</span><span className="mono">{Math.round(clamped * 100)}%</span></div> : null}
      <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped * 100)} aria-label={label}>
        <div className="progress-fill" style={{ width: `${clamped * 100}%` }} />
      </div>
    </div>
  );
}

// ---------- Layout helpers ----------
export function SectionHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: string; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display flex items-center gap-2.5 text-xl font-semibold text-white sm:text-2xl">
          {icon}
          <span className="truncate">{title}</span>
        </h1>
        {subtitle ? <p className="mt-1 max-w-3xl text-sm text-slate-400">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Kpi({ label, value, sub, icon: Icon, tone = "cyan" }: { label: string; value: ReactNode; sub?: ReactNode; icon?: LucideIcon; tone?: "cyan" | "ok" | "warn" | "bad" | "violet" }) {
  const toneCls = { cyan: "text-cyan-300 bg-cyan-400/10 ring-cyan-300/20", ok: "text-emerald-300 bg-emerald-400/10 ring-emerald-300/20", warn: "text-amber-300 bg-amber-400/10 ring-amber-300/20", bad: "text-red-300 bg-red-500/10 ring-red-300/20", violet: "text-violet-300 bg-violet-400/10 ring-violet-300/20" }[tone];
  return (
    <GlassPanel className="card-lift flex items-start gap-3 p-4">
      {Icon ? (
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1 ${toneCls}`}>
          <Icon className="icon-nudge h-4 w-4" aria-hidden="true" />
        </span>
      ) : null}
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
        <p className="font-display mono mt-0.5 break-words text-xl font-semibold leading-tight text-white">{value}</p>
        {sub ? <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p> : null}
      </div>
    </GlassPanel>
  );
}

export function Disclosure({ title, children, defaultOpen = false, icon }: { title: string; children: ReactNode; defaultOpen?: boolean; icon?: ReactNode }) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-cyan-300/10 bg-white/[0.02] open:bg-white/[0.035]">
      <summary className="focusable flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-100 transition hover:text-cyan-200">
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
        <ChevronDown className="h-4 w-4 text-cyan-300 transition-transform duration-300 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="px-3 pb-3 pt-1">{children}</div>
    </details>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon?: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-cyan-300/20 px-6 py-10 text-center">
      {Icon ? <Icon className="h-8 w-8 text-cyan-300/70" aria-hidden="true" /> : null}
      <p className="font-display text-base text-slate-100">{title}</p>
      <p className="max-w-md text-sm text-slate-400">{text}</p>
      {action}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}
