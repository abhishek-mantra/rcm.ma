import { useMemo } from "react";
import {
  createField,
  createSection,
  deleteField,
  deleteSection,
  getSectionById,
  getSections,
  getFieldByKey,
  reorderSections,
  resetAllFieldData,
  resetRegistry,
  setFieldHidden,
  setFieldValue,
  updateField as updateRegistryField,
  updateSection,
  useFieldValues,
  useLayoutPrefs,
  useSections,
  useFields,
  type FieldDef,
  type InputType,
} from "./registry";

/**
 * LEGACY SHIM. The real implementation is src/data/registry.ts (see registry.README.md).
 * This keeps the old `useSchema/addSection/addField/...` imports compiling until the UI agents migrate.
 * Field "id" in this shim is the registry field key; values are stored by key in rcm_ma_field_values_v2.
 */
export type FieldType = "text" | "number" | "date" | "select" | "multiselect" | "textarea" | "checkbox" | "currency";

export interface CustomField {
  id: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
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

const TO_INPUT: Record<FieldType, InputType> = { text: "text", textarea: "paragraph", number: "number", currency: "money", date: "date", select: "list", multiselect: "multiselect", checkbox: "yes_no" };
const FROM_INPUT: Record<InputType, FieldType> = {
  text: "text", paragraph: "textarea", email: "text", tel: "text", number: "number", money: "currency", date: "date", datetime: "date",
  yes_no: "checkbox", rating: "number", link: "text", list: "select", multiselect: "multiselect", user: "text", payer: "text", clinic: "text", file: "text",
};

export const useSchema = (): CustomSection[] => {
  const sections = useSections();
  const fields = useFields();
  const { prefs } = useLayoutPrefs();
  return useMemo(() => {
    const byKey = new Map(fields.map((f) => [f.key, f] as const));
    return sections.map((s) => ({
      id: s.id,
      title: s.title,
      builtin: s.source === "system" ? true : undefined,
      fields: s.fieldKeys
        .map((k) => byKey.get(k))
        .filter((f): f is FieldDef => !!f)
        .map<CustomField>((f) => ({
          id: f.key,
          label: f.label,
          type: FROM_INPUT[f.inputType],
          options: f.options,
          required: f.required,
          builtin: f.source === "system" ? true : undefined,
          hidden: (prefs.hiddenFields[s.id] ?? []).includes(f.key) || undefined,
        })),
    }));
  }, [sections, fields, prefs]);
};

export const useCustomValues = (caseId: string | undefined) => useFieldValues(caseId);
export const setCustomValue = setFieldValue;

export const addSection = (title: string): string => createSection({ title: title.trim() || "New section" })?.id ?? "";
export const renameSection = (id: string, title: string) => void updateSection(id, { title });
export const removeSection = (id: string) => void deleteSection(id);
export function moveSection(id: string, dir: -1 | 1) {
  const ids = getSections().map((x) => x.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  reorderSections(ids);
}

export function addField(sectionId: string, f: Omit<CustomField, "id">): string {
  const def = createField({ label: f.label, inputType: TO_INPUT[f.type] ?? "text", options: f.options, required: !!f.required }, { sectionId: getSectionById(sectionId) ? sectionId : undefined });
  return def?.key ?? "";
}
export function updateField(sectionId: string, fieldId: string, patch: Partial<CustomField>) {
  const cur = getFieldByKey(fieldId);
  if (!cur) return;
  const next: Partial<FieldDef> = {};
  if (patch.label !== undefined) next.label = patch.label;
  if (patch.required !== undefined) next.required = patch.required;
  if (patch.options !== undefined) next.options = patch.options;
  if (patch.type !== undefined && cur.source === "custom") next.inputType = TO_INPUT[patch.type];
  if (Object.keys(next).length) updateRegistryField(fieldId, next);
  if (patch.hidden !== undefined) setFieldHidden(sectionId, fieldId, patch.hidden);
}
export function removeField(_sectionId: string, fieldId: string) {
  deleteField(fieldId);
}
export const resetSchema = () => resetRegistry();
export const resetCustomFields = () => resetAllFieldData();

// kept so old code that imported it still compiles
export const DEFAULT_SCHEMA: CustomSection[] = [];
