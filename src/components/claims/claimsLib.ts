import type { Ball, ClaimCase } from "../../data/types";
import type { Persona } from "../../data/refdata";
import { CLINICS, PAYERS, clinicById, payerById, staffById } from "../../data/refdata";
import { QUEUES, BALL_LABEL } from "../../data/queues";
import { getStages, stageLabel } from "../../data/pipeline";
import { getFieldValue, getMissingRequired } from "../../data/claimFields";
import { getFields, type FieldDef } from "../../data/registry";
import { isViewOnly, ownsCase, scopeOf } from "../../data/permissions";
import { ageDays, currencyOf } from "../../lib/format";
import { stepIdOf, STEPS } from "./shared";

/* ---------------------------------------------------------------------------------------------
 * Claims page filter model. The URL query is the source of truth (shareable); saved views store a query string.
 * Legacy single-value params (view, who, clinic, payer, stage, step, ball, age, scope, sort) keep working;
 * multi-value params are comma separated.
 * ------------------------------------------------------------------------------------------- */

export interface Filters {
  view: string;
  who: string[];
  clinic: string[];
  payer: string[];
  stage: string[];
  ball: string[];
  step: string;
  age: string;
  scope: string;
  type: string;
  country: string;
  created: string;
  from: string;
  to: string;
  min: string;
  max: string;
  sort: string;
  dir: "asc" | "desc" | "";
  q: string;
  /** Custom registry field filters: key -> values (list / yes_no) or [text]. */
  cf: Record<string, string[]>;
}

export const EMPTY_FILTERS: Filters = { view: "", who: [], clinic: [], payer: [], stage: [], ball: [], step: "", age: "", scope: "", type: "", country: "", created: "", from: "", to: "", min: "", max: "", sort: "", dir: "", q: "", cf: {} };

const csv = (p: URLSearchParams, k: string) => (p.get(k) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const one = (p: URLSearchParams, k: string, valid?: string[]) => {
  const v = p.get(k) ?? "";
  return !valid || valid.includes(v) ? v : "";
};

export const AGE_OPTIONS = [
  { label: "Any age", value: "" },
  { label: "Under 3 days", value: "lt3" },
  { label: "3 to 7 days", value: "d3_7" },
  { label: "Over 7 days", value: "gt7" },
];
export const CREATED_PRESETS = [
  { label: "Any date", value: "" },
  { label: "Today", value: "today" },
  { label: "Yesterday", value: "yesterday" },
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
  { label: "Custom range", value: "custom" },
];

/** Legacy sort names -> table column id + direction. */
const LEGACY_SORT: Record<string, [string, "asc" | "desc"]> = { raised: ["raised", "desc"], due: ["sla", "asc"], amount: ["amount", "desc"], patient: ["patient", "asc"], ready: ["ready", "asc"] };

export function parseFilters(p: URLSearchParams, opts: { onlyOwn?: boolean } = {}): Filters {
  const stageIds = getStages().map((s) => s.id as string);
  let sort = p.get("sort") ?? "";
  let dir = (p.get("dir") === "desc" ? "desc" : p.get("dir") === "asc" ? "asc" : "") as Filters["dir"];
  if (LEGACY_SORT[sort]) {
    const [col, d] = LEGACY_SORT[sort];
    sort = col;
    dir = dir || d;
  }
  const cf: Record<string, string[]> = {};
  p.forEach((v, k) => {
    if (k.startsWith("cf_") && v) cf[k.slice(3)] = v.split("|").filter(Boolean);
  });
  return {
    view: one(p, "view", QUEUES.map((q) => q.key)),
    who: opts.onlyOwn ? [] : csv(p, "who"),
    clinic: csv(p, "clinic").filter((x) => CLINICS.some((c) => c.id === x)),
    payer: csv(p, "payer").filter((x) => PAYERS.some((c) => c.id === x)),
    stage: csv(p, "stage").filter((x) => stageIds.includes(x)),
    ball: csv(p, "ball").filter((x) => x in BALL_LABEL),
    step: one(p, "step", STEPS.map((s) => s.id)),
    age: one(p, "age", ["lt3", "d3_7", "gt7"]),
    scope: one(p, "scope", ["open", "closed"]),
    type: one(p, "type", ["Cashless", "Reimbursement"]),
    country: one(p, "country", ["India", "US"]),
    created: one(p, "created", ["today", "yesterday", "7d", "30d", "custom"]),
    from: one(p, "from"),
    to: one(p, "to"),
    min: one(p, "min"),
    max: one(p, "max"),
    sort,
    dir,
    q: p.get("q") ?? "",
    cf,
  };
}

export const hasAnyFilter = (f: Filters) =>
  !!(f.view || f.who.length || f.clinic.length || f.payer.length || f.stage.length || f.ball.length || f.step || f.age || f.scope || f.type || f.country || f.created || f.min || f.max || f.q || Object.keys(f.cf).length);

const DAY = 86_400_000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export function createdRange(f: Filters, now: number): [number, number] | null {
  switch (f.created) {
    case "today":
      return [startOfDay(now), Infinity];
    case "yesterday":
      return [startOfDay(now) - DAY, startOfDay(now)];
    case "7d":
      return [now - 7 * DAY, Infinity];
    case "30d":
      return [now - 30 * DAY, Infinity];
    case "custom": {
      const a = f.from ? Date.parse(f.from) : -Infinity;
      const b = f.to ? Date.parse(f.to) + DAY : Infinity;
      return Number.isNaN(a) || Number.isNaN(b) ? null : [a, b];
    }
  }
  return null;
}

export const claimTypeOf = (c: ClaimCase) => c.claimType ?? (clinicById(c.clinicId)?.country === "India" ? "Cashless" : "");

/** Registry fields that can be filtered / shown as columns: custom ones of simple types. */
export const filterableFields = (): FieldDef[] => getFields().filter((f) => f.source === "custom" && (f.inputType === "list" || f.inputType === "yes_no" || f.inputType === "text"));
export const columnFields = (): FieldDef[] => getFields().filter((f) => f.source === "custom" && f.inputType !== "file");

const fmtVal = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v === undefined || v === null ? "" : String(v));

