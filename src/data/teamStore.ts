import type { StaffRole } from "./types";
import type { ActionKey } from "./actions";
import { createStore, uid } from "./persist";
import { getActor, recordAudit } from "./audit";

/**
 * teamStore.ts: team members and roles with a permission matrix (MA Settings > Team / Roles, spec 05 section B).
 * Storage keys: rcm_ma_team_v2 (members), rcm_ma_roles_v1 (roles).
 *
 * Roles: Team Lead ("lead"), Claims Executive ("exec"), TPA Coordinator ("tpa"), Account Manager ("am"),
 * Admin ("admin"), Auditor / Observer ("observer", roleType "observer" = view only). Role ids of the first four are the
 * Persona ids used by the role switcher. Custom roles get generated ids.
 *
 * Matrix: Role.permissions[module][action] = scope, module in PERM_MODULES, action in PERM_ACTIONS
 * (read, add, update, delete, export, assign), scope all | team | own | none. Update/delete/add are capped by read
 * (setPermission enforces it). permissions.ts derives canAssign, canEditSettings ... from this matrix.
 * Role also carries `caseActions` (which claim actions the role may run), `nav` (visible routes), `seesAllQueues`.
 *
 * Reads:  useRoles(), useTeam(), getRoles(), getRole(id), getMembers(), memberById(id), can(roleId, module, action)
 * Roles:  addRole, updateRole, duplicateRole, removeRole, setPermission, resetRoles
 * Team:   addMember (invite), editMember, removeMember, setMemberStatus (Active | Invited | Suspended), inviteLink(id), resetTeam
 */
export type PermModule = "claims" | "clinics" | "payers" | "reports" | "billing" | "pipeline" | "automations" | "fields" | "settings" | "team" | "audit";
export type PermAction = "read" | "add" | "update" | "delete" | "export" | "assign";
export type Scope = "all" | "team" | "own" | "none";
export type PermissionMatrix = Record<PermModule, Record<PermAction, Scope>>;

export const PERM_MODULES: { key: PermModule; label: string }[] = [
  { key: "claims", label: "Claims" },
  { key: "clinics", label: "Clinics" },
  { key: "payers", label: "Payers" },
  { key: "reports", label: "Reports" },
  { key: "billing", label: "Billing" },
  { key: "pipeline", label: "Pipeline settings" },
  { key: "automations", label: "Automations" },
  { key: "fields", label: "Sections & fields" },
  { key: "settings", label: "Settings" },
  { key: "team", label: "Team & roles" },
  { key: "audit", label: "Audit log" },
];
export const PERM_ACTIONS: { key: PermAction; label: string }[] = [
  { key: "read", label: "Read" },
  { key: "add", label: "Add" },
  { key: "update", label: "Update" },
  { key: "delete", label: "Delete" },
  { key: "export", label: "Export" },
  { key: "assign", label: "Assign" },
];
export const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "All records" },
  { key: "team", label: "Team" },
  { key: "own", label: "Own only" },
  { key: "none", label: "Access denied" },
];
const RANK: Record<Scope, number> = { none: 0, own: 1, team: 2, all: 3 };

export interface Role {
  id: string;
  name: string;
  description: string;
  department: string;
  roleType: "responsible" | "observer";
  isDefault: boolean;
  permissions: PermissionMatrix;
  /** Claim actions this role may run (see actions.ts ActionKey), or "all". */
  caseActions: ActionKey[] | "all";
  /** Routes shown in the nav. */
  nav: string[];
  /** Sees every case in My queues, with assignee controls. */
  seesAllQueues: boolean;
  /** The legacy StaffRole this role counts as for assignment lists (null: not assignable, e.g. admin / observer). */
  staffRole: StaffRole | null;
  /** One-line "what you can do" shown under the persona. */
  blurb: string;
}

