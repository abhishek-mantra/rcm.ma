import type { Ball, ClaimCase, CaseEvent } from "./types";
import { STANDARD_CHECKLIST, readinessOf } from "./checklist";
import { PAYERS } from "./refdata";
import { getSettings } from "./settings";

/** What MA sends when a clinic raises a claim. */
export interface RaisePayload {
  externalId: string;
  claimNumber: string;
  clinicName: string;
  country: "India" | "US";
  patient: string;
  doctor: string;
  service: string;
  payerName: string;
  policyNo: string;
  amount: number;
  raisedAt: number;
  /** Which documents and details the clinic already has on the claim. */
  has: { policy: boolean; card: boolean; note: boolean; bill: boolean; codes: boolean; discharge: boolean; reports: boolean; kyc: boolean };
  codes: { type: "Diagnosis" | "Procedure"; code: string; label: string }[];
  billLines: { label: string; amount: number }[];
  preauthRef?: string;
}

const HAS_KEY: Record<string, keyof RaisePayload["has"]> = {
  "Patient ID & policy number": "policy",
  "Insurance card photo": "card",
  "Signed clinical note": "note",
  "Itemized bill": "bill",
  "Diagnosis & procedure codes": "codes",
  "Discharge summary": "discharge",
  "Investigation reports": "reports",
  "KYC copy": "kyc",
};

export function payerFor(name: string, country: RaisePayload["country"]) {
  const n = name.toLowerCase();
  const list = PAYERS.filter((p) => p.country === country);
  return list.find((p) => n.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(n.split(" ")[0])) ?? list[0];
}

export function caseFromRaise(p: RaisePayload, now: number): ClaimCase {
  const checklist = STANDARD_CHECKLIST.map((i) => ({ ...i, done: HAS_KEY[i.label] ? p.has[HAS_KEY[i.label]] : false }));
  const events: CaseEvent[] = [
    { id: `${p.externalId}-0`, at: p.raisedAt, actor: "Clinic", kind: "clinic", text: `${p.clinicName} raised the claim from MA (${p.claimNumber})` },
    { id: `${p.externalId}-1`, at: now, actor: "System", kind: "system", text: `Readiness check: ${checklist.filter((i) => i.done).length} of ${checklist.length} items complete` },
  ];
  return {
    id: `RQ-${p.claimNumber.replace(/\D/g, "").slice(-5)}`,
    externalId: p.externalId,
    clinicId: p.country === "India" ? "eye-mantra" : "westside",
    patient: p.patient,
    doctor: p.doctor,
    service: p.service,
    payerId: payerFor(p.payerName, p.country).id,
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
    codes: p.codes,
    billLines: p.billLines,
    preauth: p.preauthRef ? { ref: p.preauthRef, approved: p.amount } : undefined,
  };
}
