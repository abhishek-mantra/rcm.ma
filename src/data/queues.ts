import type { Ball, BuiltinStageKey, ClaimCase, StageKey } from "./types";
import { getStages, stageBall, stageLabel } from "./pipeline";

export interface QueueDef {
  key: string;
  label: string;
  /** What the person working this queue does. */
  action: string;
  /** Proposed SLA, shown to the team. */
  sla: string;
  match: (c: ClaimCase, now: number) => boolean;
}

const inStage = (s: StageKey) => (c: ClaimCase) => c.stage === s;

/** Queues are named by the action to take, not the status. */
export const QUEUES: QueueDef[] = [
  { key: "new", label: "New cases to check", action: "Confirm the file arrived complete", sla: "4 hours", match: inStage("new") },
  { key: "verify", label: "To verify", action: "Check eligibility and benefits", sla: "4 hours", match: inStage("to_verify") },
  { key: "preauth", label: "Pre-auth to request", action: "Raise pre-auth and track it", sla: "1 hour (cashless)", match: inStage("preauth") },
  { key: "submit", label: "Ready to submit", action: "QA, build the claim pack, submit", sla: "1 day", match: inStage("ready_to_submit") },
  { key: "clinic", label: "Waiting on clinic", action: "Chase the clinic", sla: "Escalate after 2 days", match: inStage("waiting_clinic") },
  {
    key: "followup",
    label: "Follow-up due",
    action: "Chase the insurer on their turnaround time",
    sla: "By payer TAT",
    match: (c, now) => c.stage === "with_payer" && c.dueAt !== null && c.dueAt <= now,
  },
  { key: "query", label: "Payer queries", action: "Answer or ask the clinic", sla: "1 day", match: inStage("payer_query") },
  { key: "rejected", label: "Rejected / denied", action: "Work or appeal", sla: "2 days", match: inStage("rejected") },
  { key: "settlement", label: "Settlement to log", action: "Record amounts and deductions", sla: "1 day", match: inStage("settlement") },
  { key: "balance", label: "Patient balance", action: "Collect the patient's share", sla: "Per cadence", match: inStage("patient_balance") },
];

export const queueOf = (c: ClaimCase, now: number) => QUEUES.find((q) => q.match(c, now)) ?? null;

const BASE_BALL: Record<BuiltinStageKey, Ball> = {
  new: "team",
  to_verify: "team",
  preauth: "team",
  waiting_clinic: "clinic",
  ready_to_submit: "team",
  with_payer: "payer",
  payer_query: "team",
  rejected: "team",
  settlement: "team",
  patient_balance: "patient",
  closed: "none",
};

export const BALL_LABEL: Record<Ball, string> = {
  team: "Claims team",
  clinic: "Clinic",
  payer: "Payer / TPA",
  patient: "Patient",
  none: "Closed",
};

const BASE_LABEL: Record<BuiltinStageKey, string> = {
  new: "New",
  to_verify: "To verify",
  preauth: "Pre-auth",
  waiting_clinic: "Waiting on clinic",
  ready_to_submit: "Ready to submit",
  with_payer: "With payer",
  payer_query: "Payer query",
  rejected: "Rejected",
  settlement: "Settlement",
  patient_balance: "Patient balance",
  closed: "Closed",
};

/**
 * Live views over the editable pipeline (pipeline.ts): STAGE_BALL[stage] and STAGE_LABEL[stage] reflect renamed
 * stages and custom stages. Pages that read them re-render with the new names when they also call usePipeline().
 */
const liveView = <V,>(base: Record<string, V>, read: (id: string) => V) =>
  new Proxy(base, {
    get: (t, k) => (typeof k === "string" ? read(k) : (t as any)[k]),
    ownKeys: () => getStages().map((s) => s.id as string),
    getOwnPropertyDescriptor: (_t, k) => (typeof k === "string" && getStages().some((s) => s.id === k) ? { enumerable: true, configurable: true, value: read(k) } : undefined),
  });
export const STAGE_BALL = liveView(BASE_BALL as Record<string, Ball>, stageBall) as Record<StageKey, Ball>;
export const STAGE_LABEL = liveView(BASE_LABEL as Record<string, string>, stageLabel) as Record<StageKey, string>;
