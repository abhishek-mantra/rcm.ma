import { useEffect, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";
import clsx from "clsx";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { Ball, ClaimCase, Currency } from "../data/types";
import { BALL_LABEL } from "../data/queues";
import { fmtDuration, fmtMoney, slaState } from "../lib/format";

/*
 * Legacy RCM primitives, restyled to the MantraAssist look (flat white cards, slate borders, navy accents,
 * no blur, no decorative motion). Exported names/props are unchanged so existing pages keep compiling.
 * NEW pages should use the MA kit in src/kit instead (see src/kit/README.md).
 */

/* ---------- Motion presets (kept for compatibility; MA only animates drawers and dropdowns) ---------- */

export const SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;
export const EASE = [0.22, 1, 0.36, 1] as const;

/** Previously faded children in. Now a plain wrapper (MA does not animate page content). */
export function Reveal({ children, className }: { children: ReactNode; i?: number; className?: string }) {
  return <div className={className}>{children}</div>;
}

/** Previously counted up. Now renders the final value immediately. */
export function CountUp({ value, format = (n: number) => Math.round(n).toLocaleString(), className }: { value: number; format?: (n: number) => string; className?: string }) {
  return <span className={clsx("tabular-nums", className)}>{format(value)}</span>;
}

/* ---------- Chips ---------- */

export type Tone = "gray" | "blue" | "green" | "amber" | "red" | "navy" | "violet";

const TONES: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-600",
  blue: "bg-blue-50 text-[#1456f0]",
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-600",
  navy: "bg-[#1E293B] text-white",
  violet: "bg-violet-50 text-violet-700",
};

