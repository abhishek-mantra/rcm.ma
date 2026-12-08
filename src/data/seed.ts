import type { BillLine, CaseEvent, ClaimCase, ClaimType, CodeLine, StageKey } from "./types";
import { STAGE_BALL } from "./queues";
import { checklistFor, itemByKey, keyOf, readinessOf } from "./checklist";
import { payerNeedsPriorAuth } from "./playbooks";
import { clinicById, payerById } from "./refdata";
import { sampleDocsFor } from "./documents";
import { fmtMoney } from "../lib/format";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A case described in relative terms (ages in days, deadlines in hours from now). */
interface Raw {
  id: string;
  clinicId: string;
  patient: string;
  doctor: string;
  service: string;
  payerId: string;
  amount: number;
  stage: StageKey;
  assignedTo?: string;
  ageDays: number;
  /** Hours until the next action is due. Negative means already overdue. */
  dueInH?: number;
  /** India only. Missing means Cashless. */
  claimType?: ClaimType;
  /** Checklist item keys (see checklist.ts) that are not done yet, e.g. "elig", "preauth", "kyc", "bill". */
  missing?: string[];
  note?: string;
  approved?: number;
  firstPass?: boolean;
  daysToSettle?: number;
  patientOwes?: number;
  settledAgoDays?: number;
}

const EM = "eye-mantra";
const WE = "westside";

