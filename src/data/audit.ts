import { createStore, uid } from "./persist";

/**
 * audit.ts: immutable audit trail (MA "Audit Logs"). Newest first, capped at 1000 entries.
 * Storage key: rcm_ma_audit_v1.
 *
 *   recordAudit({ module, action, target, summary, before?, after?, actor? })
 *   useAudit()                       -> AuditEntry[]
 *   filterAudit(entries, filters)    -> AuditEntry[]
 *   auditToCsv(entries)              -> string (CSV text; use downloadCsv in the UI)
 *   setActor(name) / getActor()      -> who "I" am (the persona switcher should call setActor), used when an API gets no actor
 */
export type AuditModule = "Claims" | "Pipeline" | "Automations" | "Team" | "Roles" | "Settings" | "Documents" | "Fields" | "Clinics" | "System";
export type AuditAction = "created" | "updated" | "deleted" | "assigned" | "unassigned" | "stage_moved" | "reverted" | "exported" | "invited" | "suspended" | "reactivated" | "reset" | "toggled";

export interface AuditEntry {
  id: string;
  at: number;
  actor: string;
  module: AuditModule;
  action: AuditAction;
  /** What was changed: e.g. "Stage: Rejected", "Rule: Notify lead", "CLM-1042". */
  target: string;
  summary: string;
  before?: unknown;
  after?: unknown;
}

export const AUDIT_CAP = 1000;
const store = createStore<AuditEntry[]>("rcm_ma_audit_v1", () => []);

let actor = "Priya Nair";
/** The person acting right now (set from the persona switcher). */
export const setActor = (name: string) => {
  actor = name;
};
export const getActor = () => actor;

export function recordAudit(e: Omit<AuditEntry, "id" | "at" | "actor"> & { actor?: string; at?: number }): AuditEntry {
  const entry: AuditEntry = { ...e, id: uid("aud"), at: e.at ?? Date.now(), actor: e.actor ?? actor };
  store.set([entry, ...store.get()].slice(0, AUDIT_CAP));
  return entry;
}

export const useAudit = () => store.use();
export const getAudit = () => store.get();
export const clearAudit = () => store.reset();

export interface AuditFilters {
  q?: string;
  module?: AuditModule | "";
  action?: AuditAction | "";
  actor?: string;
  /** Only entries at or after this time (ms). */
  since?: number;
  until?: number;
}

export function filterAudit(entries: AuditEntry[], f: AuditFilters): AuditEntry[] {
  const q = f.q?.trim().toLowerCase();
  return entries.filter(
    (e) =>
      (!f.module || e.module === f.module) &&
      (!f.action || e.action === f.action) &&
      (!f.actor || e.actor === f.actor) &&
      (f.since === undefined || e.at >= f.since) &&
      (f.until === undefined || e.at <= f.until) &&
      (!q || `${e.actor} ${e.target} ${e.summary} ${e.module} ${e.action}`.toLowerCase().includes(q)),
  );
}

/** Presets for the date select: All time, Today, Last 7 days, Last 30 days. */
export const auditSince = (preset: "all" | "today" | "7d" | "30d", now = Date.now()): number | undefined => {
  if (preset === "all") return undefined;
  if (preset === "today") return new Date(new Date(now).setHours(0, 0, 0, 0)).getTime();
  return now - (preset === "7d" ? 7 : 30) * 86_400_000;
};

const csvCell = (v: unknown) => {
  const s = v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function auditToCsv(entries: AuditEntry[]): string {
  const head = ["Timestamp", "Actor", "Action", "Module", "Target", "Summary", "Before", "After"];
  const rows = entries.map((e) => [new Date(e.at).toISOString(), e.actor, e.action, e.module, e.target, e.summary, e.before, e.after]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}