const NONE_ROW: Record<PermAction, Scope> = { read: "none", add: "none", update: "none", delete: "none", export: "none", assign: "none" };
/** Build a matrix: every module starts at "none"; `set` lists [module, {action: scope}] overrides. */
function matrix(set: Partial<Record<PermModule, Partial<Record<PermAction, Scope>>>>): PermissionMatrix {
  const out = {} as PermissionMatrix;
  for (const { key } of PERM_MODULES) out[key] = { ...NONE_ROW, ...(set[key] ?? {}) };
  return out;
}
const ALL_ROW: Record<PermAction, Scope> = { read: "all", add: "all", update: "all", delete: "all", export: "all", assign: "all" };
const READ_ALL: Record<PermAction, Scope> = { ...NONE_ROW, read: "all" };

const EXEC_ACTIONS: ActionKey[] = ["accept", "verify", "preauth", "ask_clinic", "build_pack", "submit", "log_query", "reply_query", "log_decision", "appeal", "log_payment", "close_balance", "simulate_clinic"];
const TPA_ACTIONS: ActionKey[] = ["verify", "preauth", "build_pack", "submit", "log_query", "reply_query", "log_decision", "appeal", "log_payment", "simulate_clinic"];

const DEFAULT_ROLES = (): Role[] => [
  {
    id: "lead",
    name: "Team Lead",
    description: "Runs the claims team: assigns work, sees everything, approves write-offs, owns pipeline, SLAs and automations.",
    department: "Claims",
    roleType: "responsible",
    isDefault: true,
    caseActions: "all",
    nav: ["/", "/claims", "/clinics", "/payers", "/reports", "/automations", "/fields", "/settings"],
    seesAllQueues: true,
    staffRole: "Team lead",
    blurb: "You assign the work, see every case and own settings.",
    permissions: matrix({
      claims: { read: "all", add: "all", update: "all", delete: "team", export: "all", assign: "all" },
      clinics: { ...ALL_ROW, delete: "none", assign: "none" },
      payers: { read: "all", add: "all", update: "all", export: "all" },
      reports: { read: "all", export: "all" },
      billing: { read: "all", export: "all" },
      pipeline: { read: "all", update: "all", add: "all", delete: "all" },
      automations: { read: "all", add: "all", update: "all", delete: "all" },
      fields: { read: "all", add: "all", update: "all", delete: "all" },
      settings: { read: "all", update: "all" },
      team: { read: "all", add: "all", update: "all" },
      audit: { read: "all", export: "all" },
    }),
  },
  {
    id: "exec",
    name: "Claims Executive",
    description: "Works the claims assigned to them end to end. Cannot assign or change settings.",
    department: "Claims",
    roleType: "responsible",
    isDefault: true,
    caseActions: EXEC_ACTIONS,
    nav: ["/", "/claims", "/payers"],
    seesAllQueues: false,
    staffRole: "Claims executive",
    blurb: "You work the cases the team lead assigned to you.",
    permissions: matrix({
      claims: { read: "own", add: "own", update: "own", export: "own" },
      payers: { read: "all", add: "all", update: "all" },
    }),
  },
  {
    id: "tpa",
    name: "TPA Coordinator",
    description: "Payer-facing steps on assigned claims: verify, pre-auth, submit, queries, follow-ups, payments.",
    department: "Claims",
    roleType: "responsible",
    isDefault: true,
    caseActions: TPA_ACTIONS,
    nav: ["/", "/claims", "/payers"],
    seesAllQueues: false,
    staffRole: "TPA coordinator",
    blurb: "You handle the payer-facing steps on your assigned cases.",
    permissions: matrix({
      claims: { read: "own", update: "own", export: "own" },
      payers: { read: "all", add: "all", update: "all" },
    }),
  },
  {
    id: "am",
    name: "Account Manager",
    description: "Owns the clinic relationship: clinics, reports, asking the clinic for documents. No claim data edits.",
    department: "Accounts",
    roleType: "responsible",
    isDefault: true,
    caseActions: ["ask_clinic", "simulate_clinic"],
    nav: ["/", "/claims", "/clinics", "/reports"],
    seesAllQueues: false,
    staffRole: "Account manager",
    blurb: "You look after clinics and can ask them for documents.",
    permissions: matrix({
      claims: { read: "all" },
      clinics: { read: "all", add: "all", update: "all", export: "all" },
      payers: { ...READ_ALL },
      reports: { read: "all", export: "all" },
      billing: { read: "all" },
    }),
  },
  {
    id: "admin",
    name: "Admin",
    description: "Full access to everything, including team, roles and audit.",
    department: "Administration",
    roleType: "responsible",
    isDefault: true,
    caseActions: "all",
    nav: ["/", "/claims", "/clinics", "/payers", "/reports", "/automations", "/fields", "/settings"],
    seesAllQueues: true,
    staffRole: null,
    blurb: "You can do everything, including managing the team and roles.",
    permissions: matrix(Object.fromEntries(PERM_MODULES.map((m) => [m.key, { ...ALL_ROW }]))),
  },
  {
    id: "observer",
    name: "Auditor / Observer",
    description: "View and monitor only. Cannot add, change, assign or delete anything.",
    department: "Compliance",
    roleType: "observer",
    isDefault: true,
    caseActions: [],
    nav: ["/", "/claims", "/clinics", "/payers", "/reports"],
    seesAllQueues: true,
    staffRole: null,
    blurb: "You can view everything but change nothing.",
    permissions: matrix({ claims: { read: "all", export: "all" }, clinics: { read: "all" }, payers: { read: "all" }, reports: { read: "all", export: "all" }, billing: { read: "all" }, pipeline: { read: "all" }, automations: { read: "all" }, audit: { read: "all", export: "all" } }),
  },
];