const RAW: Raw[] = [
  // ---------- Eye Mantra (India, INR) ----------
  { id: "EM-1051", clinicId: EM, patient: "Meera Pillai", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "star", amount: 52000, stage: "new", ageDays: 0, dueInH: 3, missing: ["discharge", "reports", "kyc"] },
  { id: "EM-1052", clinicId: EM, patient: "Karan Malhotra", doctor: "Dr. Iyer", service: "Intravitreal injection", payerId: "hdfc", claimType: "Reimbursement", amount: 38500, stage: "new", ageDays: 0, dueInH: 0.8, missing: ["bill", "cheque"] },
  { id: "EM-1049", clinicId: EM, patient: "Fatima Sheikh", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "mediassist", amount: 47000, stage: "to_verify", assignedTo: "priya", ageDays: 1, dueInH: -1.5, missing: ["elig", "preauth"] },
  { id: "EM-1050", clinicId: EM, patient: "Rohit Desai", doctor: "Dr. Kapoor", service: "Glaucoma surgery", payerId: "star", amount: 61000, stage: "to_verify", assignedTo: "sana", ageDays: 1, dueInH: 2, missing: ["elig", "preauth"] },
  { id: "EM-1048", clinicId: EM, patient: "Sunita Reddy", doctor: "Dr. Iyer", service: "Vitrectomy", payerId: "star", amount: 95000, stage: "preauth", assignedTo: "arjun", ageDays: 1, dueInH: -0.4, note: "Cashless: insurer should decide within 1 hour", missing: ["preauth", "reports", "kyc"] },
  { id: "EM-1047", clinicId: EM, patient: "Vikram Joshi", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "hdfc", amount: 44000, stage: "preauth", assignedTo: "arjun", ageDays: 0, dueInH: 0.5, missing: ["preauth", "reports"] },
  { id: "EM-1040", clinicId: EM, patient: "Anita Bose", doctor: "Dr. Kapoor", service: "Squint correction", payerId: "mediassist", amount: 36000, stage: "waiting_clinic", assignedTo: "priya", ageDays: 3, dueInH: 20, missing: ["discharge", "prescription"] },
  { id: "EM-1038", clinicId: EM, patient: "Harish Nambiar", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "star", amount: 51000, stage: "waiting_clinic", assignedTo: "sana", ageDays: 5, dueInH: -6, missing: ["kyc"], note: "ID proof does not match the policy details" },
  { id: "EM-1044", clinicId: EM, patient: "Lakshmi Menon", doctor: "Dr. Iyer", service: "Retina laser", payerId: "hdfc", claimType: "Reimbursement", amount: 29000, stage: "ready_to_submit", assignedTo: "priya", ageDays: 2, dueInH: 9 },
  { id: "EM-1045", clinicId: EM, patient: "Arun Prakash", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "mediassist", amount: 48500, stage: "ready_to_submit", ageDays: 2, dueInH: 20 },
  { id: "EM-1030", clinicId: EM, patient: "Deepa Kulkarni", doctor: "Dr. Kapoor", service: "Glaucoma surgery", payerId: "star", amount: 58000, stage: "with_payer", assignedTo: "arjun", ageDays: 9, dueInH: -4, note: "Submitted 9 days ago, past the 7-day turnaround" },
  { id: "EM-1033", clinicId: EM, patient: "Sanjay Gupta", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "hdfc", amount: 43000, stage: "with_payer", assignedTo: "priya", ageDays: 4, dueInH: 72 },
  { id: "EM-1025", clinicId: EM, patient: "Nisha Agarwal", doctor: "Dr. Iyer", service: "Vitrectomy", payerId: "mediassist", amount: 88000, stage: "payer_query", assignedTo: "arjun", ageDays: 12, dueInH: 5, note: "TPA asks for pre-op OCT report and diagnosis clarification" },
  { id: "EM-1012", clinicId: EM, patient: "Mohan Das", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "star", amount: 50000, stage: "rejected", assignedTo: "sana", ageDays: 34, dueInH: 14, note: "Pre-existing condition not disclosed (policy waiting period)", approved: 0, firstPass: false, daysToSettle: 15 },
  { id: "EM-1008", clinicId: EM, patient: "Pooja Bhatt", doctor: "Dr. Kapoor", service: "Intravitreal injection", payerId: "hdfc", claimType: "Reimbursement", amount: 40000, stage: "rejected", assignedTo: "priya", ageDays: 71, dueInH: -30, note: "Documents illegible, resubmission window closing", approved: 0, firstPass: false, daysToSettle: 12 },
  { id: "EM-1020", clinicId: EM, patient: "Ramesh Pillai", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "mediassist", amount: 46000, stage: "settlement", assignedTo: "sana", ageDays: 22, dueInH: 3, approved: 41200, firstPass: true, daysToSettle: 17, settledAgoDays: 1 },
  { id: "EM-1015", clinicId: EM, patient: "Kavita Rao", doctor: "Dr. Iyer", service: "Retina laser", payerId: "star", amount: 31000, stage: "patient_balance", assignedTo: "priya", ageDays: 40, dueInH: 30, approved: 28000, firstPass: true, daysToSettle: 13, patientOwes: 3000, settledAgoDays: 12 },
  { id: "EM-1001", clinicId: EM, patient: "Gopal Krishnan", doctor: "Dr. Rao", service: "Cataract surgery (phaco + IOL)", payerId: "hdfc", amount: 45000, stage: "closed", ageDays: 38, approved: 45000, firstPass: true, daysToSettle: 9, settledAgoDays: 24 },
  { id: "EM-1003", clinicId: EM, patient: "Shobha Iyer", doctor: "Dr. Kapoor", service: "Glaucoma surgery", payerId: "star", amount: 60000, stage: "closed", ageDays: 33, approved: 57500, firstPass: true, daysToSettle: 14, settledAgoDays: 10 },
  { id: "EM-1005", clinicId: EM, patient: "Dinesh Rao", doctor: "Dr. Iyer", service: "Vitrectomy", payerId: "mediassist", amount: 92000, stage: "closed", ageDays: 28, approved: 84000, firstPass: false, daysToSettle: 11, settledAgoDays: 6 },

  // ---------- Westside Eye Care (US, USD) ----------
  { id: "WE-2007", clinicId: WE, patient: "James Whitaker", doctor: "Dr. Collins", service: "Cataract surgery (66984)", payerId: "aetna", amount: 4200, stage: "new", ageDays: 0, dueInH: 3, missing: ["preauth"] },
  { id: "WE-2005", clinicId: WE, patient: "Linda Morales", doctor: "Dr. Patel", service: "Retina injection (67028)", payerId: "uhc", amount: 1850, stage: "to_verify", assignedTo: "sana", ageDays: 1, dueInH: 1.5, missing: ["elig", "preauth"] },
  { id: "WE-2003", clinicId: WE, patient: "Robert Chen", doctor: "Dr. Collins", service: "Cataract surgery (66984)", payerId: "aetna", amount: 4600, stage: "waiting_clinic", assignedTo: "priya", ageDays: 4, dueInH: 10, missing: ["prescription"] },
  { id: "WE-2002", clinicId: WE, patient: "Emily Foster", doctor: "Dr. Patel", service: "Glaucoma laser (65855)", payerId: "uhc", amount: 1350, stage: "ready_to_submit", assignedTo: "sana", ageDays: 2, dueInH: 6 },
  { id: "WE-1990", clinicId: WE, patient: "Carlos Rivera", doctor: "Dr. Collins", service: "Cataract surgery (66984)", payerId: "aetna", amount: 4300, stage: "with_payer", assignedTo: "arjun", ageDays: 24, dueInH: -2, note: "No status after 21 days" },
  { id: "WE-1985", clinicId: WE, patient: "Susan Park", doctor: "Dr. Patel", service: "Retina injection (67028)", payerId: "uhc", amount: 1900, stage: "rejected", assignedTo: "priya", ageDays: 48, dueInH: 8, note: "CO-16: missing information (rendering provider NPI)", approved: 0, firstPass: false, daysToSettle: 22 },
  { id: "WE-1970", clinicId: WE, patient: "Thomas Reed", doctor: "Dr. Collins", service: "Cataract surgery (66984)", payerId: "aetna", amount: 4400, stage: "payer_query", assignedTo: "arjun", ageDays: 28, dueInH: 14, note: "Payer requests visual acuity test notes" },
  { id: "WE-1950", clinicId: WE, patient: "Grace Kim", doctor: "Dr. Patel", service: "Glaucoma laser (65855)", payerId: "uhc", amount: 1400, stage: "patient_balance", assignedTo: "priya", ageDays: 93, dueInH: 2, approved: 1100, firstPass: false, daysToSettle: 41, patientOwes: 150, settledAgoDays: 45 },
  { id: "WE-1900", clinicId: WE, patient: "Helen Brooks", doctor: "Dr. Collins", service: "Cataract surgery (66984)", payerId: "aetna", amount: 4350, stage: "closed", ageDays: 52, approved: 3900, firstPass: true, daysToSettle: 18, settledAgoDays: 20 },
  { id: "WE-1905", clinicId: WE, patient: "Daniel Ortiz", doctor: "Dr. Patel", service: "Retina injection (67028)", payerId: "uhc", amount: 1800, stage: "closed", ageDays: 45, approved: 1650, firstPass: false, daysToSettle: 26, settledAgoDays: 8 },
];

