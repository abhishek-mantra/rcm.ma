import type { ReactNode } from "react";
import clsx from "clsx";

/** Status chips in MA's palette (DESIGN.md: emerald-50/700 success pill, etc). */
export type BadgeTone = "gray" | "blue" | "green" | "amber" | "red" | "navy" | "violet";

const TONE: Record<BadgeTone, string> = {
  gray: "bg-slate-100 text-slate-600",
  blue: "bg-blue-50 text-[#1456f0]",
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-600",
  navy: "bg-[#1E293B] text-white",
  violet: "bg-violet-50 text-violet-700",
};

export interface BadgeProps {
  tone?: BadgeTone;
  /** Leading coloured dot. */
  dot?: boolean;
  children: ReactNode;
  className?: string;
}

/** `text-xs font-bold px-2 py-0.5 rounded-full`. Fits inside a 32px table row. */
export function Badge({ tone = "gray", dot = false, children, className }: BadgeProps) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold", TONE[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** Square entity avatar for drawer headers: `w-9 h-9 rounded-xl bg-[#1E293B] text-white font-bold text-xs`. */
export function EntityAvatar({ label, className }: { label: string; className?: string }) {
  const initials = label
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return <div className={clsx("w-9 h-9 rounded-xl bg-[#1E293B] text-white flex items-center justify-center font-bold text-xs shrink-0", className)}>{initials || "?"}</div>;
}