export function Chip({ tone = "gray", children, dot = false }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold", TONES[tone])}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

const BALL_TONE: Record<Ball, Tone> = { team: "blue", clinic: "amber", payer: "violet", patient: "gray", none: "gray" };
export const BallChip = ({ ball }: { ball: Ball }) => <Chip tone={BALL_TONE[ball]} dot>{BALL_LABEL[ball]}</Chip>;

export function SlaChip({ dueAt, now, followUp = false }: { dueAt: number | null; now: number; followUp?: boolean }) {
  const s = slaState(dueAt, now);
  if (s === "none" || dueAt === null) return <span className="text-xs text-slate-400">—</span>;
  const left = dueAt - now;
  if (s === "breached") return <Chip tone="red" dot>{fmtDuration(left)} overdue</Chip>;
  if (s === "at_risk") return <Chip tone="amber" dot>{fmtDuration(left)} left</Chip>;
  return <Chip tone="green">{followUp ? "due in " : ""}{fmtDuration(left)}{followUp ? "" : " left"}</Chip>;
}

/* ---------- Buttons ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "dark"; size?: "md" | "sm" };

/** Maps to the .btn classes in styles.css (rounded-xl, navy primary, white ghost). */
export function Button({ variant = "ghost", size = "md", className, ...p }: BtnProps) {
  return <button type="button" {...p} className={clsx("btn", `btn-${variant}`, size === "sm" && "btn-sm", className)} />;
}

/* ---------- Surfaces ---------- */

/** MA card: `bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-xs`, uppercase small title (DESIGN.md 4.1). */
export function Card({
  title,
  subtitle,
  action,
  children,
  className,
  pad = true,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <section className={clsx("bg-white rounded-2xl border border-[#E2E8F0] shadow-xs", className)}>
      {title && (
        <header className={clsx("flex items-start justify-between gap-4", pad ? "px-5 pt-5" : "px-5 pt-4")}>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={clsx(pad && "p-5", title && pad && "pt-4")}>{children}</div>
    </section>
  );
}

/** Inline page title for pages not yet rebuilt. New pages use the kit PageHeader (portals into the top bar). */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[17px] font-bold text-slate-900 tracking-tight" style={{ fontFamily: "Outfit, sans-serif" }}>{title}</h1>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function MoneyLines({ totals, big = false }: { totals: [Currency, number][]; big?: boolean }) {
  if (totals.length === 0) return <span className={big ? "text-2xl font-bold" : ""}>—</span>;
  return (
    <>
      {totals.map(([cur, v], i) => (
        <div key={cur} className={clsx(i === 0 && big ? "text-2xl font-bold text-slate-900" : big ? "text-sm text-slate-500" : "")}>
          <CountUp value={v} format={(n) => fmtMoney(n, cur, true)} />
        </div>
      ))}
    </>
  );
}

/** KPI tile: flat white card, 10px uppercase label, Outfit value. */
export function Tile({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode; i?: number; accent?: string }) {
  return (
    <div className="h-full bg-white rounded-2xl border border-[#E2E8F0] shadow-xs p-4">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>{label}</div>
      <div className="mt-1.5 text-slate-900" style={{ fontFamily: "Outfit, sans-serif" }}>{children}</div>
      {sub && <div className="mt-1.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function ReadinessBar({ c, wide = false }: { c: ClaimCase; wide?: boolean }) {
  const pct = Math.round((c.readiness.done / c.readiness.total) * 100);
  const full = c.readiness.done === c.readiness.total;
  return (
    <div className={wide ? "w-full" : "w-24"} title={c.readiness.missing.length ? `Missing: ${c.readiness.missing.join(", ")}` : "Complete"}>
      <div className="text-[11px] text-slate-500 tabular-nums">
        {c.readiness.done}/{c.readiness.total}
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={clsx("h-full rounded-full", full ? "bg-emerald-500" : "bg-[#1456f0]")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* ---------- Segmented control (MA mode toggle from PageTopBar) ---------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; count?: number }[];
  id?: string;
  size?: "md" | "sm";
}) {
  return (
    <div role="tablist" className="inline-flex items-center p-0.5 bg-muted/60 border border-border/80 rounded-xl gap-0.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={clsx(
              "rounded-lg font-semibold flex items-center gap-1.5 transition-all cursor-pointer text-xs",
              size === "sm" ? "px-2.5 py-1" : "px-3 py-1.5",
              on ? "bg-white text-gray-900 shadow-2xs font-bold" : "text-gray-500 hover:text-gray-900 hover:bg-white/50",
            )}
            style={{ fontFamily: "Outfit, sans-serif" }}
          >
            {o.label}
            {o.count !== undefined && (
              <span className={clsx("text-[10px] px-1.5 rounded-full font-bold", on ? "bg-[#1456f0]/10 text-[#1456f0]" : "bg-gray-200/80 text-gray-600")}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Modal (MA ui/Modal look) ---------- */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className="bg-white rounded-xl shadow-lg flex max-h-[88vh] w-full flex-col my-auto" style={{ maxWidth: width }}>
        <header className="flex items-start justify-between gap-4 p-5 border-b border-[#E2E8F0]">
          <div>
            <h2 className="text-base font-bold text-slate-900" style={{ fontFamily: "Outfit, sans-serif" }}>{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700 transition-colors p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-[#E2E8F0] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/* ---------- Toasts: feedback for every action (one host, mounted by Layout) ---------- */

interface ToastItem { id: number; text: string; kind: "ok" | "info" | "error" }
let toasts: ToastItem[] = [];
let tid = 0;
const tsubs = new Set<() => void>();
const tEmit = () => tsubs.forEach((s) => s());

export function toast(text: string, kind: ToastItem["kind"] = "ok") {
  const t = { id: ++tid, text, kind };
  toasts = [...toasts, t];
  tEmit();
  window.setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    tEmit();
  }, 3800);
}

export function ToastHost() {
  const list = useSyncExternalStore(
    (l) => (tsubs.add(l), () => tsubs.delete(l)),
    () => toasts,
  );
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[100000] flex flex-col items-end gap-2">
      {list.map((t) => (
        <div key={t.id} className="animate-in pointer-events-auto flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-white py-2.5 pl-3.5 pr-5 text-xs font-medium text-slate-800 shadow-lg">
          {t.kind === "ok" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : t.kind === "error" ? <XCircle className="h-4 w-4 text-red-600" /> : <Info className="h-4 w-4 text-[#1456f0]" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------- Misc ---------- */

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-12 text-center">
      <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-50 border border-[#E2E8F0] text-slate-400">
        <CheckCircle2 className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {hint && <p className="max-w-sm text-xs text-slate-500">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#1E293B] to-[#334155] font-bold text-white ring-1 ring-black/5"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}

/** Horizontal bar for charts. */
export function Bar({ pct, tone = "var(--primary)" }: { pct: number; tone?: string; delay?: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full" style={{ background: tone, width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

export function useLocalState<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : init;
    } catch {
      return init;
    }
  });
  return [v, (n: T) => { setV(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ } }];
}