const POLICY_PREFIX: Record<string, string> = { star: "SH", hdfc: "HE", mediassist: "MA", aetna: "AE", uhc: "UH" };

const digitsOf = (id: string) => parseInt(id.replace(/\D/g, ""), 10);

function diagnosisFor(service: string): CodeLine {
  const s = service.toLowerCase();
  if (s.includes("cataract")) return { type: "Diagnosis", code: "H25.9", label: "Age-related cataract, unspecified" };
  if (s.includes("glaucoma")) return { type: "Diagnosis", code: "H40.9", label: "Glaucoma, unspecified" };
  if (s.includes("vitrectomy")) return { type: "Diagnosis", code: "H43.1", label: "Vitreous haemorrhage" };
  if (s.includes("injection")) return { type: "Diagnosis", code: "H35.3", label: "Degeneration of macula and posterior pole" };
  if (s.includes("squint")) return { type: "Diagnosis", code: "H50.9", label: "Strabismus, unspecified" };
  return { type: "Diagnosis", code: "H35.9", label: "Retinal disorder, unspecified" };
}

function codesFor(service: string, country: string): CodeLine[] {
  const cpt = service.match(/\((\d{5})\)/);
  const label = service.replace(/\s*\(\d{5}\)/, "");
  return [
    diagnosisFor(service),
    cpt ? { type: "Procedure", code: cpt[1], label } : { type: "Procedure", code: country === "India" ? "Package" : "—", label },
  ];
}

function billFor(amount: number, inr: boolean): BillLine[] {
  const round = (n: number) => (inr ? Math.round(n / 10) * 10 : Math.round(n));
  const parts: [string, number][] = [
    ["Procedure / surgeon fee", 0.35],
    ["OT & facility charges", 0.3],
    ["Implant / consumables", 0.25],
  ];
  const lines = parts.map(([label, pct]) => ({ label, amount: round(amount * pct) }));
  lines.push({ label: "Medicines & other", amount: amount - lines.reduce((s, l) => s + l.amount, 0) });
  return lines;
}

const SUBMITTED: StageKey[] = ["with_payer", "payer_query", "rejected", "settlement", "patient_balance", "closed"];
const POST_CHECK: StageKey[] = ["to_verify", "preauth", "waiting_clinic", "ready_to_submit", ...SUBMITTED];

