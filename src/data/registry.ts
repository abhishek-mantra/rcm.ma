import { useMemo, useSyncExternalStore } from "react";
import type { ClaimCase } from "./types";
import { CLINICS, PAYERS, STAFF } from "./refdata";

/**
 * Field + section registry for the claim drawer, modelled on MantraAssist's FieldRegistryContext.
 * Full API documentation: src/data/registry.README.md
 *
 * Layers (MA study 02, section 0):
 *  1. Schema   : FieldDef / SectionDef (this file, persisted, global for all claims)
 *  2. Layout   : section.fieldKeys + per-user overlay (collapsed sections, hidden fields)
 *  3. Values   : custom values per claim in `rcm_ma_field_values_v2` (system fields read/write the ClaimCase through systemBinding)
 *  4. Gating   : requiredStages + getMissingRequiredFields(case, stageId) when a claim changes stage
 */

/* ============================================================================================
 * Types
 * ========================================================================================== */

export type InputType =
  | "text"
  | "paragraph"
  | "email"
  | "tel"
  | "number"
  | "money"
  | "date"
  | "datetime"
  | "yes_no"
  | "rating"
  | "link"
  | "list"
  | "multiselect"
  | "user"
  | "payer"
  | "clinic"
  | "file";

export interface FieldConfig {
  /** money: ISO code shown as prefix (default INR). The drawer may pass the clinic currency to FieldInput instead. */
  currency?: string;
  /** number / money / rating bounds. */
  min?: number;
  max?: number;
  /** text / paragraph / email / tel / link: enforced by FieldInput (maxLength attribute) and validateField. */
  maxLength?: number;
  /** number / money: decimal places (money defaults to 2, number to 0). */
  decimals?: number;
  /** rating: number of stars. */
  ratingMax?: 3 | 5 | 10;
}

/** "all" or a list of role ids (persona ids: exec, tpa, lead, am) allowed to see the field. */
export type FieldVisibility = "all" | string[];

export interface FieldDef {
  id: string;
  module: "claim";
  /** Auto-slug from the label at creation, unique, immutable afterwards. Values are stored by key. */
  key: string;
  label: string;
  inputType: InputType;
  required: boolean;
  /** Stage ids (StageKey) or "all". Empty = every stage (when `required`). */
  requiredStages: string[];
  placeholder?: string;
  /** Shown as the (i) tooltip next to the label ("Tool tip" in MA). */
  tooltip?: string;
  helpText?: string;
  /** Static value, or for date/datetime the dynamic strings "today", "today+N", "today-N". See resolveDefaultValue. */
  defaultValue?: unknown;
  /** list / multiselect options. */
  options?: string[];
  /** list / multiselect: the user may add an option while filling the field ("Add options if not available"); it is written back here. */
  allowAddOptions?: boolean;
  config: FieldConfig;
  source: "system" | "custom";
  /** System fields: path into ClaimCase ("policyNo", "payerId", "preauth.ref"...). Value is read from / written to the case, not the values store. */
  systemBinding?: string;
  readOnly?: boolean;
  visibility: FieldVisibility;
  createdAt: number;
}

export interface SectionDef {
  id: string;
  module: "claim";
  title: string;
  description?: string;
  /** Ordered. Already filtered to keys that exist in the registry. */
  fieldKeys: string[];
  source: "system" | "custom";
  order: number;
  collapsedByDefault: boolean;
}

/* ============================================================================================
 * Catalogues for the UI (type picker, currencies, stage list)
 * ========================================================================================== */

export interface InputTypeInfo {
  value: InputType;
  label: string;
  group: "Text & content" | "Numbers & dates" | "Options & logic" | "Links to RCM data" | "Media";
}

export const INPUT_TYPES: InputTypeInfo[] = [
  { value: "text", label: "Text (single line)", group: "Text & content" },
  { value: "paragraph", label: "Paragraph (multiline)", group: "Text & content" },
  { value: "email", label: "Email", group: "Text & content" },
  { value: "tel", label: "Phone number", group: "Text & content" },
  { value: "link", label: "Link / URL", group: "Text & content" },
  { value: "number", label: "Number", group: "Numbers & dates" },
  { value: "money", label: "Money / Currency", group: "Numbers & dates" },
  { value: "date", label: "Date", group: "Numbers & dates" },
  { value: "datetime", label: "Date & time", group: "Numbers & dates" },
  { value: "rating", label: "Rating / Score", group: "Numbers & dates" },
  { value: "yes_no", label: "Yes / No", group: "Options & logic" },
  { value: "list", label: "List (single choice)", group: "Options & logic" },
  { value: "multiselect", label: "List (multiple choice)", group: "Options & logic" },
  { value: "user", label: "Team member", group: "Links to RCM data" },
  { value: "payer", label: "Payer", group: "Links to RCM data" },
  { value: "clinic", label: "Clinic", group: "Links to RCM data" },
  { value: "file", label: "File attach", group: "Media" },
];

export const inputTypeLabel = (t: InputType) => INPUT_TYPES.find((x) => x.value === t)?.label ?? t;

export const CURRENCY_SYMBOL: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥", AED: "AED", SGD: "S$", CAD: "C$", AUD: "A$", CHF: "CHF", CNY: "¥", BRL: "R$" };
export const CURRENCIES = Object.keys(CURRENCY_SYMBOL);

/** Stage ids a field can be required on (same as StageKey, with labels). */
export const STAGE_OPTIONS: { id: string; label: string }[] = [
  { id: "new", label: "New" },
  { id: "to_verify", label: "To verify" },
  { id: "preauth", label: "Pre-auth" },
  { id: "waiting_clinic", label: "Waiting on clinic" },
  { id: "ready_to_submit", label: "Ready to submit" },
  { id: "with_payer", label: "With payer" },
  { id: "payer_query", label: "Payer query" },
  { id: "rejected", label: "Rejected" },
  { id: "settlement", label: "Settlement" },
  { id: "patient_balance", label: "Patient balance" },
  { id: "closed", label: "Closed" },
];

/** Roles for field visibility (persona ids). */
export const ROLE_OPTIONS: { id: string; label: string }[] = [
  { id: "exec", label: "Claims executive" },
  { id: "tpa", label: "TPA coordinator" },
  { id: "lead", label: "Team lead" },
  { id: "am", label: "Account manager" },
];

/* ============================================================================================
 * System seeds (from the old DEFAULT_SCHEMA + fields needed for stage gating)
 * ========================================================================================== */

const T0 = 1700000000000;

function sys(key: string, label: string, inputType: InputType, extra: Partial<FieldDef> = {}): FieldDef {
  return { id: `sys_${key}`, module: "claim", key, label, inputType, required: false, requiredStages: [], config: {}, source: "system", visibility: "all", createdAt: T0, ...extra };
}

