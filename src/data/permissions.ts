import type { ClaimCase } from "./types";
import type { ActionKey } from "./actions";
import type { Persona } from "./refdata";
import { getRole, type PermAction, type PermModule, type Scope } from "./teamStore";

/**
 * Who can do what in RCM.MA. The role switcher in the header is a demo preview only;
 * in the real product the signed-in person's role decides all of this.
 *
 * Everything here is derived from the role definitions in teamStore.ts (permission matrix module x action x scope,
 * plus nav, case actions and queue visibility), so editing a role changes the app. A persona's id is its role id:
 *
 *  lead      Team lead: runs the team: assigns work, sees everything, approves write-offs, owns settings, SLAs, automations.
 *  exec      Claims executive: works the cases assigned to them, end to end. Cannot assign.
 *  tpa       TPA coordinator: works assigned cases, payer-facing steps only.
 *  am        Account manager: owns the clinic relationship: clinics, reports, asking the clinic for documents.
 *  admin     Everything, including team, roles and audit.
 *  observer  Auditor / Observer: view only (isViewOnly).
 *
 * New helpers: scopeOf(p, module, action), canDo(p, module, action), isViewOnly(p), canEditPipeline, canManageTeam,
 * canViewAudit, canExport(p, module).
 */
export type Role = string;

const roleOf = (p: Persona): Role => p.id;
const def = (p: Persona) => getRole(roleOf(p));

/** The scope a persona has for a module and action ("none" = access denied). */
export const scopeOf = (p: Persona, module: PermModule, action: PermAction): Scope => def(p)?.permissions[module]?.[action] ?? "none";
export const canDo = (p: Persona, module: PermModule, action: PermAction) => scopeOf(p, module, action) !== "none";

/** Observer roles: can look, cannot change anything. */
export const isViewOnly = (p: Persona) => def(p)?.roleType === "observer";

export const canSee = (p: Persona, path: string) => {
  if (path === "/audit" || path.startsWith("/audit/")) return canViewAudit(p);
  return (def(p)?.nav ?? ["/"]).some((x) => (x === "/" ? path === "/" : path === x || path.startsWith(x + "/")));
};

export const firstAllowed = (p: Persona) => def(p)?.nav[0] ?? "/";

/** Assign and reassign cases. */
export const canAssign = (p: Persona) => canDo(p, "claims", "assign");

/** Sees every case in My queues, with assignee controls. Others see only cases assigned to them. */
export const seesAllQueues = (p: Persona) => !!def(p)?.seesAllQueues;

/** Edit team, SLA targets, templates. */
export const canEditSettings = (p: Persona) => canDo(p, "settings", "update");

/** Edit clinic contract details, onboarding and notes. */
export const canEditClinics = (p: Persona) => canDo(p, "clinics", "update");

/** Add payer playbook notes. */
export const canEditPayers = (p: Persona) => canDo(p, "payers", "update");

export const canTuneAutomations = (p: Persona) => canDo(p, "automations", "update");

/** Edit pipeline stages and required fields. */
export const canEditPipeline = (p: Persona) => canDo(p, "pipeline", "update");

/** Add, edit, suspend or remove team members and roles. */
export const canManageTeam = (p: Persona) => canDo(p, "team", "update");

export const canViewAudit = (p: Persona) => canDo(p, "audit", "read");

export const canExport = (p: Persona, module: PermModule) => canDo(p, module, "export");

export const ownsCase = (p: Persona, c: ClaimCase) => c.assignedTo === p.userId;

/** Why this person cannot take this action on this case, or null when they can. */
export function actionBlock(p: Persona, c: ClaimCase, key: ActionKey): string | null {
  const role = def(p);
  if (!role) return "No access";
  if (role.roleType === "observer") return "View only access";
  const allowed = role.caseActions;
  if (allowed !== "all" && !allowed.includes(key)) {
    if (key === "write_off") return "Write-offs are approved by the team lead";
    return roleOf(p) === "am" ? "Case work is done by the claims team" : "This step is handled by someone else on the team";
  }
  if (key === "simulate_clinic") return null;
  // Only roles that update their own claims need to own the case; the rest act on any case.
  if (scopeOf(p, "claims", "update") !== "own") return null;
  if (!c.assignedTo) return "Not assigned yet. The team lead assigns cases";
  if (!ownsCase(p, c)) return "Assigned to someone else";
  return null;
}

export const canAct = (p: Persona, c: ClaimCase, key: ActionKey) => actionBlock(p, c, key) === null;

export const roleBlurb: Record<string, string> = {
  lead: "You assign the work, see every case and own settings.",
  exec: "You work the cases the team lead assigned to you.",
  tpa: "You handle the payer-facing steps on your assigned cases.",
  am: "You look after clinics and can ask them for documents.",
  admin: "You can do everything, including managing the team and roles.",
  observer: "You can view everything but change nothing.",
};
export const blurbFor = (p: Persona) => def(p)?.blurb ?? roleBlurb[roleOf(p)] ?? "";

/** Customize sections and fields of the claim drawer (Sections & Fields page). */
export const canEditFields = (p: Persona) => canDo(p, "fields", "update");
