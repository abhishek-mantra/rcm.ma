import type { Ball, BridgeDoc, CaseEvent, ChecklistItem, ClaimCase, ClaimType } from "./types";
import { addDocuments, normDoc } from "./documents";
import { checklistFor, keyOf, readinessOf, upgradeCase } from "./checklist";
import { payerNeedsPriorAuth } from "./playbooks";
import { PAYERS } from "./refdata";
import { getSettings } from "./settings";

/** What MA sends when a clinic raises a claim. */
export interface RaisePayload {
  externalId: string;
  claimNumber: string;
  clinicName: string;
  country: "India" | "US";
  /** India only. Missing means Cashless. */
  claimType?: ClaimType;
  patient: string;
  doctor: string;
  service: string;
  payerName: string;
  policyNo: string;
  amount: number;
  raisedAt: number;
  /** Which documents and details the clinic already has on the claim. */
  has: {
    policy: boolean;
    card: boolean;
    note: boolean;
    bill: boolean;
    codes: boolean;
    discharge: boolean;
    reports: boolean;
    kyc: boolean;
    prescription?: boolean;
    preauthForm?: boolean;
    claimForm?: boolean;
    consent?: boolean;
    cheque?: boolean;
    implant?: boolean;
    referral?: boolean;
    eob?: boolean;
  };
  /** Documents the clinic attached. MA re-sends the whole list when more are added, so these merge by id. */
  documents?: BridgeDoc[];
  codes: { type: "Diagnosis" | "Procedure"; code: string; label: string }[];
  billLines: { label: string; amount: number }[];
  preauthRef?: string;
}

/** Which flag on the raise says the clinic has the item with this key. Documents also arrive as files; flags cover "has it, did not attach it". */
const HAS_KEY: Record<string, keyof RaisePayload["has"]> = {
  policy: "policy",
  card: "card",
  prescription: "note",
  bill: "bill",
  codes: "codes",
  discharge: "discharge",
  reports: "reports",
  kyc: "kyc",
  preauth_form: "preauthForm",
  claim_form: "claimForm",
  consent: "consent",
  cheque: "cheque",
  implant: "implant",
  referral: "referral",
  eob: "eob",
};

export function payerFor(name: string, country: RaisePayload["country"]) {
  const n = name.toLowerCase();
  const list = PAYERS.filter((p) => p.country === country);
  return list.find((p) => n.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(n.split(" ")[0])) ?? list[0];
}

/** Whether the raise says the clinic has this checklist item, from its flags. */
const hasFlag = (p: RaisePayload, i: ChecklistItem) => {
  const key = keyOf(i);
  const h = p.has ?? ({} as RaisePayload["has"]);
  if (key === "superbill") return !!h.codes || (p.codes ?? []).length > 0;
  if (key === "preauth") return !!p.preauthRef;
  if (key === "prescription") return !!h.note || !!h.prescription;
  if (key === "bill") return !!h.bill;
  const k = HAS_KEY[key];
  return k ? !!h[k] : false;
};

const docsOf = (p: RaisePayload, now: number) => (p.documents ?? []).map((d) => normDoc(d, now)).filter((d): d is BridgeDoc => !!d);

/** The same claim raised again (MA re-sends it when the clinic adds documents): merge, never duplicate. */
export function mergeRaise(c: ClaimCase, p: RaisePayload, now: number): ClaimCase {
  let next = addDocuments(upgradeCase(c), docsOf(p, now), now);
  // Document items follow the documents themselves; flags only complete the detail checks.
  const flagged = next.checklist.filter((i) => !i.done && i.kind === "check" && keyOf(i) !== "preauth" && hasFlag(p, i));
  if (flagged.length) {
    const checklist = next.checklist.map((i) => (flagged.includes(i) ? { ...i, done: true } : i));
    next = { ...next, checklist, readiness: readinessOf(checklist) };
  }
  return next;
}

export function caseFromRaise(p: RaisePayload, now: number): ClaimCase {
  const payerId = payerFor(p.payerName, p.country).id;
  const claimType: ClaimType | undefined = p.country === "India" ? (p.claimType === "Reimbursement" ? "Reimbursement" : "Cashless") : undefined;
  const secondary = p.country === "US" && (!!p.has?.eob || (p.documents ?? []).some((d) => d?.kind === "eob"));
  const checklist = checklistFor({ country: p.country, claimType, service: p.service, payerPriorAuth: payerNeedsPriorAuth(payerId), secondary }).map((i) => ({ ...i, done: hasFlag(p, i) }));
  const events: CaseEvent[] = [{ id: `${p.externalId}-0`, at: p.raisedAt, actor: "Clinic", kind: "clinic", text: `${p.clinicName} raised the claim from MA (${p.claimNumber})` }];
  const base: ClaimCase = {
    id: `RQ-${p.claimNumber.replace(/\D/g, "").slice(-5)}`,
    externalId: p.externalId,
    clinicId: p.country === "India" ? "eye-mantra" : "westside",
    patient: p.patient,
    doctor: p.doctor,
    service: p.service,
    payerId,
    claimType,
    secondary: secondary || undefined,
    policyNo: p.policyNo,
    amount: p.amount,
    stage: "new",
    ball: "team" as Ball,
    assignedTo: null,
    raisedAt: p.raisedAt,
    dueAt: now + (getSettings().slaHours.new ?? 4) * 3_600_000,
    checklist,
    readiness: readinessOf(checklist),
    events,
    documents: [],
    codes: p.codes ?? [],
    billLines: p.billLines ?? [],
    preauth: p.preauthRef ? { ref: p.preauthRef, approved: p.amount } : undefined,
  };
  const docs = docsOf(p, now);
  const c = addDocuments(base, docs, now, false);
  if (docs.length) c.events = [...c.events, { id: `${p.externalId}-docs`, at: p.raisedAt, actor: "Clinic", kind: "clinic", text: `Clinic attached ${docs.length} document${docs.length === 1 ? "" : "s"}: ${docs.map((d) => d.name).join(", ")}` }];
  c.events = [...c.events, { id: `${p.externalId}-1`, at: now, actor: "System", kind: "system", text: `Readiness check: ${c.readiness.done} of ${c.readiness.total} items complete` }];
  return c;
}
