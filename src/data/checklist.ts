import type { ChecklistItem, ClaimCase, ClaimType, Country, DocKind, Readiness } from "./types";
import { clinicById } from "./refdata";
import { payerNeedsPriorAuth } from "./playbooks";

/* ---------- Profiles: the checklist depends on the country and, in India, the claim type ---------- */

export type ProfileKey = "india_cashless" | "india_reimbursement" | "us";

export const PROFILE_NAME: Record<ProfileKey, string> = {
  india_cashless: "India · Cashless",
  india_reimbursement: "India · Reimbursement",
  us: "US",
};

export const profileKeyOf = (country: Country, claimType?: ClaimType): ProfileKey =>
  country === "US" ? "us" : claimType === "Reimbursement" ? "india_reimbursement" : "india_cashless";

/** The profile a case follows, from its clinic's country and its claim type. */
export const profileOf = (c: Pick<ClaimCase, "clinicId" | "claimType">): ProfileKey => profileKeyOf(clinicById(c.clinicId).country, c.claimType);

export const profileName = (c: Pick<ClaimCase, "clinicId" | "claimType">) => PROFILE_NAME[profileOf(c)];

export interface ChecklistInput {
  country: Country;
  claimType?: ClaimType;
  service?: string;
  /** US: the payer's playbook says prior authorization is required. */
  payerPriorAuth?: boolean;
  /** US: a secondary claim, so the primary payer's EOB is asked for. */
  secondary?: boolean;
}

const SURGICAL = /surgery|cataract|iol|implant|vitrectomy|lasik/i;
const INPATIENT = /in-?patient|admission|admitted|admit|hospital stay|overnight/i;

