import type { ClaimCase } from "./types";
import type { ActionKey } from "./actions";
import type { Persona } from "./refdata";

/**
 * Who can do what in RCM.MA. The role switcher in the header is a demo preview only;
 * in the real product the signed-in person's role decides all of this.
 *
 *  Team lead         runs the team: assigns work, sees everything, approves write-offs,
 *                    owns settings, SLAs and automations.
 *  Claims executive  works the cases assigned to them, end to end. Cannot assign.
 *  TPA coordinator   works assigned cases, payer-facing steps only (verify, pre-auth, submit,
 *                    payer queries, decisions, appeals, payments).
 *  Account manager   owns the clinic relationship: clinics, reports, asking the clinic for
 *                    documents. No case work, no assigning.
 */
export type Role = "exec" | "tpa" | "lead" | "am";

const roleOf = (p: Persona) => p.id as Role;

const NAV_BY_ROLE: Record<Role, string[]> = {
  exec: ["/", "/claims", "/payers"],
  tpa: ["/", "/claims", "/payers"],
  lead: ["/", "/claims", "/clinics", "/payers", "/reports", "/automations", "/fields", "/settings"],
  am: ["/", "/claims", "/clinics", "/reports"],
};

export const canSee = (p: Persona, path: string) =>
  NAV_BY_ROLE[roleOf(p)].some((x) => (x === "/" ? path === "/" : path === x || path.startsWith(x + "/")));

export const firstAllowed = (p: Persona) => NAV_BY_ROLE[roleOf(p)][0];

/** Assign and reassign cases. */
export const canAssign = (p: Persona) => roleOf(p) === "lead";

/** Sees every case in My queues, with assignee controls. Others see only cases assigned to them. */
export const seesAllQueues = (p: Persona) => roleOf(p) === "lead";

/** Edit team, SLA targets, templates. */
export const canEditSettings = (p: Persona) => roleOf(p) === "lead";

/** Edit clinic contract details, onboarding and notes. */
export const canEditClinics = (p: Persona) => roleOf(p) === "lead" || roleOf(p) === "am";

/** Add payer playbook notes. */
export const canEditPayers = (p: Persona) => roleOf(p) !== "am";

export const canTuneAutomations = (p: Persona) => roleOf(p) === "lead";

const ACTIONS_BY_ROLE: Record<Role, ActionKey[] | "all"> = {
  lead: "all",
  exec: ["accept", "verify", "preauth", "ask_clinic", "build_pack", "submit", "log_query", "reply_query", "log_decision", "appeal", "log_payment", "close_balance", "simulate_clinic"],
  tpa: ["verify", "preauth", "build_pack", "submit", "log_query", "reply_query", "log_decision", "appeal", "log_payment", "simulate_clinic"],
  am: ["ask_clinic", "simulate_clinic"],
};

export const ownsCase = (p: Persona, c: ClaimCase) => c.assignedTo === p.userId;

/** Why this person cannot take this action on this case, or null when they can. */
export function actionBlock(p: Persona, c: ClaimCase, key: ActionKey): string | null {
  const role = roleOf(p);
  const allowed = ACTIONS_BY_ROLE[role];
  if (allowed !== "all" && !allowed.includes(key)) {
    if (key === "write_off") return "Write-offs are approved by the team lead";
    return role === "am" ? "Case work is done by the claims team" : "This step is handled by someone else on the team";
  }
  if (key === "simulate_clinic" || role === "lead" || role === "am") return null;
  if (!c.assignedTo) return "Not assigned yet. The team lead assigns cases";
  if (!ownsCase(p, c)) return "Assigned to someone else";
  return null;
}

export const canAct = (p: Persona, c: ClaimCase, key: ActionKey) => actionBlock(p, c, key) === null;

export const roleBlurb: Record<Role, string> = {
  lead: "You assign the work, see every case and own settings.",
  exec: "You work the cases the team lead assigned to you.",
  tpa: "You handle the payer-facing steps on your assigned cases.",
  am: "You look after clinics and can ask them for documents.",
};
export const blurbFor = (p: Persona) => roleBlurb[roleOf(p)];

/** Customize sections and fields of the claim drawer (Sections & Fields page). */
export const canEditFields = (p: Persona) => roleOf(p) === "lead";
