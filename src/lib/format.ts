import type { ClaimCase, Currency } from "../data/types";
import { clinicById } from "../data/refdata";

export function fmtMoney(n: number, cur: Currency, compact = false): string {
  if (cur === "INR") {
    if (compact) {
      if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)}Cr`;
      if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)}L`;
    }
    return "₹" + n.toLocaleString("en-IN");
  }
  if (compact) {
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}k`;
  }
  return "$" + n.toLocaleString("en-US");
}

export const currencyOf = (c: ClaimCase): Currency => clinicById(c.clinicId).currency;

/** Sum a value across cases, kept separate per currency (never mix rupees and dollars). */
export function sumByCurrency(cases: ClaimCase[], pick: (c: ClaimCase) => number): [Currency, number][] {
  const totals = new Map<Currency, number>();
  for (const c of cases) totals.set(currencyOf(c), (totals.get(currencyOf(c)) ?? 0) + pick(c));
  return [...totals.entries()].filter(([, v]) => v > 0).sort(([a], [b]) => a.localeCompare(b));
}

export type SlaState = "breached" | "at_risk" | "ok" | "none";

const AT_RISK_MS = 2 * 3_600_000;

export function slaState(dueAt: number | null, now: number): SlaState {
  if (dueAt === null) return "none";
  const left = dueAt - now;
  if (left < 0) return "breached";
  return left < AT_RISK_MS ? "at_risk" : "ok";
}

export function fmtDuration(ms: number): string {
  const m = Math.round(Math.abs(ms) / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${mm}m`;
  return `${mm}m`;
}

export const ageDays = (c: ClaimCase, now: number) => Math.floor((now - c.raisedAt) / 86_400_000);