const roles = createStore<Role[]>("rcm_ma_roles_v1", DEFAULT_ROLES, {
  revive: (raw) => {
    const saved = Array.isArray(raw) ? (raw as Role[]) : [];
    const out = saved.length ? saved : DEFAULT_ROLES();
    // Built-in roles are never lost.
    for (const d of DEFAULT_ROLES()) if (!out.some((r) => r.id === d.id)) out.push(d);
    return out;
  },
});

export const useRoles = () => roles.use();
export const getRoles = () => roles.get();
export const getRole = (id: string) => roles.get().find((r) => r.id === id);
/** Scope a role has for module x action ("none" when the role is unknown). */
export const can = (roleId: string, module: PermModule, action: PermAction): Scope => getRole(roleId)?.permissions[module]?.[action] ?? "none";

/** Update / delete / add / export / assign cannot exceed read. */
function capByRead(p: PermissionMatrix): PermissionMatrix {
  const out = structuredClone(p);
  for (const { key } of PERM_MODULES) {
    const read = out[key].read;
    for (const a of ["add", "update", "delete", "export", "assign"] as PermAction[]) if (RANK[out[key][a]] > RANK[read]) out[key][a] = read;
  }
  return out;
}

export function setPermission(roleId: string, module: PermModule, action: PermAction, scope: Scope, actor = getActor()) {
  const r = getRole(roleId);
  if (!r) return;
  const permissions = capByRead({ ...r.permissions, [module]: { ...r.permissions[module], [action]: scope } });
  roles.set(roles.get().map((x) => (x.id === roleId ? { ...x, permissions } : x)));
  recordAudit({ module: "Roles", action: "updated", target: `Role: ${r.name}`, summary: `${r.name}: ${module} ${action} set to ${scope}`, before: r.permissions[module], after: permissions[module], actor });
}

export type RolePatch = Partial<Pick<Role, "name" | "description" | "department" | "roleType" | "caseActions" | "nav" | "seesAllQueues" | "staffRole" | "blurb" | "permissions">>;

export function addRole(input: { name: string; description?: string; department?: string; roleType?: Role["roleType"]; basedOn?: string }, actor = getActor()): Role | null {
  const name = input.name.trim();
  if (!name || roles.get().some((r) => r.name.toLowerCase() === name.toLowerCase())) return null;
  const base = getRole(input.basedOn ?? "exec") ?? DEFAULT_ROLES()[1];
  const role: Role = { ...structuredClone(base), id: uid("role"), name, description: input.description ?? "", department: input.department ?? base.department, roleType: input.roleType ?? base.roleType, isDefault: false };
  if (role.roleType === "observer") {
    role.caseActions = [];
    role.permissions = matrix(Object.fromEntries(PERM_MODULES.map((m) => [m.key, { ...READ_ALL, read: role.permissions[m.key].read === "none" ? "none" : "all" }])));
  }
  roles.set([...roles.get(), role]);
  recordAudit({ module: "Roles", action: "created", target: `Role: ${name}`, summary: `Created role "${name}"`, after: { id: role.id, basedOn: base.name }, actor });
  return role;
}

