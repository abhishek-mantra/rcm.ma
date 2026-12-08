export type Currency = "INR" | "USD";
export type Country = "India" | "US";

/** Who the claim is waiting on right now. */
export type Ball = "team" | "clinic" | "payer" | "patient" | "none";

export type StageKey =
  | "new"
  | "to_verify"
  | "preauth"
  | "waiting_clinic"
  | "ready_to_submit"
  | "with_payer"
  | "payer_query"
  | "rejected"
  | "settlement"
  | "patient_balance"
  | "closed";

export interface Clinic {
  id: string;
  name: string;
  country: Country;
  currency: Currency;
}

export interface Payer {
  id: string;
  name: string;
  kind: "Insurer" | "TPA";
  country: Country;
  channel: string;
  tatDays: number;
}

export type StaffRole = "Claims executive" | "TPA coordinator" | "Team lead" | "Account manager";

export interface Staff {
  id: string;
  name: string;
  role: StaffRole;
}

export interface Readiness {
  done: number;
  total: number;
  missing: string[];
}

/** One item of the claim-readiness checklist. Documents come from the clinic; checks are done by the team. */
export interface ChecklistItem {
  label: string;
  done: boolean;
  kind: "doc" | "check";
}

/** Payer's decision, once there is one. */
export interface Decision {
  approved: number;
  firstPass: boolean;
  daysToSettle: number;
  patientOwes?: number;
}

export type EventKind = "clinic" | "team" | "payer" | "system";

export interface CaseEvent {
  id: string;
  at: number;
  actor: string;
  kind: EventKind;
  text: string;
  /** Shown on the Payer comms tab. */
  payerComm?: boolean;
}

export interface CodeLine {
  type: "Diagnosis" | "Procedure";
  code: string;
  label: string;
}

export interface BillLine {
  label: string;
  amount: number;
}

/** A request from the claims team to the clinic (shown in MA as "Needs you"). */
export interface ClinicAsk {
  id: string;
  title: string;
  detail: string;
  at: number;
  resolved?: boolean;
  response?: string;
}

export interface ClaimCase {
  id: string;
  /** Id of the claim in MA when the clinic raised it there. */
  externalId?: string;
  asks?: ClinicAsk[];
  clinicId: string;
  patient: string;
  doctor: string;
  service: string;
  payerId: string;
  policyNo: string;
  /** Amount claimed, in the clinic's currency. */
  amount: number;
  stage: StageKey;
  ball: Ball;
  assignedTo: string | null;
  raisedAt: number;
  /** When the next action on this case is due (SLA, or follow-up time while with the payer). */
  dueAt: number | null;
  checklist: ChecklistItem[];
  /** Derived from the checklist. */
  readiness: Readiness;
  note?: string;
  decision?: Decision;
  settledAt?: number;
  events: CaseEvent[];
  codes: CodeLine[];
  billLines: BillLine[];
  preauth?: { ref: string; approved: number };
  submission?: { channel: string; ref: string; at: number };
  packBuilt?: boolean;
  /** Where the case returns to once the clinic has answered. */
  resumeStage?: StageKey;
  /** The payer queried or the claim was appealed, so it is no longer a first-pass claim. */
  hadQuery?: boolean;
}
