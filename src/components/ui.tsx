import { useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";
import clsx from "clsx";
import { AnimatePresence, animate, motion } from "motion/react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { Ball, ClaimCase, Currency } from "../data/types";
import { BALL_LABEL } from "../data/queues";
import { fmtDuration, fmtMoney, slaState } from "../lib/format";

/* ---------- Motion presets ---------- */

export const SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;
export const EASE = [0.22, 1, 0.36, 1] as const;

/** Fade and rise into place. Give list children an increasing `i` to stagger them. */
export function Reveal({ children, i = 0, className }: { children: ReactNode; i?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE, delay: Math.min(i, 12) * 0.045 }}
    >
      {children}
    </motion.div>
  );
}

/** Counts up to `value` whenever it changes. */
export function CountUp({ value, format = (n: number) => Math.round(n).toLocaleString(), className }: { value: number; format?: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  useEffect(() => {
    const c = animate(from.current, value, {
      duration: 0.9,
      ease: EASE,
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = format(v);
      },
    });
    from.current = value;
    return () => c.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span ref={ref} className={className}>{format(0)}</span>;
}

/* ---------- Chips ---------- */

export type Tone = "gray" | "blue" | "green" | "amber" | "red" | "navy" | "violet";

const TONES: Record<Tone, string> = {
  gray: "bg-[var(--muted)] text-[var(--muted-foreground)]",
  blue: "bg-[var(--primary-soft)] text-[var(--primary)]",
  green: "bg-[var(--success-bg)] text-[var(--success)]",
  amber: "bg-[var(--warning-bg)] text-[var(--warning)]",
  red: "bg-[var(--danger-bg)] text-[var(--danger)]",
  navy: "bg-[var(--navy)] text-white",
  violet: "bg-violet-500/10 text-violet-700",
};

export function Chip({ tone = "gray", children, dot = false }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium", TONES[tone])}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

const BALL_TONE: Record<Ball, Tone> = { team: "blue", clinic: "amber", payer: "violet", patient: "gray", none: "gray" };
export const BallChip = ({ ball }: { ball: Ball }) => <Chip tone={BALL_TONE[ball]} dot>{BALL_LABEL[ball]}</Chip>;

export function SlaChip({ dueAt, now, followUp = false }: { dueAt: number | null; now: number; followUp?: boolean }) {
  const s = slaState(dueAt, now);
  if (s === "none" || dueAt === null) return <span className="text-xs text-[var(--muted-foreground)]">—</span>;
  const left = dueAt - now;
  if (s === "breached") return <Chip tone="red" dot>{fmtDuration(left)} overdue</Chip>;
  if (s === "at_risk") return <Chip tone="amber" dot>{fmtDuration(left)} left</Chip>;
  return <Chip tone="green">{followUp ? "due in " : ""}{fmtDuration(left)}{followUp ? "" : " left"}</Chip>;
}

/* ---------- Buttons ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "dark"; size?: "md" | "sm" };

export function Button({ variant = "ghost", size = "md", className, ...p }: BtnProps) {
  return <button {...p} className={clsx("btn", `btn-${variant}`, size === "sm" && "btn-sm", className)} />;
}

/* ---------- Surfaces ---------- */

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
    <section className={clsx("glass rounded-3xl", className)}>
      {title && (
        <header className="flex items-start justify-between gap-4 px-6 pt-5">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={clsx(pad && "p-6", title && pad && "pt-4")}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[var(--muted-foreground)]">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function MoneyLines({ totals, big = false }: { totals: [Currency, number][]; big?: boolean }) {
  if (totals.length === 0) return <span className={big ? "text-3xl font-semibold" : ""}>—</span>;
  return (
    <>
      {totals.map(([cur, v], i) => (
        <div key={cur} className={clsx(i === 0 && big ? "text-3xl font-semibold" : big ? "text-sm text-[var(--muted-foreground)]" : "")}>
          <CountUp value={v} format={(n) => fmtMoney(n, cur, true)} />
        </div>
      ))}
    </>
  );
}

export function Tile({ label, children, sub, i = 0, accent }: { label: string; children: ReactNode; sub?: ReactNode; i?: number; accent?: string }) {
  return (
    <Reveal i={i}>
      <div className="glass lift relative h-full overflow-hidden rounded-3xl p-5">
        {accent && <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-40 blur-2xl" style={{ background: accent }} />}
        <div className="text-xs font-medium text-[var(--muted-foreground)]">{label}</div>
        <div className="mt-1.5 font-[var(--font-display)]">{children}</div>
        {sub && <div className="mt-1.5 text-xs text-[var(--muted-foreground)]">{sub}</div>}
      </div>
    </Reveal>
  );
}

export function ReadinessBar({ c, wide = false }: { c: ClaimCase; wide?: boolean }) {
  const pct = Math.round((c.readiness.done / c.readiness.total) * 100);
  const full = c.readiness.done === c.readiness.total;
  return (
    <div className={wide ? "w-full" : "w-24"} title={c.readiness.missing.length ? `Missing: ${c.readiness.missing.join(", ")}` : "Complete"}>
      <div className="text-[11px] text-[var(--muted-foreground)]">
        {c.readiness.done}/{c.readiness.total}
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--muted)]">
        <motion.div
          className={clsx("h-full rounded-full", full ? "bg-emerald-500" : "bg-[var(--primary)]")}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.8, ease: EASE }}
        />
      </div>
    </div>
  );
}

/* ---------- Segmented control and tabs (sliding pill) ---------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  id,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; count?: number }[];
  id: string;
  size?: "md" | "sm";
}) {
  return (
    <div role="tablist" className="inline-flex rounded-full bg-[var(--muted)] p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={clsx("relative rounded-full font-medium transition-colors cursor-pointer", size === "sm" ? "px-3 py-1 text-xs" : "px-4 py-1.5 text-sm", on ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]")}
          >
            {on && <motion.span layoutId={`seg-${id}`} transition={SPRING} className="absolute inset-0 rounded-full bg-white shadow-[0_2px_8px_rgba(20,30,60,0.12)]" />}
            <span className="relative">
              {o.label}
              {o.count !== undefined && <span className="ml-1.5 text-xs text-[var(--muted-foreground)]">{o.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Modal ---------- */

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

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            role="dialog"
            aria-label={title}
            className="glass-strong flex max-h-[88vh] w-full flex-col rounded-[28px]"
            style={{ maxWidth: width }}
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING}
          >
            <header className="flex items-start justify-between gap-4 px-7 pt-6">
              <div>
                <h2 className="text-xl font-semibold">{title}</h2>
                {subtitle && <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">{subtitle}</p>}
              </div>
              <button onClick={onClose} aria-label="Close" className="rounded-full p-2 text-[var(--muted-foreground)] hover:bg-[var(--muted)] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="overflow-y-auto px-7 py-5">{children}</div>
            {footer && <footer className="flex justify-end gap-2 border-t border-[var(--border)] px-7 py-4">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Toasts: feedback for every action ---------- */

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
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      <AnimatePresence>
        {list.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={SPRING}
            className="glass-strong pointer-events-auto flex items-center gap-2.5 rounded-full py-2.5 pl-3.5 pr-5 text-sm font-medium"
          >
            {t.kind === "ok" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : t.kind === "error" ? <XCircle className="h-4 w-4 text-red-600" /> : <Info className="h-4 w-4 text-[var(--primary)]" />}
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Misc ---------- */

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-12 text-center">
      <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-xl">✓</div>
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-[var(--muted-foreground)]">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("");
  const hue = [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % 360;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 40) % 360} 70% 45%))` }}
    >
      {initials}
    </span>
  );
}

/** Animated horizontal bar for charts. */
export function Bar({ pct, tone = "var(--primary)", delay = 0 }: { pct: number; tone?: string; delay?: number }) {
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-[var(--muted)]">
      <motion.div className="h-full rounded-full" style={{ background: tone }} initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(100, pct))}%` }} transition={{ duration: 0.9, ease: EASE, delay }} />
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