export const duplicateRole = (id: string, actor = getActor()) => {
  const r = getRole(id);
  return r ? addRole({ name: `${r.name} (copy)`, description: r.description, department: r.department, roleType: r.roleType, basedOn: id }, actor) : null;
};

export function updateRole(id: string, patch: RolePatch, actor = getActor()): boolean {
  const before = getRole(id);
  if (!before) return false;
  if (patch.name !== undefined && roles.get().some((r) => r.id !== id && r.name.toLowerCase() === patch.name!.trim().toLowerCase())) return false;
  const after: Role = { ...before, ...patch, ...(patch.permissions ? { permissions: capByRead(patch.permissions) } : {}) };
  roles.set(roles.get().map((r) => (r.id === id ? after : r)));
  recordAudit({ module: "Roles", action: "updated", target: `Role: ${before.name}`, summary: `Edited role "${before.name}"`, before: { name: before.name, description: before.description, roleType: before.roleType }, after: { name: after.name, description: after.description, roleType: after.roleType }, actor });
  return true;
}

/** Delete a custom role. Built-in roles cannot be deleted, nor can a role that members still hold. */
export function removeRole(id: string, actor = getActor()): { ok: boolean; error?: string } {
  const r = getRole(id);
  if (!r) return { ok: false, error: "Role not found" };
  if (r.isDefault) return { ok: false, error: "Built-in roles cannot be deleted" };
  if (members.get().some((m) => m.roleId === id)) return { ok: false, error: "Reassign the members with this role first" };
  roles.set(roles.get().filter((x) => x.id !== id));
  recordAudit({ module: "Roles", action: "deleted", target: `Role: ${r.name}`, summary: `Deleted role "${r.name}"`, before: { name: r.name }, actor });
  return { ok: true };
}
export const resetRoles = () => roles.reset();

/* ---------- Members ---------- */

export type MemberStatus = "Active" | "Invited" | "Suspended";

export interface Member {
  id: string;
  name: string;
  email: string;
  roleId: string;
  status: MemberStatus;
  /** Open claims they can carry at once. */
  capacity: number;
  /** Payer ids they handle (TPA coordinators / specialisation). */
  payerIds: string[];
  createdAt: number;
  invitedAt?: number;
  inviteToken?: string;
}

const T0 = Date.UTC(2026, 0, 5);
const DEFAULT_MEMBERS = (): Member[] => [
  { id: "priya", name: "Priya Nair", email: "priya.nair@rcm.ma", roleId: "exec", status: "Active", capacity: 25, payerIds: ["star", "hdfc"], createdAt: T0 },
  { id: "sana", name: "Sana Qureshi", email: "sana.qureshi@rcm.ma", roleId: "exec", status: "Active", capacity: 25, payerIds: ["star", "mediassist"], createdAt: T0 },
  { id: "arjun", name: "Arjun Mehta", email: "arjun.mehta@rcm.ma", roleId: "tpa", status: "Active", capacity: 30, payerIds: ["mediassist", "star", "hdfc"], createdAt: T0 },
  { id: "rahul", name: "Rahul Verma", email: "rahul.verma@rcm.ma", roleId: "lead", status: "Active", capacity: 10, payerIds: [], createdAt: T0 },
  { id: "neha", name: "Neha Kapoor", email: "neha.kapoor@rcm.ma", roleId: "am", status: "Active", capacity: 0, payerIds: [], createdAt: T0 },
  { id: "ananya", name: "Ananya Rao", email: "ananya.rao@rcm.ma", roleId: "admin", status: "Active", capacity: 0, payerIds: [], createdAt: T0 },
  { id: "vikram", name: "Vikram Shah", email: "vikram.shah@rcm.ma", roleId: "observer", status: "Invited", capacity: 0, payerIds: [], createdAt: T0, invitedAt: T0, inviteToken: "demo-invite-vikram" },
];

