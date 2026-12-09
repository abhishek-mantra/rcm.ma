export type Currency = "INR" | "USD";
export type Country = "India" | "US";

/** Who the claim is waiting on right now. */
export type Ball = "team" | "clinic" | "payer" | "patient" | "none";

/** The eleven stages that ship with RCM.MA. The queues, actions and SLAs are written against these. */
export type BuiltinStageKey =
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

/** A stage id: one of the built-in stages, or the id of a custom stage added in the pipeline editor (see pipeline.ts). */
export type StageKey = BuiltinStageKey | (string & {});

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
  /** Stable id: the DocKind for documents, or policy / elig / preauth / codes / superbill for checks. Missing on cases saved before profiles. */
  key?: string;
  /** The kind of document that completes this item (documents only). */
  docKind?: DocKind;
  /** Shown as "Optional" and not counted in readiness. */
  optional?: boolean;
  /** Made by the team, not uploaded by the clinic (e.g. the US superbill). */
  generated?: boolean;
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

/** The kinds of entry a person can add to a claim activity feed (MA composer pills). */
export type ActivityType = "activity" | "comment" | "call" | "email" | "note" | "document";

/** A manual entry in a claim activity feed. Timeline events (CaseEvent) are merged with these in useCaseFeed. */
export interface Activity {
  id: string;
  type: ActivityType;
  text: string;
  author: string;
  at: number;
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

/** What a document is. Shared with MA. */
export type DocKind =
  | "card"
  | "kyc"
  | "prescription"
  | "reports"
  | "discharge"
  | "bill"
  | "preauth_form"
  | "claim_form"
  | "consent"
  | "cheque"
  | "implant"
  | "referral"
  | "eob"
  | "other";

/** India claims are cashless (pre-auth at the hospital) or reimbursement (patient pays, then claims). */
export type ClaimType = "Cashless" | "Reimbursement";

/** A document the clinic sent over the bridge. Shared with MA. */
export interface BridgeDoc {
  id: string;
  name: string;
  kind: DocKind;
  mime: string;
  size: number;
  dataUrl?: string;
  at: number;
}

/** A request from the claims team to the clinic (shown in MA as "Needs you"). */
export interface ClinicAsk {
  id: string;
  /** The kind of document being asked for, when the request is about one. */
  docKind?: DocKind;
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
  /** Documents received from the clinic. The file contents live in a separate storage key. */
  documents: BridgeDoc[];
  /** Ids the team removed (illegible, wrong file), so a repeated raise from MA does not bring them back. */
  removedDocs?: string[];
  clinicId: string;
  /** India only. Missing means Cashless. */
  claimType?: ClaimType;
  /** US only: a secondary claim, which also asks for the primary payer's EOB. */
  secondary?: boolean;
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
  /** Manual activity feed entries (comments, calls, notes...). */
  activities?: Activity[];
  /** Values of fields with no dedicated property (custom fields, required-field values such as denialReason, paidDate). Keyed by field key. */
  fieldValues?: Record<string, unknown>;
}