export const DENIAL_REASONS = ["Documents illegible", "Not medically necessary", "Policy exclusion", "Pre-auth missing", "Waiting period", "Other"];

const SYSTEM_FIELDS: FieldDef[] = [
  // Patient & policy
  sys("patient", "Patient", "text", { systemBinding: "patient", readOnly: true }),
  sys("policyNo", "Policy / member no.", "text", { systemBinding: "policyNo" }),
  sys("payer", "Insurer / TPA", "payer", { systemBinding: "payerId", readOnly: true }),
  sys("clinic", "Clinic", "clinic", { systemBinding: "clinicId", readOnly: true }),
  sys("doctor", "Treating doctor", "text", { systemBinding: "doctor", readOnly: true }),
  // Claim details
  sys("service", "Service / procedure", "text", { systemBinding: "service" }),
  sys("amount", "Amount claimed", "money", { systemBinding: "amount", config: { min: 0 } }),
  sys("claimType", "Claim type", "list", { systemBinding: "claimType", options: ["Cashless", "Reimbursement"], readOnly: true }),
  sys("raisedAt", "Raised", "date", { systemBinding: "raisedAt", readOnly: true }),
  sys("assignedTo", "Assigned to", "user", { systemBinding: "assignedTo", placeholder: "Unassigned" }),
  sys("dateOfService", "Date of service", "date"),
  sys("diagnosisCodes", "Diagnosis codes (ICD-10)", "text", { placeholder: "e.g. H25.9, E11.9" }),
  sys("procedureCodes", "Procedure codes (CPT)", "text", { placeholder: "e.g. 66984" }),
  // Pre-auth & submission
  sys("preauthRef", "Pre-auth reference", "text", { systemBinding: "preauth.ref", helpText: "Set when you request pre-auth" }),
  sys("preauthApproved", "Pre-auth approved amount", "money", { systemBinding: "preauth.approved", config: { min: 0 } }),
  sys("submissionChannel", "Submitted via", "text", { systemBinding: "submission.channel", helpText: "Set when you mark submitted" }),
  sys("submissionRef", "Submission reference", "text", { systemBinding: "submission.ref" }),
  sys("payerClaimNo", "Payer claim no.", "text", { placeholder: "Reference the payer gave this claim" }),
  // Decision & payment
  sys("denialReason", "Denial reason", "list", { options: DENIAL_REASONS, required: true, requiredStages: ["rejected"], placeholder: "Select a reason" }),
  sys("denialCode", "Denial code", "text", { placeholder: "e.g. CO-50" }),
  sys("paidAmount", "Paid amount", "money", { config: { min: 0 } }),
  sys("paidDate", "Paid date", "date"),
  sys("utr", "UTR / payment reference", "text", { placeholder: "Bank UTR or cheque no." }),
  // Internal notes
  sys("cf_internal_note", "Team note", "paragraph"),
];

interface SysSection { id: string; title: string; description?: string; order: number; fieldKeys: string[] }
const SYS_SECTION_DEFS: SysSection[] = [
  { id: "patient", title: "Patient & policy", order: 10, fieldKeys: ["patient", "policyNo", "payer", "clinic", "doctor"] },
  { id: "claim", title: "Claim details", order: 20, fieldKeys: ["service", "amount", "claimType", "raisedAt", "assignedTo", "dateOfService", "diagnosisCodes", "procedureCodes"] },
  { id: "payerPreauth", title: "Pre-auth & submission", order: 30, fieldKeys: ["preauthRef", "preauthApproved", "submissionChannel", "submissionRef", "payerClaimNo"] },
  { id: "decision", title: "Decision & payment", description: "Outcome from the payer: denial details, what was paid and when.", order: 40, fieldKeys: ["denialReason", "denialCode", "paidAmount", "paidDate", "utr"] },
  { id: "internal", title: "Internal notes", order: 50, fieldKeys: ["cf_internal_note"] },
];

/** When a system field has no stored value, these derive one from the case (so stage gating sees real data). */
const FALLBACKS: Record<string, (c: ClaimCase) => unknown> = {
  claimType: (c) => c.claimType ?? (CLINICS.find((x) => x.id === c.clinicId)?.country === "India" ? "Cashless" : ""),
  diagnosisCodes: (c) => (c.codes ?? []).filter((x) => x.type === "Diagnosis").map((x) => x.code).join(", "),
  procedureCodes: (c) => (c.codes ?? []).filter((x) => x.type === "Procedure").map((x) => x.code).join(", "),
  dateOfService: (c) => isoDate(c.raisedAt),
  paidAmount: (c) => (c.decision && c.decision.approved > 0 && c.settledAt ? c.decision.approved : undefined),
  paidDate: (c) => (c.settledAt ? isoDate(c.settledAt) : undefined),
};

/* ============================================================================================
 * Persistence + store
 * ========================================================================================== */

export const REGISTRY_EVENT = "rcm-registry-updated";
const FIELD_KEY = "rcm_ma_field_registry_v1";
const SECTION_KEY = "rcm_ma_section_registry_v1";
const PREFS_KEY = "rcm_ma_layout_prefs_v1";
const VALUES_KEY = "rcm_ma_field_values_v2";
const STAGE_REQ_KEY = "rcm_ma_stage_required_v1";
const LEGACY_SCHEMA_KEY = "rcm_ma_fields_v1";
const LEGACY_VALUES_KEY = "rcm_ma_field_values_v1";
const MIGRATED_KEY = "rcm_ma_registry_migrated_v1";

interface FieldStore { custom: FieldDef[]; overrides: Record<string, Partial<FieldDef>> }
interface SectionOverride { fieldKeys?: string[]; order?: number; collapsedByDefault?: boolean }
interface CustomSection { id: string; title: string; description?: string; fieldKeys: string[]; order: number; collapsedByDefault: boolean }
interface SectionStore { custom: CustomSection[]; overrides: Record<string, SectionOverride> }
export interface UserLayoutPrefs {
  /** sectionId -> collapsed (overrides section.collapsedByDefault). */
  collapsed: Record<string, boolean>;
  /** sectionId -> field keys this user hid in that section. */
  hiddenFields: Record<string, string[]>;
  /** Columns of the field grid (1-12). Default 2. */
  columns?: number;
}
type PrefsStore = Record<string, UserLayoutPrefs>;
type ValuesStore = Record<string, Record<string, unknown>>;

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full in the demo */
  }
};

const emptyFieldStore = (): FieldStore => ({ custom: [], overrides: {} });
const emptySectionStore = (): SectionStore => ({ custom: [], overrides: {} });

let fieldStore: FieldStore = emptyFieldStore();
let sectionStore: SectionStore = emptySectionStore();
let prefsStore: PrefsStore = {};
let valuesStore: ValuesStore = {};

