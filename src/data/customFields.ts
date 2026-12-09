import { useSyncExternalStore } from "react";

/**
 * Sections and fields of the claim drawer, the way MantraAssist does it: a set of sections made of fields,
 * and the team lead can add or remove sections and fields (Sections & Fields page, and "+ Add Field" in the drawer).
 * Built-in sections show real case data (handled by the drawer); custom fields store their value per case here.
 */
export type FieldType = "text" | "number" | "date" | "select" | "multiselect" | "textarea" | "checkbox" | "currency";

export interface CustomField {
  id: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  /** Built-in fields are bound to case data and cannot be deleted, only hidden. */
  builtin?: boolean;
  hidden?: boolean;
}

export interface CustomSection {
  id: string;
  title: string;
  builtin?: boolean;
  fields: CustomField[];
}

export const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "textarea", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "currency", label: "Amount" },
  { value: "date", label: "Date" },
  { value: "select", label: "Dropdown" },
  { value: "multiselect", label: "Multi-select" },
  { value: "checkbox", label: "Yes / No" },
];

const SCHEMA_KEY = "rcm_ma_fields_v1";
const VALUES_KEY = "rcm_ma_field_values_v1";

/** Built-in sections. Their fields are rendered from case data by the drawer (keys below). */
export const DEFAULT_SCHEMA: CustomSection[] = [
  {
    id: "patient",
    title: "Patient & policy",
    builtin: true,
    fields: [
      { id: "patient", label: "Patient", type: "text", builtin: true },
      { id: "policyNo", label: "Policy / member no.", type: "text", builtin: true },
      { id: "payer", label: "Insurer / TPA", type: "text", builtin: true },
      { id: "clinic", label: "Clinic", type: "text", builtin: true },
      { id: "doctor", label: "Treating doctor", type: "text", builtin: true },
    ],
  },
  {
    id: "claim",
    title: "Claim details",
    builtin: true,
    fields: [
      { id: "service", label: "Service / procedure", type: "text", builtin: true },
      { id: "amount", label: "Amount claimed", type: "currency", builtin: true },
      { id: "claimType", label: "Claim type", type: "text", builtin: true },
      { id: "raisedAt", label: "Raised", type: "date", builtin: true },
      { id: "assignedTo", label: "Assigned to", type: "text", builtin: true },
    ],
  },
  {
    id: "payerPreauth",
    title: "Pre-auth & submission",
    builtin: true,
    fields: [
      { id: "preauthRef", label: "Pre-auth reference", type: "text", builtin: true },
      { id: "preauthApproved", label: "Pre-auth approved amount", type: "currency", builtin: true },
      { id: "submissionChannel", label: "Submitted via", type: "text", builtin: true },
      { id: "submissionRef", label: "Submission reference", type: "text", builtin: true },
    ],
  },
  {
    id: "internal",
    title: "Internal notes",
    fields: [{ id: "cf_internal_note", label: "Team note", type: "textarea" }],
  },
];

const load = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full in the demo */
  }
};

let schema: CustomSection[] = load(SCHEMA_KEY, DEFAULT_SCHEMA);
let values: Record<string, Record<string, unknown>> = load(VALUES_KEY, {});
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());
const subscribe = (l: () => void) => (subs.add(l), () => subs.delete(l));
const setSchema = (s: CustomSection[]) => { schema = s; save(SCHEMA_KEY, s); emit(); };

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;

export const useSchema = () => useSyncExternalStore(subscribe, () => schema);
export const useCustomValues = (caseId: string | undefined) =>
  useSyncExternalStore(subscribe, () => (caseId ? values[caseId] : undefined)) ?? EMPTY;
const EMPTY: Record<string, unknown> = {};

export function addSection(title: string): string {
  const id = uid("sec");
  setSchema([...schema, { id, title: title.trim() || "New section", fields: [] }]);
  return id;
}
export const renameSection = (id: string, title: string) => setSchema(schema.map((s) => (s.id === id ? { ...s, title } : s)));
export const removeSection = (id: string) => setSchema(schema.filter((s) => s.id !== id || s.builtin));
export function moveSection(id: string, dir: -1 | 1) {
  const i = schema.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= schema.length) return;
  const next = [...schema];
  [next[i], next[j]] = [next[j], next[i]];
  setSchema(next);
}
export function addField(sectionId: string, f: Omit<CustomField, "id">): string {
  const id = uid("cf");
  setSchema(schema.map((s) => (s.id === sectionId ? { ...s, fields: [...s.fields, { ...f, id }] } : s)));
  return id;
}
export const updateField = (sectionId: string, fieldId: string, patch: Partial<CustomField>) =>
  setSchema(schema.map((s) => (s.id === sectionId ? { ...s, fields: s.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)) } : s)));
export const removeField = (sectionId: string, fieldId: string) =>
  setSchema(schema.map((s) => (s.id === sectionId ? { ...s, fields: s.fields.filter((f) => f.id !== fieldId || f.builtin) } : s)));
export const resetSchema = () => setSchema(DEFAULT_SCHEMA);

export function setCustomValue(caseId: string, fieldId: string, v: unknown) {
  values = { ...values, [caseId]: { ...(values[caseId] ?? {}), [fieldId]: v } };
  save(VALUES_KEY, values);
  emit();
}
export function resetCustomFields() {
  schema = DEFAULT_SCHEMA;
  values = {};
  localStorage.removeItem(SCHEMA_KEY);
  localStorage.removeItem(VALUES_KEY);
  emit();
}
