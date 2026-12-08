import type { ChecklistItem, Readiness } from "./types";

/** The standard readiness checklist for a cashless claim. Per-payer checklists come later with the payer playbooks. */
export const STANDARD_CHECKLIST: Pick<ChecklistItem, "label" | "kind">[] = [
  { label: "Patient ID & policy number", kind: "check" },
  { label: "Insurance card photo", kind: "doc" },
  { label: "Eligibility verified", kind: "check" },
  { label: "Pre-auth number", kind: "check" },
  { label: "Signed clinical note", kind: "doc" },
  { label: "Diagnosis & procedure codes", kind: "check" },
  { label: "Itemized bill", kind: "doc" },
  { label: "Discharge summary", kind: "doc" },
  { label: "Investigation reports", kind: "doc" },
  { label: "KYC copy", kind: "doc" },
];

export function readinessOf(checklist: ChecklistItem[]): Readiness {
  const missing = checklist.filter((i) => !i.done).map((i) => i.label);
  return { done: checklist.length - missing.length, total: checklist.length, missing };
}