let fieldsSnap: FieldDef[] = [];
let sectionsSnap: SectionDef[] = [];
let fieldMap = new Map<string, FieldDef>();

const subs = new Set<() => void>();
const subscribe = (l: () => void) => (subs.add(l), () => subs.delete(l));
const notify = () => subs.forEach((s) => s());

function rebuild() {
  const sysFields = SYSTEM_FIELDS.map((f) => {
    const o = fieldStore.overrides[f.key];
    return o ? ({ ...f, ...o, id: f.id, key: f.key, inputType: f.inputType, source: f.source, systemBinding: f.systemBinding, module: f.module, createdAt: f.createdAt, config: { ...f.config, ...(o.config ?? {}) } } as FieldDef) : f;
  });
  fieldsSnap = [...sysFields, ...fieldStore.custom];
  fieldMap = new Map(fieldsSnap.map((f) => [f.key, f]));
  const known = (keys: string[]) => keys.filter((k) => fieldMap.has(k));
  const sys: SectionDef[] = SYS_SECTION_DEFS.map((s) => {
    const o = sectionStore.overrides[s.id] ?? {};
    return { id: s.id, module: "claim", title: s.title, description: s.description, fieldKeys: known(o.fieldKeys ?? s.fieldKeys), source: "system", order: o.order ?? s.order, collapsedByDefault: o.collapsedByDefault ?? false };
  });
  const cus: SectionDef[] = sectionStore.custom.map((s) => ({ ...s, module: "claim", source: "custom", fieldKeys: known(s.fieldKeys) }));
  sectionsSnap = [...sys, ...cus].sort((a, b) => a.order - b.order);
}

function sanitizeFieldStore(raw: unknown): FieldStore {
  const r = (raw ?? {}) as Partial<FieldStore>;
  return {
    custom: Array.isArray(r.custom) ? r.custom.filter((f) => f && typeof f.key === "string").map((f) => normalizeDef(f as Partial<FieldDef>, f as FieldDef)) : [],
    overrides: r.overrides && typeof r.overrides === "object" ? r.overrides : {},
  };
}
function sanitizeSectionStore(raw: unknown): SectionStore {
  const r = (raw ?? {}) as Partial<SectionStore>;
  return {
    custom: Array.isArray(r.custom) ? r.custom.filter((s) => s && typeof s.id === "string").map((s) => ({ ...s, fieldKeys: Array.isArray(s.fieldKeys) ? s.fieldKeys : [], collapsedByDefault: !!s.collapsedByDefault })) : [],
    overrides: r.overrides && typeof r.overrides === "object" ? r.overrides : {},
  };
}

function loadAll() {
  fieldStore = sanitizeFieldStore(read(FIELD_KEY, null));
  sectionStore = sanitizeSectionStore(read(SECTION_KEY, null));
  prefsStore = read<PrefsStore>(PREFS_KEY, {});
  valuesStore = read<ValuesStore>(VALUES_KEY, {});
  rebuild();
}

type Kind = "fields" | "sections" | "prefs" | "values" | "reset";
function commit(kind: Kind) {
  if (kind === "fields" || kind === "reset") write(FIELD_KEY, fieldStore);
  if (kind === "sections" || kind === "reset") write(SECTION_KEY, sectionStore);
  if (kind === "prefs" || kind === "reset") write(PREFS_KEY, prefsStore);
  if (kind === "values" || kind === "reset") write(VALUES_KEY, valuesStore);
  rebuild();
  notify();
  try {
    window.dispatchEvent(new CustomEvent(REGISTRY_EVENT, { detail: { kind } }));
  } catch {
    /* no window */
  }
}

/* ---------- one-time migration of rcm_ma_fields_v1 / rcm_ma_field_values_v1 ---------- */

const LEGACY_TYPE: Record<string, InputType> = { text: "text", textarea: "paragraph", number: "number", currency: "money", date: "date", select: "list", multiselect: "multiselect", checkbox: "yes_no" };
const LEGACY_DEFAULT_SECTIONS = new Set(["patient", "claim", "payerPreauth", "internal"]);

function migrateLegacy() {
  try {
    if (localStorage.getItem(MIGRATED_KEY)) return;
    localStorage.setItem(MIGRATED_KEY, "1");
    const oldSchema = read<any[] | null>(LEGACY_SCHEMA_KEY, null);
    const oldValues = read<ValuesStore>(LEGACY_VALUES_KEY, {});
    const idToKey: Record<string, string> = {};
    const defById = new Map<string, FieldDef>();
    const hiddenMe: Record<string, string[]> = {};
    if (Array.isArray(oldSchema)) {
      const taken = new Set(SYSTEM_FIELDS.map((f) => f.key.toLowerCase()));
      let order = 100;
      for (const s of oldSchema) {
        if (!s || !Array.isArray(s.fields)) continue;
        const isDefault = LEGACY_DEFAULT_SECTIONS.has(s.id);
        const keys: string[] = [];
        for (const f of s.fields) {
          if (!f || typeof f.id !== "string") continue;
          if (f.builtin || f.id === "cf_internal_note") {
            if (f.hidden && f.builtin) (hiddenMe[s.id] ??= []).push(f.id);
            continue;
          }
          let key = slugKey(String(f.label ?? ""));
          let n = 2;
          const base = key;
          while (taken.has(key.toLowerCase())) key = `${base}_${n++}`;
          taken.add(key.toLowerCase());
          const def = normalizeDef({ label: String(f.label ?? key), inputType: LEGACY_TYPE[f.type] ?? "text", options: Array.isArray(f.options) ? f.options : undefined, required: !!f.required, key, id: `fld_${f.id}` });
          fieldStore.custom.push(def);
          idToKey[f.id] = key;
          defById.set(key, def);
          keys.push(key);
          if (f.hidden) (hiddenMe[s.id] ??= []).push(key);
        }
        if (isDefault) {
          if (keys.length) {
            const base = SYS_SECTION_DEFS.find((d) => d.id === s.id)?.fieldKeys ?? [];
            sectionStore.overrides[s.id] = { ...(sectionStore.overrides[s.id] ?? {}), fieldKeys: [...base, ...keys] };
          }
        } else {
          sectionStore.custom.push({ id: String(s.id), title: String(s.title ?? "New section"), fieldKeys: keys, order: (order += 10), collapsedByDefault: false });
        }
      }
    }
    for (const [caseId, rec] of Object.entries(oldValues)) {
      if (!rec || typeof rec !== "object") continue;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rec)) {
        if (k.startsWith("bi_")) continue;
        const nk = idToKey[k] ?? k;
        out[nk] = defById.get(nk)?.inputType === "yes_no" && typeof v === "boolean" ? (v ? "Yes" : "No") : v;
      }
      if (Object.keys(out).length) valuesStore[caseId] = out;
    }
    if (Object.keys(hiddenMe).length) prefsStore.me = { collapsed: {}, hiddenFields: hiddenMe };
    write(FIELD_KEY, fieldStore);
    write(SECTION_KEY, sectionStore);
    write(PREFS_KEY, prefsStore);
    write(VALUES_KEY, valuesStore);
  } catch {
    /* never block the app on migration */
  }
}