const check = (key: string, label: string, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({ key, label, kind: "check", done: false, ...extra });
const doc = (docKind: DocKind, label: string, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({ key: docKind, docKind, label, kind: "doc", done: false, ...extra });

/** The readiness checklist (checks and documents) for a claim, built from region, claim type and service. All items start not done. */
export function checklistFor(i: ChecklistInput): ChecklistItem[] {
  const service = i.service ?? "";
  if (i.country === "US") {
    return [
      check("policy", "Patient demographics & member / group ID"),
      doc("card", "Insurance card (front and back)"),
      doc("kyc", "Photo ID"),
      doc("consent", "Signed assignment of benefits & HIPAA consent"),
      check("elig", "Eligibility verified (270/271)"),
      ...(i.payerPriorAuth ? [check("preauth", "Prior authorization number")] : []),
      doc("prescription", "Signed encounter / clinical note"),
      check("codes", "ICD-10 & CPT codes"),
      check("superbill", "Superbill (CPT / ICD-10)", { generated: true }),
      doc("referral", "Referral or prior auth (if payer requires)", { optional: true }),
      ...(INPATIENT.test(service) ? [doc("discharge", "Discharge summary")] : []),
      doc("reports", "Supporting reports", { optional: true }),
      ...(i.secondary ? [doc("eob", "Primary payer EOB (secondary claims only)", { optional: true })] : []),
    ];
  }
  if (i.claimType === "Reimbursement") {
    return [
      check("policy", "Patient ID & policy number"),
      doc("card", "Health e-card / TPA card"),
      doc("kyc", "Photo ID (Aadhaar / PAN / passport)"),
      check("elig", "Eligibility verified"),
      doc("claim_form", "Signed claim form"),
      doc("prescription", "Doctor's prescription / treatment note"),
      check("codes", "Diagnosis (ICD-10) & procedure codes"),
      doc("reports", "Investigation reports"),
      doc("discharge", "Discharge summary"),
      doc("bill", "Original bills and payment receipts"),
      doc("cheque", "Cancelled cheque / bank details for payout"),
    ];
  }
  return [
    check("policy", "Patient ID & policy number"),
    doc("card", "Health e-card / TPA card"),
    doc("kyc", "Photo ID (Aadhaar / PAN / passport)"),
    check("elig", "Eligibility verified"),
    check("preauth", "Pre-auth approval number"),
    doc("prescription", "Doctor's admission advice / treatment note"),
    check("codes", "Diagnosis (ICD-10) & package codes"),
    doc("reports", "Investigation reports (OCT, labs, scans)"),
    doc("preauth_form", "Pre-auth request form, signed & stamped"),
    ...(SURGICAL.test(service) ? [doc("implant", "Implant / IOL invoice and sticker")] : []),
    doc("discharge", "Discharge summary"),
    doc("bill", "Final itemised bill"),
  ];
}

/** The checklist for a case, from its clinic, claim type, service and payer. */
export const checklistForCase = (c: Pick<ClaimCase, "clinicId" | "claimType" | "service" | "payerId" | "secondary">): ChecklistItem[] =>
  checklistFor({ country: clinicById(c.clinicId).country, claimType: c.claimType, service: c.service, payerPriorAuth: payerNeedsPriorAuth(c.payerId), secondary: c.secondary });

/* ---------- Reading a checklist ---------- */

/** Readiness counts required items only; optional ones may be shown but never count. */
export function readinessOf(checklist: ChecklistItem[]): Readiness {
  const req = checklist.filter((i) => !i.optional);
  const missing = req.filter((i) => !i.done).map((i) => i.label);
  return { done: req.length - missing.length, total: req.length, missing };
}

/** Old-style labels (before profiles) and the key each one stands for. */
const LEGACY_KEY: [RegExp, string][] = [
  [/^patient (id|demographics)/i, "policy"],
  [/insurance card photo/i, "card"],
  [/eligibility/i, "elig"],
  [/pre-?auth (approval )?number|prior authorization number/i, "preauth"],
  [/signed clinical note/i, "prescription"],
  [/^diagnosis|^icd-10/i, "codes"],
  [/^superbill/i, "superbill"],
  [/^itemi[sz]ed bill/i, "bill"],
  [/^discharge/i, "discharge"],
  [/^investigation reports/i, "reports"],
  [/^kyc/i, "kyc"],
];

/** The stable key of an item, also for items saved before keys existed. */
export function keyOf(i: ChecklistItem): string {
  if (i.key) return i.key;
  const hit = LEGACY_KEY.find(([re]) => re.test(i.label));
  if (hit) return hit[1];
  return i.kind === "doc" ? kindOfLabel(i.label) : i.label;
}

export const itemByKey = (checklist: ChecklistItem[], key: string) => checklist.find((i) => keyOf(i) === key);

/** Whether a check or document is done. An item the case's profile does not have counts as done (nothing to wait for). */
export const itemDone = (checklist: ChecklistItem[], key: string) => itemByKey(checklist, key)?.done ?? true;

/** The kind of document an item asks for, if it asks for one. */
export const docKindOf = (i: ChecklistItem): DocKind | undefined => (i.kind !== "doc" ? undefined : i.docKind ?? (keyOf(i) as DocKind));

/** The item a document of this kind completes. Old "other" documents completed the bill. */
export function itemForKind(checklist: ChecklistItem[], kind: DocKind): ChecklistItem | undefined {
  const hit = checklist.find((i) => i.kind === "doc" && docKindOf(i) === kind);
  return hit ?? (kind === "other" ? checklist.find((i) => i.kind === "doc" && docKindOf(i) === "bill") : undefined);
}

/** Document checklist items still not done (required ones; optional ones are listed apart). */
export const missingDocItems = (checklist: ChecklistItem[]) => checklist.filter((i) => i.kind === "doc" && !i.done && !i.optional);
export const optionalDocItems = (checklist: ChecklistItem[]) => checklist.filter((i) => i.kind === "doc" && !i.done && i.optional);

/** Cases saved before profiles get keys on their existing items (labels and progress stay as they were). Returns the same object if nothing to do. */
export function upgradeCase(c: ClaimCase): ClaimCase {
  if (c.checklist.every((i) => i.key)) return c;
  const checklist = c.checklist.map((i) => {
    if (i.key) return i;
    const key = keyOf(i);
    return i.kind === "doc" ? { ...i, key, docKind: key as DocKind } : { ...i, key };
  });
  return { ...c, checklist, readiness: readinessOf(checklist) };
}

/* ---------- Document kinds ---------- */

/** Short name of each kind, for chips and timeline lines. */
export const DOC_KIND_LABEL: Record<DocKind, string> = {
  card: "Insurance card",
  kyc: "Photo ID",
  prescription: "Clinical note",
  reports: "Reports",
  discharge: "Discharge summary",
  bill: "Bill",
  preauth_form: "Pre-auth form",
  claim_form: "Claim form",
  consent: "Consent / AOB",
  cheque: "Cancelled cheque",
  implant: "Implant invoice",
  referral: "Referral / prior auth",
  eob: "Primary payer EOB",
  other: "Other",
};

/** The default checklist label each kind completes (India cashless wording; US where only the US has it). Prefer labelForKind(case, kind). */
export const LABEL_BY_KIND: Record<DocKind, string> = {
  card: "Health e-card / TPA card",
  kyc: "Photo ID (Aadhaar / PAN / passport)",
  prescription: "Doctor's admission advice / treatment note",
  reports: "Investigation reports (OCT, labs, scans)",
  discharge: "Discharge summary",
  bill: "Final itemised bill",
  preauth_form: "Pre-auth request form, signed & stamped",
  claim_form: "Signed claim form",
  consent: "Signed assignment of benefits & HIPAA consent",
  cheque: "Cancelled cheque / bank details for payout",
  implant: "Implant / IOL invoice and sticker",
  referral: "Referral or prior auth (if payer requires)",
  eob: "Primary payer EOB (secondary claims only)",
  other: "Other",
};

/** The checklist label this case uses for a kind of document (US and India word them differently). */
export function labelForKind(c: Pick<ClaimCase, "checklist" | "clinicId" | "claimType">, kind: DocKind): string {
  const item = itemForKind(c.checklist, kind);
  if (item) return item.label;
  const own = checklistFor({ country: clinicById(c.clinicId).country, claimType: c.claimType, service: "surgery", payerPriorAuth: true, secondary: true }).find((i) => i.docKind === kind);
  return own?.label ?? LABEL_BY_KIND[kind];
}

/** Which kind of document a checklist label asks for. Anything unrecognised is "other". */
export function kindOfLabel(label: string): DocKind {
  const l = label.toLowerCase();
  if (l.includes("pre-auth request form") || l.includes("preauth form")) return "preauth_form";
  if (l.includes("claim form")) return "claim_form";
  if (l.includes("assignment of benefits") || l.includes("hipaa") || l.includes("consent")) return "consent";
  if (l.includes("cheque") || l.includes("check ") || l.includes("bank details")) return "cheque";
  if (l.includes("implant") || l.includes("iol")) return "implant";
  if (l.includes("referral")) return "referral";
  if (l.includes("eob") || l.includes("explanation of benefits")) return "eob";
  if (l.includes("discharge")) return "discharge";
  if (l.includes("bill") || l.includes("receipt") || l.includes("superbill")) return "bill";
  if (l.includes("card")) return "card";
  if (l.includes("kyc") || l.includes("photo id") || l.includes("aadhaar")) return "kyc";
  if (l.includes("prescription") || l.includes("clinical note") || l.includes("treatment note") || l.includes("encounter") || l.includes("admission advice") || l.includes("doctor")) return "prescription";
  if (l.includes("report") || l.includes("investigation")) return "reports";
  return "other";
}

/** Words in a clinic's reply or file name that point at each kind of document. */
export const KIND_HINTS: Record<DocKind, string[]> = {
  card: ["card"],
  kyc: ["kyc", "photo id", "aadhaar", "identity"],
  prescription: ["note", "prescription", "advice", "encounter"],
  reports: ["report", "investigation"],
  discharge: ["discharge"],
  bill: ["bill", "receipt"],
  preauth_form: ["pre-auth", "preauth", "request form"],
  claim_form: ["claim form"],
  consent: ["consent", "assignment", "hipaa"],
  cheque: ["cheque", "bank"],
  implant: ["implant", "iol", "sticker"],
  referral: ["referral"],
  eob: ["eob", "explanation of benefits"],
  other: [],
};
