import type { ClaimCase } from "./types";
import { itemByKey } from "./checklist";
import { REQUIRED_FIELD_LABELS, getRequired } from "./pipeline";
import { getFieldValue as registryValue, getFields as registryFields, isFieldRequiredForStage } from "./registry";

/**
 * claimFields.ts: reading and writing claim field values by key, and required-field checks for stage moves.
 *
 *   getFieldValue(case, key)          value of a field: `case.fieldValues[key]` first, else derived from the case
 *                                     (policyNo, service, amount, eligibility, preauthRef, submissionRef, denialReason,
 *                                      paidAmount, paidDate, codes, payerClaimNo ...)
 *   isEmptyValue(v)                   undefined, null, "", "-", "—", [], {} (and 0 for amount-like numbers via isEmptyFor)
 *   getMissingRequired(case, stage)   MissingField[] needed to enter `stage` (pipeline.getRequired minus what is filled)
 *   fieldApplies(case, key)           e.g. preauthRef only applies to India cashless claims
 *   applyFieldValues(case, values)    returns the case with values stored in `fieldValues` and mirrored onto core
 *                                     properties (policyNo, service, amount, preauth, submission, note, decision, settledAt)
 *
 * Field keys are plain strings so the field registry (src/data/registry.ts) can add its own; unknown keys just live in `fieldValues`.
 */
export interface MissingField {
  key: string;
  label: string;
}

const DASHES = new Set(["", "-", "—"]);

/** MA's empty semantics: undefined, null, "", "-", "—", [] and {}. */
export function isEmptyValue(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") return DASHES.has(v.trim());
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v as object).length === 0;
  return false;
}

const MONEY_KEYS = new Set(["amount", "paidAmount"]);

/** Like isEmptyValue, but a money field of 0 counts as empty. */
export const isEmptyFor = (key: string, v: unknown) => isEmptyValue(v) || (MONEY_KEYS.has(key) && Number(v) === 0);

/** Does the field make sense for this claim? Unlisted keys always apply. */
export function fieldApplies(c: ClaimCase, key: string): boolean {
  if (key === "preauthRef") return !c.claimType || c.claimType === "Cashless" ? isIndia(c) : false;
  return true;
}
const isIndia = (c: ClaimCase) => c.clinicId !== "westside";

export function getFieldValue(c: ClaimCase, key: string): unknown {
  const bag = c.fieldValues?.[key];
  if (!isEmptyValue(bag)) return bag;
  switch (key) {
    case "policyNo":
      return c.policyNo;
    case "service":
      return c.service;
    case "amount":
      return c.amount;
    case "patient":
      return c.patient;
    case "doctor":
      return c.doctor;
    case "eligibility":
      return itemByKey(c.checklist, "elig")?.done ? "verified" : undefined;
    case "preauthRef":
      return c.preauth?.ref;
    case "submissionRef":
      return c.submission?.ref;
    case "payerClaimNo":
      return c.submission?.ref;
    case "denialReason":
      return c.decision && c.decision.approved === 0 ? c.note : undefined;
    case "paidAmount":
      return c.settledAt ? c.decision?.approved : undefined;
    case "paidDate":
      return c.settledAt ? new Date(c.settledAt).toISOString().slice(0, 10) : undefined;
    case "codes":
      return c.codes?.length ? c.codes : undefined;
    default:
      return registryValue(c, key) ?? bag;
  }
}

/** Required fields (for the target stage) that this claim does not have yet. */
export function getMissingRequired(c: ClaimCase, targetStage: string, extra?: Record<string, unknown>): MissingField[] {
  const keys = new Set(getRequired(targetStage));
  for (const f of registryFields()) if (isFieldRequiredForStage(f, targetStage)) keys.add(f.key);
  const labels = new Map(registryFields().map((f) => [f.key, f.label]));
  return [...keys]
    .filter((k) => fieldApplies(c, k))
    .filter((k) => isEmptyFor(k, extra && k in extra ? extra[k] : getFieldValue(c, k)))
    .map((key) => ({ key, label: labels.get(key) ?? REQUIRED_FIELD_LABELS[key] ?? key }));
}

const num = (v: unknown) => Number(String(v ?? "").replace(/,/g, "")) || 0;
const text = (v: unknown) => String(v ?? "").trim();

/** Store field values on the case (in `fieldValues`) and mirror known keys onto the case's own properties. */
export function applyFieldValues(c0: ClaimCase, values: Record<string, unknown>, now = Date.now()): ClaimCase {
  let c: ClaimCase = { ...c0, fieldValues: { ...(c0.fieldValues ?? {}) } };
  for (const [k, v] of Object.entries(values)) {
    c.fieldValues![k] = v;
    switch (k) {
      case "policyNo":
        c = { ...c, policyNo: text(v) };
        break;
      case "service":
        c = { ...c, service: text(v) };
        break;
      case "amount":
        if (num(v) > 0) c = { ...c, amount: num(v) };
        break;
      case "preauthRef":
        c = { ...c, preauth: { ref: text(v), approved: c.preauth?.approved ?? c.amount } };
        break;
      case "submissionRef":
        c = { ...c, submission: { channel: c.submission?.channel ?? "Manual", ref: text(v), at: c.submission?.at ?? now } };
        break;
      case "denialReason":
        c = { ...c, note: text(v) };
        break;
      case "paidAmount":
        c = { ...c, decision: { firstPass: !c.hadQuery, daysToSettle: 0, ...(c.decision ?? {}), approved: num(v) } };
        break;
      case "paidDate": {
        const t = Date.parse(text(v));
        if (!Number.isNaN(t)) c = { ...c, settledAt: t };
        break;
      }
    }
  }
  return c;
}