const members = createStore<Member[]>("rcm_ma_team_v2", DEFAULT_MEMBERS);

export const useTeam = () => members.use();
export const getMembers = () => members.get();
export const memberById = (id: string | null | undefined) => members.get().find((m) => m.id === id);
export const subscribeTeam = (fn: () => void) => {
  const a = members.subscribe(fn);
  const b = roles.subscribe(fn);
  return () => {
    a();
    b();
  };
};
/** The legacy StaffRole a member counts as (null for admin / observer / roles without one). */
export const memberStaffRole = (m: Member): StaffRole | null => getRole(m.roleId)?.staffRole ?? null;

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Invite someone: creates an "Invited" member with an invite link. */
export function addMember(input: { name: string; email: string; roleId: string; capacity?: number; payerIds?: string[] }, actor = getActor()): { ok: true; member: Member } | { ok: false; error: string } {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) return { ok: false, error: "Name is required" };
  if (!emailOk(email)) return { ok: false, error: "Enter a valid email" };
  if (members.get().some((m) => m.email.toLowerCase() === email)) return { ok: false, error: "This email is already on the team" };
  if (!getRole(input.roleId)) return { ok: false, error: "Choose a role" };
  const now = Date.now();
  const member: Member = { id: uid("m"), name, email, roleId: input.roleId, status: "Invited", capacity: input.capacity ?? 20, payerIds: input.payerIds ?? [], createdAt: now, invitedAt: now, inviteToken: Math.random().toString(36).slice(2, 12) };
  members.set([...members.get(), member]);
  recordAudit({ module: "Team", action: "invited", target: `Member: ${name}`, summary: `Invited ${name} (${email}) as ${getRole(input.roleId)?.name}`, after: { id: member.id, roleId: member.roleId }, actor });
  return { ok: true, member };
}

export function editMember(id: string, patch: Partial<Pick<Member, "name" | "email" | "roleId" | "capacity" | "payerIds">>, actor = getActor()): boolean {
  const before = memberById(id);
  if (!before) return false;
  if (patch.email !== undefined && (!emailOk(patch.email) || members.get().some((m) => m.id !== id && m.email.toLowerCase() === patch.email!.toLowerCase()))) return false;
  const after = { ...before, ...patch };
  members.set(members.get().map((m) => (m.id === id ? after : m)));
  recordAudit({ module: "Team", action: "updated", target: `Member: ${before.name}`, summary: `Edited ${before.name}${patch.roleId && patch.roleId !== before.roleId ? ` (role now ${getRole(patch.roleId)?.name})` : ""}`, before, after, actor });
  return true;
}

export function setMemberStatus(id: string, status: MemberStatus, actor = getActor()) {
  const m = memberById(id);
  if (!m || m.status === status) return;
  members.set(members.get().map((x) => (x.id === id ? { ...x, status, ...(status === "Active" ? { inviteToken: undefined } : {}) } : x)));
  recordAudit({ module: "Team", action: status === "Suspended" ? "suspended" : "reactivated", target: `Member: ${m.name}`, summary: `${m.name} is now ${status}`, before: { status: m.status }, after: { status }, actor });
}

export function removeMember(id: string, actor = getActor()) {
  const m = memberById(id);
  if (!m) return;
  members.set(members.get().filter((x) => x.id !== id));
  recordAudit({ module: "Team", action: "deleted", target: `Member: ${m.name}`, summary: `Removed ${m.name} from the team`, before: m, actor });
}

/** Shareable invite link for a pending member. */
export function inviteLink(id: string): string | null {
  const m = memberById(id);
  if (!m?.inviteToken) return null;
  const origin = typeof location !== "undefined" ? location.origin : "";
  return `${origin}/?invite=${m.inviteToken}&member=${m.id}`;
}

export const resetTeam = () => members.reset();