export function matchesFilters(c: ClaimCase, f: Filters, now: number, skipStep = false): boolean {
  if (f.view && !QUEUES.find((q) => q.key === f.view)?.match(c, now)) return false;
  if (f.scope === "open" && c.stage === "closed") return false;
  if (f.scope === "closed" && c.stage !== "closed") return false;
  if (f.clinic.length && !f.clinic.includes(c.clinicId)) return false;
  if (f.payer.length && !f.payer.includes(c.payerId)) return false;
  if (f.stage.length && !f.stage.includes(c.stage)) return false;
  if (!skipStep && f.step && stepIdOf(c) !== f.step) return false;
  if (f.ball.length && !f.ball.includes(c.ball)) return false;
  if (f.who.length && !f.who.some((w) => (w === "unassigned" ? c.assignedTo === null : c.assignedTo === w))) return false;
  if (f.age) {
    const d = ageDays(c, now);
    if (f.age === "lt3" ? d >= 3 : f.age === "d3_7" ? d < 3 || d > 7 : d <= 7) return false;
  }
  if (f.type && claimTypeOf(c) !== f.type) return false;
  if (f.country && clinicById(c.clinicId)?.country !== f.country) return false;
  const range = createdRange(f, now);
  if (range && (c.raisedAt < range[0] || c.raisedAt >= range[1])) return false;
  if (f.min !== "" && c.amount < Number(f.min)) return false;
  if (f.max !== "" && c.amount > Number(f.max)) return false;
  for (const [key, vals] of Object.entries(f.cf)) {
    const v = fmtVal(getFieldValue(c, key)).toLowerCase();
    const def = getFields().find((x) => x.key === key);
    if (def?.inputType === "text") {
      if (!v.includes((vals[0] ?? "").toLowerCase())) return false;
    } else if (!vals.some((x) => x.toLowerCase() === v || (Array.isArray(getFieldValue(c, key)) && (getFieldValue(c, key) as string[]).includes(x)))) return false;
  }
  const needle = f.q.trim().toLowerCase();
  if (needle) {
    const hay = `${c.patient} ${c.id} ${c.externalId ?? ""} ${c.policyNo} ${c.service} ${c.doctor} ${payerById(c.payerId)?.name ?? ""} ${c.codes.map((x) => x.code).join(" ")}`.toLowerCase();
    if (!hay.includes(needle)) return false;
  }
  return true;
}