/* ============================================================================================
 * Helpers: keys, ids, dates, defaults
 * ========================================================================================== */

export function slugKey(label: string): string {
  let s = label.toLowerCase().trim().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  if (!s) s = "field";
  if (/^\d/.test(s)) s = `f_${s}`;
  return s;
}

/** Slug of `label` made unique against every field key (system and custom, case-insensitive). */
export function uniqueKey(label: string, exceptKey?: string): string {
  const taken = new Set(fieldsSnap.map((f) => f.key.toLowerCase()));
  if (exceptKey) taken.delete(exceptKey.toLowerCase());
  const base = slugKey(label);
  let key = base;
  let n = 2;
  while (taken.has(key.toLowerCase())) key = `${base}_${n++}`;
  return key;
}

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (t: number) => new Date(t).toISOString().slice(0, 10);
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localDateTime = (d: Date) => `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const isDynamicDate = (v: unknown): v is string => typeof v === "string" && /^today([+-]\d+)?$/.test(v);

/** Concrete default for a field. date/datetime: "today", "today+7", "today-3" are resolved against `now`. */
export function resolveDefaultValue(def: FieldDef, now: Date = new Date()): unknown {
  const d = def.defaultValue;
  if (d === undefined || d === null || d === "") return undefined;
  if ((def.inputType === "date" || def.inputType === "datetime") && isDynamicDate(d)) {
    const off = Number(d.slice(5)) || 0;
    const t = new Date(now);
    t.setDate(t.getDate() + off);
    return def.inputType === "date" ? localDate(t) : localDateTime(t);
  }
  return Array.isArray(d) ? [...d] : d;
}

/** key -> default for every field that has one (skips fields bound to the case). Use when staging a new claim. */
export function getDefaultValues(now: Date = new Date()): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fieldsSnap) {
    if (f.systemBinding) continue;
    const v = resolveDefaultValue(f, now);
    if (v !== undefined) out[f.key] = v;
  }
  return out;
}

/** MA semantics (lib/processFieldValidation.ts): undefined, null, "", "—", "-", [], {} are empty. 0 and false are not. */
export function isFieldValueEmpty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") {
    const t = v.trim();
    return t === "" || t === "—" || t === "-";
  }
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v as object).length === 0;
  return false;
}

/** Fill in defaults and drop junk. `base` is the existing def when updating. */
function normalizeDef(input: Partial<FieldDef> & { label?: string; inputType?: InputType }, base?: FieldDef): FieldDef {
  const inputType = (input.inputType ?? base?.inputType ?? "text") as InputType;
  const cfg: FieldConfig = { ...(base?.config ?? {}), ...(input.config ?? {}) };
  if (cfg.maxLength !== undefined) cfg.maxLength = cfg.maxLength > 0 ? Math.floor(cfg.maxLength) : undefined;
  if (inputType === "money" && !cfg.currency) cfg.currency = "INR";
  if (inputType === "rating" && ![3, 5, 10].includes(cfg.ratingMax as number)) cfg.ratingMax = 5;
  const merged = { ...base, ...input } as FieldDef;
  const isList = inputType === "list" || inputType === "multiselect";
  const options = isList ? Array.from(new Set((merged.options ?? []).map((o) => String(o).trim()).filter(Boolean))) : undefined;
  return {
    id: merged.id ?? uid("fld"),
    module: "claim",
    key: merged.key ?? slugKey(merged.label ?? "field"),
    label: String(merged.label ?? "").trim(),
    inputType,
    required: !!merged.required,
    requiredStages: Array.isArray(merged.requiredStages) ? Array.from(new Set(merged.requiredStages.map(String))) : [],
    placeholder: merged.placeholder || undefined,
    tooltip: merged.tooltip || undefined,
    helpText: merged.helpText || undefined,
    defaultValue: merged.defaultValue === "" ? undefined : merged.defaultValue,
    options,
    allowAddOptions: isList ? !!merged.allowAddOptions : undefined,
    config: cfg,
    source: merged.source ?? "custom",
    systemBinding: merged.systemBinding,
    readOnly: merged.readOnly || undefined,
    visibility: merged.visibility === "all" || Array.isArray(merged.visibility) ? merged.visibility : "all",
    createdAt: merged.createdAt ?? Date.now(),
  };
}

/* ============================================================================================
 * Read API
 * ========================================================================================== */

/** Non-hook reads (use inside handlers / stores). */
export const getFields = (): FieldDef[] => fieldsSnap;
export const getSections = (): SectionDef[] => sectionsSnap;
/** `ref` may be the field key or its id. */
export const getFieldByKey = (ref: string): FieldDef | undefined => fieldMap.get(ref) ?? fieldsSnap.find((f) => f.id === ref);
export const getSectionById = (id: string): SectionDef | undefined => sectionsSnap.find((s) => s.id === id);
export const getSectionOfField = (key: string): SectionDef | undefined => sectionsSnap.find((s) => s.fieldKeys.includes(key));
/** Fields that are in no section (candidates for the "Select Fields" modal). */
export const getUnplacedFields = (): FieldDef[] => {
  const placed = new Set(sectionsSnap.flatMap((s) => s.fieldKeys));
  return fieldsSnap.filter((f) => !placed.has(f.key));
};

/** All fields: system (with overrides applied) first, then custom in creation order. */
export const useFields = (): FieldDef[] => useSyncExternalStore(subscribe, () => fieldsSnap);
/** All sections sorted by `order`. */
export const useSections = (): SectionDef[] => useSyncExternalStore(subscribe, () => sectionsSnap);
export const useField = (key: string | undefined): FieldDef | undefined => {
  useFields();
  return key ? getFieldByKey(key) : undefined;
};
/** Both lists plus a key lookup, one subscription. */
export function useRegistry() {
  const fields = useFields();
  const sections = useSections();
  return useMemo(() => ({ fields, sections, byKey: new Map(fields.map((f) => [f.key, f] as const)) }), [fields, sections]);
}

export const isFieldVisibleToRole = (def: FieldDef, roleId: string): boolean => def.visibility === "all" || def.visibility.includes(roleId) || roleId === "lead";

/* ============================================================================================
 * Field write API
 * ========================================================================================== */

export type NewFieldInput = Partial<Omit<FieldDef, "id" | "module" | "source" | "createdAt" | "systemBinding">> & { label: string; inputType: InputType };

/** Draft validation with MA's messages. Returns the first problem or null. Call before createField/updateField to show it inline. */
export function validateFieldDefinition(d: Partial<FieldDef> & { label?: string }): string | null {
  if (!d.label || !d.label.trim()) return "Field name is required";
  const { min, max } = d.config ?? {};
  if (min !== undefined && max !== undefined && min > max) return "Min Value cannot be greater than Max Value";
  const dv = d.defaultValue;
  if ((d.inputType === "number" || d.inputType === "money") && typeof dv === "number") {
    if (min !== undefined && dv < min) return `Default value (${dv}) cannot be less than Min Value (${min})`;
    if (max !== undefined && dv > max) return `Default value (${dv}) cannot exceed Max Value (${max})`;
  }
  return null;
}

/**
 * Creates a custom field (global for all claims). The key is auto-slugged from the label, made unique, and never changes.
 * `opts.sectionId` also places it in that section. Returns the new FieldDef, or null when the draft is invalid
 * (see validateFieldDefinition).
 */
export function createField(input: NewFieldInput, opts: { sectionId?: string } = {}): FieldDef | null {
  if (validateFieldDefinition(input)) return null;
  const key = uniqueKey(input.label);
  const def = normalizeDef({ ...input, key, id: uid("fld"), source: "custom", createdAt: Date.now() });
  fieldStore = { ...fieldStore, custom: [...fieldStore.custom, def] };
  commit("fields");
  if (opts.sectionId) addFieldToSection(opts.sectionId, key);
  return def;
}

const SYSTEM_EDITABLE: (keyof FieldDef)[] = ["label", "required", "requiredStages", "placeholder", "tooltip", "helpText", "defaultValue", "visibility", "options", "allowAddOptions"];
const CUSTOM_LOCKED: (keyof FieldDef)[] = ["id", "key", "module", "source", "createdAt", "systemBinding"];

/**
 * Edit a field by key (or id). Custom fields: everything except id/key/module/source/createdAt/systemBinding.
 * System fields: only label, required, requiredStages, placeholder, tooltip, helpText, defaultValue, visibility, options,
 * allowAddOptions (stored as an override; use resetFieldOverrides to revert). `config` may be given partially (merged).
 * Returns false if the field does not exist or the result would be invalid (empty label, min > max).
 */
export function updateField(ref: string, patch: Partial<FieldDef>): boolean {
  const cur = getFieldByKey(ref);
  if (!cur) return false;
  const next: Partial<FieldDef> = {};
  for (const [k, v] of Object.entries(patch) as [keyof FieldDef, unknown][]) {
    if (cur.source === "system" ? SYSTEM_EDITABLE.includes(k) || k === "config" : !CUSTOM_LOCKED.includes(k)) (next as Record<string, unknown>)[k] = v;
  }
  if (cur.source === "system" && next.config) delete next.config; // system config is fixed
  if (validateFieldDefinition({ ...cur, ...next })) return false;
  if (cur.source === "system") {
    fieldStore = { ...fieldStore, overrides: { ...fieldStore.overrides, [cur.key]: { ...(fieldStore.overrides[cur.key] ?? {}), ...next } } };
  } else {
    const merged = normalizeDef(next, cur);
    fieldStore = { ...fieldStore, custom: fieldStore.custom.map((f) => (f.key === cur.key ? merged : f)) };
  }
  commit("fields");
  return true;
}

/** Drops the override of a system field (back to the built-in label/required/stages). */
export function resetFieldOverrides(ref: string): boolean {
  const cur = getFieldByKey(ref);
  if (!cur || cur.source !== "system" || !fieldStore.overrides[cur.key]) return false;
  const { [cur.key]: _drop, ...rest } = fieldStore.overrides;
  void _drop;
  fieldStore = { ...fieldStore, overrides: rest };
  commit("fields");
  return true;
}

/** Copy of a field as a new custom field ("X (copy)", new unique key), placed next to the original. Returns the copy. */
export function duplicateField(ref: string): FieldDef | null {
  const cur = getFieldByKey(ref);
  if (!cur) return null;
  const copy = createField({ ...cur, label: `${cur.label} (copy)`, readOnly: false });
  if (!copy) return null;
  const sec = getSectionOfField(cur.key);
  if (sec) addFieldToSection(sec.id, copy.key, sec.fieldKeys.indexOf(cur.key) + 1);
  return copy;
}

/**
 * Deletes a custom field: removed from the registry, stripped from EVERY section, its stored values on all claims
 * are purged. System fields cannot be deleted (returns false).
 */
export function deleteField(ref: string): boolean {
  const cur = getFieldByKey(ref);
  if (!cur || cur.source !== "custom") return false;
  fieldStore = { ...fieldStore, custom: fieldStore.custom.filter((f) => f.key !== cur.key) };
  sectionStore = {
    custom: sectionStore.custom.map((s) => ({ ...s, fieldKeys: s.fieldKeys.filter((k) => k !== cur.key) })),
    overrides: Object.fromEntries(Object.entries(sectionStore.overrides).map(([id, o]) => [id, o.fieldKeys ? { ...o, fieldKeys: o.fieldKeys.filter((k) => k !== cur.key) } : o])),
  };
  const nextVals: ValuesStore = {};
  for (const [cid, rec] of Object.entries(valuesStore)) {
    if (cur.key in rec) {
      const { [cur.key]: _d, ...r } = rec;
      void _d;
      nextVals[cid] = r;
    } else nextVals[cid] = rec;
  }
  valuesStore = nextVals;
  prefsStore = Object.fromEntries(Object.entries(prefsStore).map(([u, p]) => [u, { ...p, hiddenFields: Object.fromEntries(Object.entries(p.hiddenFields).map(([s, ks]) => [s, ks.filter((k) => k !== cur.key)])) }]));
  commit("reset");
  return true;
}

/**
 * "Add options if not available": appends an option to a list/multiselect field (custom or system) and persists it.
 * Returns false when the field is not a list, option is empty or already there.
 */
export function addFieldOption(ref: string, option: string): boolean {
  const cur = getFieldByKey(ref);
  const o = option.trim();
  if (!cur || !o || (cur.inputType !== "list" && cur.inputType !== "multiselect")) return false;
  if ((cur.options ?? []).some((x) => x.toLowerCase() === o.toLowerCase())) return false;
  return updateField(cur.key, { options: [...(cur.options ?? []), o] });
}

/* ============================================================================================
 * Section write API
 * ========================================================================================== */

function setSectionKeys(sectionId: string, keys: string[]) {
  const cs = sectionStore.custom.find((s) => s.id === sectionId);
  if (cs) sectionStore = { ...sectionStore, custom: sectionStore.custom.map((s) => (s.id === sectionId ? { ...s, fieldKeys: keys } : s)) };
  else sectionStore = { ...sectionStore, overrides: { ...sectionStore.overrides, [sectionId]: { ...(sectionStore.overrides[sectionId] ?? {}), fieldKeys: keys } } };
}

/** Removes keys from every section (a field lives in one section at a time). Works on the stores, call rebuild via commit after. */
function stripKeys(keys: string[]) {
  const set = new Set(keys);
  for (const s of sectionsSnap) if (s.fieldKeys.some((k) => set.has(k))) setSectionKeys(s.id, s.fieldKeys.filter((k) => !set.has(k)));
  rebuild();
}

/** Creates a custom section at the end. Returns null when the title is empty ("Section name is required."). */
export function createSection(input: { title: string; description?: string; fieldKeys?: string[]; collapsedByDefault?: boolean }): SectionDef | null {
  const title = input.title.trim();
  if (!title) return null;
  const keys = Array.from(new Set((input.fieldKeys ?? []).filter((k) => fieldMap.has(k))));
  if (keys.length) stripKeys(keys);
  const order = Math.max(0, ...sectionsSnap.map((s) => s.order)) + 10;
  const s: CustomSection = { id: uid("sec"), title, description: input.description?.trim() || undefined, fieldKeys: keys, order, collapsedByDefault: !!input.collapsedByDefault };
  sectionStore = { ...sectionStore, custom: [...sectionStore.custom, s] };
  commit("sections");
  return getSectionById(s.id) ?? null;
}

/**
 * Custom sections: title, description, collapsedByDefault, fieldKeys, order.
 * System sections are immutable: title/description are ignored and the call returns false; collapsedByDefault and
 * order are still applied (they are layout, not identity).
 * Returns false if the section does not exist, the title would be empty, or an immutable property was ignored.
 */
export function updateSection(id: string, patch: Partial<Pick<SectionDef, "title" | "description" | "collapsedByDefault" | "fieldKeys" | "order">>): boolean {
  const cur = getSectionById(id);
  if (!cur) return false;
  if (cur.source === "system") {
    const ov: SectionOverride = { ...(sectionStore.overrides[id] ?? {}) };
    if (patch.collapsedByDefault !== undefined) ov.collapsedByDefault = patch.collapsedByDefault;
    if (patch.order !== undefined) ov.order = patch.order;
    if (patch.fieldKeys) ov.fieldKeys = patch.fieldKeys.filter((k) => fieldMap.has(k));
    sectionStore = { ...sectionStore, overrides: { ...sectionStore.overrides, [id]: ov } };
    commit("sections");
    return patch.title === undefined && patch.description === undefined;
  }
  if (patch.title !== undefined && !patch.title.trim()) return false;
  sectionStore = {
    ...sectionStore,
    custom: sectionStore.custom.map((s) =>
      s.id !== id
        ? s
        : {
            ...s,
            ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
            ...(patch.description !== undefined ? { description: patch.description.trim() || undefined } : {}),
            ...(patch.collapsedByDefault !== undefined ? { collapsedByDefault: patch.collapsedByDefault } : {}),
            ...(patch.order !== undefined ? { order: patch.order } : {}),
            ...(patch.fieldKeys ? { fieldKeys: patch.fieldKeys.filter((k) => fieldMap.has(k)) } : {}),
          },
    ),
  };
  commit("sections");
  return true;
}

/** Deletes a custom section. Its fields stay in the registry (they become unplaced). System sections: returns false. */
export function deleteSection(id: string): boolean {
  if (!sectionStore.custom.some((s) => s.id === id)) return false;
  sectionStore = { ...sectionStore, custom: sectionStore.custom.filter((s) => s.id !== id) };
  prefsStore = Object.fromEntries(Object.entries(prefsStore).map(([u, p]) => [u, { collapsed: Object.fromEntries(Object.entries(p.collapsed).filter(([s]) => s !== id)), hiddenFields: Object.fromEntries(Object.entries(p.hiddenFields).filter(([s]) => s !== id)), columns: p.columns }]));
  commit("reset");
  return true;
}

/**
 * Puts a field in a section (any section, system or custom), at `index` (default end). A field lives in one section at a
 * time, so if it is in another section it is moved. Use this for "Select Fields", cross-section drag and "Add Field".
 */
export function addFieldToSection(sectionId: string, key: string, index?: number): boolean {
  const sec = getSectionById(sectionId);
  const f = getFieldByKey(key);
  if (!sec || !f) return false;
  stripKeys([f.key]);
  const keys = (getSectionById(sectionId)?.fieldKeys ?? []).slice();
  const at = index === undefined ? keys.length : Math.max(0, Math.min(index, keys.length));
  keys.splice(at, 0, f.key);
  setSectionKeys(sectionId, keys);
  commit("sections");
  return true;
}

/** Removes a field from a section only (the field itself stays in the registry). */
export function removeFieldFromSection(sectionId: string, key: string): boolean {
  const sec = getSectionById(sectionId);
  if (!sec || !sec.fieldKeys.includes(key)) return false;
  setSectionKeys(sectionId, sec.fieldKeys.filter((k) => k !== key));
  commit("sections");
  return true;
}

/** New order of the keys of one section. Unknown keys are ignored; keys you omit are appended in their old order. */
export function reorderSectionFields(sectionId: string, keys: string[]): boolean {
  const sec = getSectionById(sectionId);
  if (!sec) return false;
  const cur = new Set(sec.fieldKeys);
  const ordered = keys.filter((k, i) => cur.has(k) && keys.indexOf(k) === i);
  setSectionKeys(sectionId, [...ordered, ...sec.fieldKeys.filter((k) => !ordered.includes(k))]);
  commit("sections");
  return true;
}

/** New order of all sections (ids; omitted ones keep their relative order after the listed ones). */
export function reorderSections(ids: string[]): boolean {
  const known = new Set(sectionsSnap.map((s) => s.id));
  const ordered = ids.filter((id, i) => known.has(id) && ids.indexOf(id) === i);
  const full = [...ordered, ...sectionsSnap.map((s) => s.id).filter((id) => !ordered.includes(id))];
  full.forEach((id, i) => {
    const order = (i + 1) * 10;
    if (sectionStore.custom.some((s) => s.id === id)) sectionStore = { ...sectionStore, custom: sectionStore.custom.map((s) => (s.id === id ? { ...s, order } : s)) };
    else sectionStore = { ...sectionStore, overrides: { ...sectionStore.overrides, [id]: { ...(sectionStore.overrides[id] ?? {}), order } } };
  });
  commit("sections");
  return true;
}

/* ============================================================================================
 * Per-user layout overlay
 * ========================================================================================== */

const EMPTY_PREFS: UserLayoutPrefs = { collapsed: {}, hiddenFields: {} };
const prefsOf = (userId: string) => prefsStore[userId] ?? EMPTY_PREFS;
const setPrefs = (userId: string, p: UserLayoutPrefs) => {
  prefsStore = { ...prefsStore, [userId]: p };
  commit("prefs");
};

export function setSectionCollapsed(sectionId: string, collapsed: boolean, userId = "me") {
  const p = prefsOf(userId);
  setPrefs(userId, { ...p, collapsed: { ...p.collapsed, [sectionId]: collapsed } });
}
/** Hide / show a field in one section for this user only ("Hide" in the field menu). */
export function setFieldHidden(sectionId: string, key: string, hidden: boolean, userId = "me") {
  const p = prefsOf(userId);
  const cur = p.hiddenFields[sectionId] ?? [];
  const next = hidden ? Array.from(new Set([...cur, key])) : cur.filter((k) => k !== key);
  setPrefs(userId, { ...p, hiddenFields: { ...p.hiddenFields, [sectionId]: next } });
}
export function setLayoutColumns(columns: number, userId = "me") {
  setPrefs(userId, { ...prefsOf(userId), columns: Math.max(1, Math.min(12, Math.round(columns) || 2)) });
}
/** "Reset to default" in Customize Layout. */
export function resetLayoutPrefs(userId = "me") {
  const { [userId]: _d, ...rest } = prefsStore;
  void _d;
  prefsStore = rest;
  commit("prefs");
}

export interface LayoutPrefsApi {
  prefs: UserLayoutPrefs;
  columns: number;
  isCollapsed: (s: Pick<SectionDef, "id" | "collapsedByDefault">) => boolean;
  isHidden: (sectionId: string, key: string) => boolean;
  /** The section's field keys minus the ones this user hid. */
  visibleKeys: (s: SectionDef) => string[];
  setCollapsed: (sectionId: string, collapsed: boolean) => void;
  setFieldHidden: (sectionId: string, key: string, hidden: boolean) => void;
  setColumns: (n: number) => void;
  reset: () => void;
}

/** Per-user layout overlay (collapsed sections, hidden fields, columns). Default user id "me". */
export function useLayoutPrefs(userId = "me"): LayoutPrefsApi {
  const prefs = useSyncExternalStore(subscribe, () => prefsOf(userId));
  return useMemo<LayoutPrefsApi>(
    () => ({
      prefs,
      columns: prefs.columns ?? 2,
      isCollapsed: (s) => prefs.collapsed[s.id] ?? s.collapsedByDefault,
      isHidden: (sid, key) => (prefs.hiddenFields[sid] ?? []).includes(key),
      visibleKeys: (s) => s.fieldKeys.filter((k) => !(prefs.hiddenFields[s.id] ?? []).includes(k)),
      setCollapsed: (sid, c) => setSectionCollapsed(sid, c, userId),
      setFieldHidden: (sid, k, h) => setFieldHidden(sid, k, h, userId),
      setColumns: (n) => setLayoutColumns(n, userId),
      reset: () => resetLayoutPrefs(userId),
    }),
    [prefs, userId],
  );
}

/* ============================================================================================
 * Values
 * ========================================================================================== */

const EMPTY_VALUES: Record<string, unknown> = {};

/** Stored values for one claim, by field key (custom fields and system fields without a binding). */
export const useFieldValues = (caseId: string | undefined): Record<string, unknown> =>
  useSyncExternalStore(subscribe, () => (caseId ? valuesStore[caseId] : undefined)) ?? EMPTY_VALUES;

export const getStoredValues = (caseId: string): Record<string, unknown> => valuesStore[caseId] ?? EMPTY_VALUES;

/** Writes a value into the values store. `undefined` removes it. For bound system fields use bindingPatch + updateCase instead. */
export function setFieldValue(caseId: string, key: string, value: unknown) {
  const rec = { ...(valuesStore[caseId] ?? {}) };
  if (value === undefined) delete rec[key];
  else rec[key] = value;
  valuesStore = { ...valuesStore, [caseId]: rec };
  commit("values");
}

/** Several values at once (one event). */
export function setFieldValues(caseId: string, values: Record<string, unknown>) {
  const rec = { ...(valuesStore[caseId] ?? {}), ...values };
  for (const k of Object.keys(rec)) if (rec[k] === undefined) delete rec[k];
  valuesStore = { ...valuesStore, [caseId]: rec };
  commit("values");
}

const readPath = (obj: unknown, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);

/** Current value of a field for a claim: system bindings come from the case, everything else from the values store. */
export function getFieldValue(c: ClaimCase, key: string): unknown {
  const def = fieldMap.get(key);
  if (def?.systemBinding) {
    const v = readPath(c, def.systemBinding);
    if (def.systemBinding === "raisedAt" && typeof v === "number") return isoDate(v);
    return v;
  }
  const stored = valuesStore[c.id]?.[key];
  if (!isFieldValueEmpty(stored)) return stored;
  const fb = FALLBACKS[key];
  return fb ? fb(c) : stored;
}

/** Is this field stored on the ClaimCase (true) or in the values store (false)? */
export const isBoundField = (def: FieldDef) => !!def.systemBinding;

const BINDING_DEFAULTS: Record<string, Record<string, unknown>> = {
  preauth: { ref: "", approved: 0 },
  submission: { channel: "", ref: "", at: 0 },
  decision: { approved: 0, firstPass: true, daysToSettle: 0 },
};

/**
 * For a system field with a systemBinding: the partial ClaimCase to pass to updateCase(case.id, patch) so the case
 * is changed (e.g. preauth.ref -> { preauth: {...existing, ref} }). Returns null for fields without a binding
 * (then use setFieldValue). Coerces numbers (money/number), assignedTo "" -> null, raisedAt date -> timestamp.
 */
export function bindingPatch(c: ClaimCase, key: string, value: unknown): Partial<ClaimCase> | null {
  const def = fieldMap.get(key);
  if (!def?.systemBinding) return null;
  const [top, sub] = def.systemBinding.split(".");
  const coerce = (v: unknown): unknown => {
    if (def.inputType === "money" || def.inputType === "number") return v === "" || v === null || v === undefined ? 0 : Number(v) || 0;
    if (def.systemBinding === "assignedTo") return v ? String(v) : null;
    if (def.systemBinding === "raisedAt") return Date.parse(String(v)) || c.raisedAt;
    return v === undefined || v === null ? "" : String(v);
  };
  if (!sub) return { [top]: coerce(value) } as Partial<ClaimCase>;
  const existing = ((c as unknown as Record<string, unknown>)[top] ?? {}) as Record<string, unknown>;
  const base = { ...(BINDING_DEFAULTS[top] ?? {}), ...existing };
  if (top === "submission" && !base.at) base.at = Date.now();
  return { [top]: { ...base, [sub]: coerce(value) } } as Partial<ClaimCase>;
}

/** Readable text for a value (read-only views, tables, the Required Fields modal summary). */
export function formatFieldValue(def: FieldDef, value: unknown, currency?: string): string {
  if (isFieldValueEmpty(value)) return "—";
  switch (def.inputType) {
    case "money": {
      const cur = currency ?? def.config.currency ?? "INR";
      const n = Number(value);
      return `${CURRENCY_SYMBOL[cur] ?? cur}${Number.isFinite(n) ? n.toLocaleString(cur === "INR" ? "en-IN" : "en-US") : String(value)}`;
    }
    case "yes_no":
      return value === true || String(value).toLowerCase() === "yes" ? "Yes" : "No";
    case "rating":
      return `${value}/${def.config.ratingMax ?? 5}`;
    case "multiselect":
      return Array.isArray(value) ? value.join(", ") : String(value);
    case "user":
      return STAFF.find((s) => s.id === value)?.name ?? String(value);
    case "payer":
      return PAYERS.find((p) => p.id === value)?.name ?? String(value);
    case "clinic":
      return CLINICS.find((c) => c.id === value)?.name ?? String(value);
    case "file":
      return Array.isArray(value) ? value.map((f) => (f as { name?: string })?.name ?? String(f)).join(", ") : String(value);
    default:
      return String(value);
  }
}

/* ============================================================================================
 * Validation + stage gating
 * ========================================================================================== */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TEL_RE = /^\+?[\d\s().-]{7,20}$/;
const URL_RE = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i;

/**
 * Validates one value against its definition. Returns an error message or null.
 * Required: `${label} is required.` (pass { checkRequired: false } for plain saves, since MA gates required on stage
 * change, not on save). Also: number/money min/max, rating range, maxLength, email/tel/link formats.
 */
export function validateField(def: FieldDef, value: unknown, opts: { checkRequired?: boolean } = {}): string | null {
  if (isFieldValueEmpty(value)) return opts.checkRequired !== false && def.required ? `${def.label} is required.` : null;
  const s = String(value);
  const { min, max, maxLength } = def.config;
  switch (def.inputType) {
    case "number":
    case "money": {
      const n = Number(value);
      if (!Number.isFinite(n)) return `${def.label} must be a number.`;
      if (min !== undefined && n < min) return `Value must be at least ${min} (Current: ${n})`;
      if (max !== undefined && n > max) return `Value must be at most ${max} (Current: ${n})`;
      return null;
    }
    case "rating": {
      const n = Number(value);
      const top = def.config.ratingMax ?? 5;
      return Number.isFinite(n) && n >= 1 && n <= top ? null : `Rating must be between 1 and ${top}.`;
    }
    case "email":
      if (!EMAIL_RE.test(s.trim())) return "Enter a valid email address.";
      break;
    case "tel":
      if (!TEL_RE.test(s.trim()) || s.replace(/\D/g, "").length < 7 || s.replace(/\D/g, "").length > 15) return "Enter a valid phone number.";
      break;
    case "link":
      if (!URL_RE.test(s.trim())) return "Enter a valid link (https://...).";
      break;
    default:
      break;
  }
  if (maxLength !== undefined && s.length > maxLength) return `Maximum ${maxLength} characters (currently ${s.length}).`;
  return null;
}

/** Is `def` required when a claim moves to `stageId`? MA rule: required AND (no requiredStages OR "all" OR stage listed). */
export function isFieldRequiredForStage(def: FieldDef, stageId: string): boolean {
  if (!def.required) return false;
  return def.requiredStages.length === 0 || def.requiredStages.includes("all") || def.requiredStages.includes(stageId);
}

/** Defensive read of `rcm_ma_stage_required_v1`: { [stageId]: fieldKey[] } (also accepts [{stage|stageId, fields|fieldKeys}]). */
function readStageRequired(): Record<string, string[]> {
  const raw = read<unknown>(STAGE_REQ_KEY, null);
  const out: Record<string, string[]> = {};
  const add = (stage: unknown, keys: unknown) => {
    if (typeof stage === "string" && Array.isArray(keys)) out[stage] = [...(out[stage] ?? []), ...keys.filter((k): k is string => typeof k === "string")];
  };
  if (Array.isArray(raw)) {
    for (const r of raw) if (r && typeof r === "object") add((r as any).stage ?? (r as any).stageId, (r as any).fields ?? (r as any).fieldKeys ?? (r as any).keys);
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) add(k, v);
  }
  return out;
}

/**
 * Fields still empty that must be filled before the claim can enter `stageId`: FieldDef.required/requiredStages plus
 * the per-stage list in localStorage `rcm_ma_stage_required_v1`. Empty means can move. Show them in the
 * "Required Fields Needed" modal; read-only bound fields are included (the UI decides how to explain them).
 * `pending` lets the modal pass values typed but not yet saved.
 */
export function getMissingRequiredFields(c: ClaimCase, stageId: string, pending: Record<string, unknown> = {}): FieldDef[] {
  const listed = new Set(readStageRequired()[stageId] ?? []);
  return fieldsSnap.filter((f) => {
    if (!(isFieldRequiredForStage(f, stageId) || listed.has(f.key))) return false;
    const v = f.key in pending ? pending[f.key] : getFieldValue(c, f.key);
    return isFieldValueEmpty(v);
  });
}

/* ============================================================================================
 * Reset + sync
 * ========================================================================================== */

/** Back to the built-in sections and fields: drops custom fields/sections, overrides and all users' layout prefs. Values stay (custom ones become orphaned; use resetFieldValues too for a full demo reset). */
export function resetRegistry() {
  fieldStore = emptyFieldStore();
  sectionStore = emptySectionStore();
  prefsStore = {};
  commit("reset");
}

/** Clears all stored custom values for all claims. */
export function resetFieldValues() {
  valuesStore = {};
  commit("values");
}

/** Full demo reset: registry, layout prefs, values and the legacy v1 keys. */
export function resetAllFieldData() {
  fieldStore = emptyFieldStore();
  sectionStore = emptySectionStore();
  prefsStore = {};
  valuesStore = {};
  try {
    localStorage.removeItem(LEGACY_SCHEMA_KEY);
    localStorage.removeItem(LEGACY_VALUES_KEY);
  } catch {
    /* ignore */
  }
  commit("reset");
}

loadAll();
migrateLegacy();
// migrateLegacy may have appended to the stores: refresh snapshots.
rebuild();

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === null || [FIELD_KEY, SECTION_KEY, PREFS_KEY, VALUES_KEY].includes(e.key)) {
      loadAll();
      notify();
    }
  });
}