export function buildSeed(now: number): ClaimCase[] {
  return RAW.map((r) => {
    const clinic = clinicById(r.clinicId);
    const payer = payerById(r.payerId);
    const m = (n: number) => fmtMoney(n, clinic.currency);
    const num = digitsOf(r.id);
    const raisedAt = now - r.ageDays * DAY;
    const missing = r.missing ?? [];
    const claimType = clinic.country === "India" ? r.claimType ?? "Cashless" : undefined;
    // Each case gets the checklist for its region and claim type. Optional items stay open.
    const checklist = checklistFor({ country: clinic.country, claimType, service: r.service, payerPriorAuth: payerNeedsPriorAuth(r.payerId) }).map((i) => ({ ...i, done: !i.optional && !missing.includes(keyOf(i)) }));
    const preauthDone = !!itemByKey(checklist, "preauth")?.done;
    const eligDone = !!itemByKey(checklist, "elig")?.done;
    const readiness = readinessOf(checklist);
    const submitted = SUBMITTED.includes(r.stage);
    const submittedAt = Math.min(now - HOUR, raisedAt + Math.max(1, Math.round(r.ageDays * 0.25)) * DAY);
    const settledAt = r.settledAgoDays === undefined ? undefined : now - r.settledAgoDays * DAY;

    const events: CaseEvent[] = [];
    let n = 0;
    const log = (at: number, actor: string, kind: CaseEvent["kind"], text: string, payerComm = false) =>
      events.push({ id: `${r.id}-${n++}`, at, actor, kind, text, payerComm });

    if (eligDone) log(raisedAt - 2 * DAY, "Claims team", "team", `Eligibility verified with ${payer.name}`);
    if (preauthDone) log(raisedAt - DAY, "Payer", "payer", `Pre-auth approved, ref PA-${4000 + num}, ${m(r.amount)}`, true);
    log(raisedAt, "Clinic", "clinic", `${r.doctor}'s clinic raised the claim after the visit`);
    log(raisedAt + HOUR, "System", "system", `Readiness check: ${readiness.done} of ${readiness.total} items complete`);
    if (POST_CHECK.includes(r.stage)) log(raisedAt + 2 * HOUR, "Claims team", "team", "File checked and accepted");
    if (submitted) {
      log(submittedAt - HOUR, "Claims team", "team", `Claim pack built for ${payer.name}`);
      log(submittedAt, "Claims team", "team", `Submitted to ${payer.name} via Portal, ref SUB-${num + 7000}`, true);
    }
    if (r.stage === "payer_query" && r.note) log(now - DAY, "Payer", "payer", `Query: ${r.note}`, true);
    if (r.stage === "rejected" && r.note) log(now - 2 * DAY, "Payer", "payer", `Rejected: ${r.note}`, true);
    if (r.approved && settledAt) {
      log(settledAt, "Payer", "payer", `Approved ${m(r.approved)} of ${m(r.amount)}`, true);
      if (r.stage === "patient_balance" || r.stage === "closed") log(settledAt + HOUR, "Claims team", "team", `Insurer payment of ${m(r.approved)} logged`, true);
      if (r.stage === "closed") log(settledAt + 2 * HOUR, "Claims team", "team", "Case closed, fully reconciled");
    } else if (r.stage === "settlement" && r.approved) {
      log(now - DAY, "Payer", "payer", `Approved ${m(r.approved)} of ${m(r.amount)}`, true);
    }

    const c: ClaimCase = {
      id: r.id,
      documents: [],
      clinicId: r.clinicId,
      claimType,
      patient: r.patient,
      doctor: r.doctor,
      service: r.service,
      payerId: r.payerId,
      policyNo: `${POLICY_PREFIX[r.payerId]}-${(num * 7919) % 900000 + 100000}`,
      amount: r.amount,
      stage: r.stage,
      ball: STAGE_BALL[r.stage],
      assignedTo: r.assignedTo ?? null,
      raisedAt,
      dueAt: r.dueInH === undefined ? null : now + r.dueInH * HOUR,
      checklist,
      readiness,
      note: r.note,
      decision:
        r.approved === undefined
          ? undefined
          : { approved: r.approved, firstPass: r.firstPass ?? true, daysToSettle: r.daysToSettle ?? 0, patientOwes: r.patientOwes },
      settledAt,
      events: events.sort((a, b) => a.at - b.at),
      codes: codesFor(r.service, clinic.country),
      billLines: billFor(r.amount, clinic.currency === "INR"),
      preauth: preauthDone ? { ref: `PA-${4000 + num}`, approved: r.amount } : undefined,
      submission: submitted ? { channel: "Portal", ref: `SUB-${num + 7000}`, at: submittedAt } : undefined,
      packBuilt: submitted,
      hadQuery: r.stage === "payer_query" || r.firstPass === false,
    };
    c.documents = sampleDocsFor(c, raisedAt + HOUR / 2);
    return c;
  });
}