/* ---------- Sorting ---------- */

const stageIndex = (id: string) => getStages().findIndex((s) => s.id === id);
export const alertCount = (c: ClaimCase) => getMissingRequired(c, c.stage).length;

const SORTERS: Record<string, (a: ClaimCase, b: ClaimCase) => number> = {
  id: (a, b) => a.id.localeCompare(b.id),
  patient: (a, b) => a.patient.localeCompare(b.patient),
  clinic: (a, b) => clinicById(a.clinicId).name.localeCompare(clinicById(b.clinicId).name),
  payer: (a, b) => payerById(a.payerId).name.localeCompare(payerById(b.payerId).name),
  service: (a, b) => a.service.localeCompare(b.service),
  amount: (a, b) => a.amount - b.amount,
  stage: (a, b) => stageIndex(a.stage) - stageIndex(b.stage),
  alert: (a, b) => alertCount(a) - alertCount(b),
  ready: (a, b) => a.readiness.done / (a.readiness.total || 1) - b.readiness.done / (b.readiness.total || 1),
  ball: (a, b) => a.ball.localeCompare(b.ball),
  sla: (a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity),
  assigned: (a, b) => (staffById(a.assignedTo)?.name ?? "~").localeCompare(staffById(b.assignedTo)?.name ?? "~"),
  raised: (a, b) => a.raisedAt - b.raisedAt,
};

export function sortClaims(list: ClaimCase[], f: Filters): ClaimCase[] {
  let col = f.sort;
  let dir = f.dir;
  if (!col) {
    col = f.view ? "sla" : "raised";
    dir = f.view ? "asc" : "desc";
  }
  dir = dir || "asc";
  let cmp = SORTERS[col];
  if (!cmp && col.startsWith("cf:")) {
    const key = col.slice(3);
    cmp = (a, b) => fmtVal(getFieldValue(a, key)).localeCompare(fmtVal(getFieldValue(b, key)), undefined, { numeric: true });
  }
  if (!cmp) cmp = SORTERS.raised;
  const m = dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => m * cmp(a, b));
}

/* ---------- Permissions ---------- */

/** Why this person cannot change this claim (move stage, add note ...), or null. */
export function editBlock(p: Persona, c: ClaimCase): string | null {
  if (isViewOnly(p)) return "View only access";
  const s = scopeOf(p, "claims", "update");
  if (s === "none") return "You do not have permission to update claims";
  if (s === "own") {
    if (!c.assignedTo) return "Not assigned yet. The team lead assigns cases";
    if (!ownsCase(p, c)) return "Assigned to someone else";
  }
  return null;
}

/* ---------- Saved views ---------- */

export interface SavedView {
  id: string;
  name: string;
  /** URL query string (without ?). */
  query: string;
}
const VIEWS_KEY = "rcm_ma_views_v1";
export function loadViews(): SavedView[] {
  try {
    const v = JSON.parse(localStorage.getItem(VIEWS_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function saveViews(v: SavedView[]) {
  try {
    localStorage.setItem(VIEWS_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

/* ---------- CSV ---------- */

export function claimsToCsv(items: ClaimCase[]): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ["Claim ID", "Patient", "Clinic", "Payer", "Service", "Amount", "Currency", "Stage", "Ready", "Ball in court", "Assigned to", "Raised"];
  const rows = items.map((c) => [
    c.id, c.patient, clinicById(c.clinicId).name, payerById(c.payerId).name, c.service, c.amount, currencyOf(c), stageLabel(c.stage),
    `${c.readiness.done}/${c.readiness.total}`, BALL_LABEL[c.ball as Ball], staffById(c.assignedTo)?.name ?? "Unassigned", new Date(c.raisedAt).toISOString().slice(0, 10),
  ]);
  return [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}
export function downloadCsv(csv: string, name = "claims.csv") {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
