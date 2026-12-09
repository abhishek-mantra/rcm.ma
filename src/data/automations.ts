import type { ClaimCase, DocKind } from "./types";
import { currentContext, on, withContext, type BusEvent, type EventType } from "./events";
import { createStore, uid } from "./persist";
import { getActor, recordAudit } from "./audit";
import { stageById, stageLabel } from "./pipeline";
import { getFieldValue, isEmptyValue } from "./claimFields";
import { addActivity, addAsk, assignCases, getCase, getCases, moveStage, runAction, setFieldValues } from "./store";
import { actionDef } from "./actions";
import { notify } from "./notifications";
import { clinicById, payerById, staffById, WORKERS } from "./refdata";
import { getSettings, renderTemplate } from "./settings";
import { getMembers } from "./teamStore";
import { useMemo } from "react";

/**
 * automations.ts: rule store + engine (MA Automations page, spec 05 section D).
 * Storage keys: rcm_ma_auto_rules_v1 (rules), rcm_ma_auto_log_v1 (run log, cap 300), rcm_ma_auto_pending_v1 (delayed runs).
 *
 * Rule = trigger + optional stageFilter / fieldFilter + conditions (AND) + optional delayMinutes + steps.
 * Triggers: claim.created, claim.stage_entered, claim.stage_exited, claim.assigned, claim.document_received,
 *           clinic.message, sla.breached, field.updated (see TRIGGERS).
 * Steps:    update_stage {stageId}, assign_to {staffId | "least_loaded"}, notify {title, message, to: staffId|assignee|lead|all},
 *           ask_clinic {template, message, docKind?}, add_note {text}, set_field {field, value}.
 *           Text params accept {patient} {id} {stage} {service} {amount} {payer} {clinic} {doctor}.
 * Engine:   single event bus; MAX_CHAIN_DEPTH = 10; loop guard (a rule never re-fires inside its own cascade);
 *           idempotency key caseId:ruleId:eventId; save-time cycle check (validateRule); a failing step flags the rule
 *           (health failed / needs_attention) and stops that run, but never rolls back what already happened;
 *           moves made by rules are logged with cause "rule" (+ ruleId); cascaded events carry causeRuleId.
 *           Required fields block rule moves (health needs_attention).
 *
 * API: useRules(), getRules(), addRule(), updateRule(), removeRule(), toggleRule(), duplicateRule(), validateRule(),
 *      testRule(rule, case), useRunLog(ruleId?), getRunLog(), clearRunLog(), ruleStats(), runDueJobs(), resetRules(),
 *      startAutomationEngine() (called by initDataLayer), plus catalogues TRIGGERS, OPS, STEP_TYPES, RULE_FIELDS.
 */
export const MAX_CHAIN_DEPTH = 10;

export type TriggerKey = Extract<EventType, "claim.created" | "claim.stage_entered" | "claim.stage_exited" | "claim.assigned" | "claim.document_received" | "clinic.message" | "sla.breached" | "field.updated">;

export const TRIGGERS: { key: TriggerKey; label: string; description: string; usesStage?: boolean }[] = [
  { key: "claim.created", label: "Claim created", description: "Fires when a clinic raises a new claim." },
  { key: "claim.stage_entered", label: "Stage entered", description: "Fires when a claim enters a stage.", usesStage: true },
  { key: "claim.stage_exited", label: "Stage exited", description: "Fires when a claim leaves a stage.", usesStage: true },
  { key: "claim.assigned", label: "Claim assigned", description: "Fires when a claim is assigned or reassigned." },
  { key: "claim.document_received", label: "Document received", description: "Fires when the clinic sends a document." },
  { key: "clinic.message", label: "Clinic message", description: "Fires when the clinic sends a message or replies to a request." },
  { key: "sla.breached", label: "SLA breached", description: "Fires once when a claim passes its deadline in a stage." },
  { key: "field.updated", label: "Field updated", description: "Fires when a field on the claim changes." },
];

export type Op = "equals" | "not_equals" | "contains" | "not_contains" | "starts_with" | "ends_with" | "greater_than" | "less_than" | "gte" | "lte" | "is_empty" | "is_not_empty" | "in";
export const OPS: { key: Op; label: string; needsValue: boolean }[] = [
  { key: "equals", label: "equals", needsValue: true },
  { key: "not_equals", label: "does not equal", needsValue: true },
  { key: "contains", label: "contains", needsValue: true },
  { key: "not_contains", label: "does not contain", needsValue: true },
  { key: "starts_with", label: "starts with", needsValue: true },
  { key: "ends_with", label: "ends with", needsValue: true },
  { key: "greater_than", label: "is greater than", needsValue: true },
  { key: "less_than", label: "is less than", needsValue: true },
  { key: "gte", label: "is at least", needsValue: true },
  { key: "lte", label: "is at most", needsValue: true },
  { key: "is_empty", label: "is empty", needsValue: false },
  { key: "is_not_empty", label: "is not empty", needsValue: false },
  { key: "in", label: "is one of (comma separated)", needsValue: true },
];

export interface Condition {
  id?: string;
  field: string;
  op: Op;
  value?: string;
}

export type StepType = "update_stage" | "assign_to" | "notify" | "ask_clinic" | "add_note" | "set_field";
export interface Step {
  id: string;
  type: StepType;
  params: Record<string, string>;
}
export const STEP_TYPES: { key: StepType; label: string; description: string; params: string[] }[] = [
  { key: "update_stage", label: "Update to stage", description: "Move the claim to a stage.", params: ["stageId"] },
  { key: "assign_to", label: "Assign responsible", description: "Assign to a person, or the least loaded worker.", params: ["staffId"] },
  { key: "notify", label: "Send app notification", description: "In-app notification to the assignee, the lead, a person or everyone.", params: ["title", "message", "to"] },
  { key: "ask_clinic", label: "Ask clinic", description: "Send a templated request to the clinic.", params: ["template", "message", "docKind"] },
  { key: "add_note", label: "Add note", description: "Add a note to the claim activity feed.", params: ["text"] },
  { key: "set_field", label: "Field update", description: "Set a field on the claim.", params: ["field", "value"] },
];

export type RuleHealth = "ok" | "failed" | "needs_attention";

export interface Rule {
  id: string;
  name: string;
  description?: string;
  trigger: TriggerKey;
  /** For stage triggers: the stage entered / exited. For the others: the claim must currently be in this stage. */
  stageFilter?: string;
  /** For field.updated: only this field key. */
  fieldFilter?: string;
  conditions: Condition[];
  delayMinutes?: number;
  steps: Step[];
  enabled: boolean;
  health: RuleHealth;
  healthMessage?: string;
  runs: number;
  lastRunAt?: number;
  createdAt: number;
  updatedAt: number;
  /** "template" for the seeded defaults. */
  source?: "template" | "custom";
}

/** Fields the condition builder offers (plus any claim field key typed in). */
export const RULE_FIELDS: { key: string; label: string; type: "text" | "number" | "select" }[] = [
  { key: "stage", label: "Stage", type: "select" },
  { key: "ball", label: "Waiting on", type: "select" },
  { key: "country", label: "Clinic country", type: "select" },
  { key: "clinicId", label: "Clinic", type: "select" },
  { key: "payerId", label: "Payer", type: "select" },
  { key: "payerKind", label: "Payer type (Insurer / TPA)", type: "select" },
  { key: "claimType", label: "Claim type (Cashless / Reimbursement)", type: "select" },
  { key: "assignedTo", label: "Assigned to", type: "select" },
  { key: "amount", label: "Claim amount", type: "number" },
  { key: "service", label: "Service", type: "text" },
  { key: "policyNo", label: "Policy number", type: "text" },
  { key: "docsComplete", label: "All required documents in (yes / no)", type: "select" },
  { key: "docsMissing", label: "Missing items count", type: "number" },
  { key: "openAsks", label: "Open clinic requests", type: "number" },
];

/* ---------- Evaluating ---------- */

/** Value of a rule field for a claim (virtual fields first, then claim fields by key). */
export function ruleFieldValue(c: ClaimCase, field: string): unknown {
  switch (field) {
    case "stage":
      return c.stage;
    case "ball":
      return c.ball;
    case "country":
      return clinicById(c.clinicId)?.country;
    case "clinicId":
      return c.clinicId;
    case "payerId":
      return c.payerId;
    case "payerKind":
      return payerById(c.payerId)?.kind;
    case "claimType":
      return clinicById(c.clinicId)?.country === "US" ? "" : c.claimType ?? "Cashless";
    case "assignedTo":
      return c.assignedTo ?? "";
    case "docsComplete":
      return c.checklist.every((i) => i.done || i.optional || i.generated) ? "yes" : "no";
    case "docsMissing":
      return c.readiness.missing.length;
    case "openAsks":
      return (c.asks ?? []).filter((a) => !a.resolved).length;
    default:
      return getFieldValue(c, field);
  }
}

export function evalCondition(c: ClaimCase, cond: Condition): { pass: boolean; actual: unknown } {
  const actual = ruleFieldValue(c, cond.field);
  const a = String(actual ?? "").toLowerCase();
  const v = String(cond.value ?? "").toLowerCase();
  const na = Number(String(actual ?? "").replace(/,/g, ""));
  const nv = Number(String(cond.value ?? "").replace(/,/g, ""));
  let pass = false;
  switch (cond.op) {
    case "equals":
      pass = a === v;
      break;
    case "not_equals":
      pass = a !== v;
      break;
    case "contains":
      pass = a.includes(v);
      break;
    case "not_contains":
      pass = !a.includes(v);
      break;
    case "starts_with":
      pass = a.startsWith(v);
      break;
    case "ends_with":
      pass = a.endsWith(v);
      break;
    case "greater_than":
      pass = na > nv;
      break;
    case "less_than":
      pass = na < nv;
      break;
    case "gte":
      pass = na >= nv;
      break;
    case "lte":
      pass = na <= nv;
      break;
    case "is_empty":
      pass = isEmptyValue(actual);
      break;
    case "is_not_empty":
      pass = !isEmptyValue(actual);
      break;
    case "in":
      pass = v.split(",").map((x) => x.trim()).includes(a);
      break;
  }
  return { pass, actual };
}

/* ---------- Validation (save time) ---------- */

const stepNeeds: Record<StepType, (s: Step) => string | null> = {
  update_stage: (s) => (stageById(s.params.stageId) ? null : "Choose a target stage"),
  assign_to: (s) => (s.params.staffId === "least_loaded" || staffById(s.params.staffId) ? null : "Choose who to assign to"),
  notify: (s) => (s.params.message?.trim() || s.params.title?.trim() ? null : "Write the notification"),
  ask_clinic: (s) => (s.params.message?.trim() || getSettings().templates[s.params.template] ? null : "Choose a template or write a message"),
  add_note: (s) => (s.params.text?.trim() ? null : "Write the note"),
  set_field: (s) => (s.params.field?.trim() ? null : "Choose a field"),
};

/** Problems that block saving: missing pieces, a rule moving to the stage that triggered it, or rules that move claims in a loop. */
export function validateRule(rule: Rule, others: Rule[] = rules.get().filter((r) => r.id !== rule.id)): string[] {
  const errors: string[] = [];
  if (!rule.name.trim()) errors.push("Give the rule a name");
  if (!rule.steps.length) errors.push("Add at least one step");
  rule.steps.forEach((s, i) => {
    const e = stepNeeds[s.type]?.(s);
    if (e) errors.push(`Step ${i + 1}: ${e}`);
  });
  if (rule.stageFilter && !stageById(rule.stageFilter)) errors.push("The stage filter points to a stage that no longer exists");

  // Stage graph: "enter X" -> "move to Y" edges of every enabled rule plus this one.
  const edges = new Map<string, Set<string>>();
  const addEdges = (r: Rule) => {
    if (r.trigger !== "claim.stage_entered" || !r.stageFilter) return;
    for (const s of r.steps) if (s.type === "update_stage" && s.params.stageId) (edges.get(r.stageFilter) ?? edges.set(r.stageFilter, new Set()).get(r.stageFilter)!).add(s.params.stageId);
  };
  others.filter((r) => r.enabled).forEach(addEdges);
  addEdges(rule);
  if (rule.trigger === "claim.stage_entered" && rule.stageFilter && rule.steps.some((s) => s.type === "update_stage" && s.params.stageId === rule.stageFilter)) {
    errors.push("A rule cannot move to the exact stage that triggered it");
  } else if (rule.trigger === "claim.stage_entered" && rule.stageFilter) {
    // Does a path lead back to the trigger stage?
    const start = rule.stageFilter;
    const seen = new Set<string>();
    const path = (from: string): string[] | null => {
      for (const next of edges.get(from) ?? []) {
        if (next === start) return [from, next];
        if (seen.has(next)) continue;
        seen.add(next);
        const p = path(next);
        if (p) return [from, ...p];
      }
      return null;
    };
    const loop = path(start);
    if (loop) errors.push(`These rules would move claims in a loop: ${loop.map((s) => stageLabel(s)).join(" → ")}`);
  }
  return errors;
}

/* ---------- Store ---------- */

const NOW0 = Date.UTC(2026, 0, 5);
const step = (type: StepType, params: Record<string, string>): Step => ({ id: uid("st"), type, params });
const seedRule = (id: string, r: Partial<Rule> & Pick<Rule, "name" | "trigger" | "steps" | "enabled">): Rule => ({
  id,
  conditions: [],
  health: "ok",
  runs: 0,
  createdAt: NOW0,
  updatedAt: NOW0,
  source: "template",
  ...r,
});

const DEFAULT_RULES = (): Rule[] => [
  seedRule("seed-assign-india-priya", {
    name: "Assign new India claims to Priya",
    description: "Every claim raised by an Indian clinic goes to Priya until the team lead reassigns it.",
    trigger: "claim.created",
    conditions: [{ field: "country", op: "equals", value: "India" }],
    steps: [step("assign_to", { staffId: "priya" })],
    enabled: false,
  }),
  seedRule("seed-sla-notify-lead", {
    name: "Notify the lead when a claim breaches its SLA",
    description: "In-app notification to the team lead the moment a claim passes its deadline.",
    trigger: "sla.breached",
    steps: [step("notify", { title: "SLA breached: {id}", message: "{patient} ({id}) is past its deadline in {stage}.", to: "lead" })],
    enabled: true,
  }),
  seedRule("seed-docs-complete-verify", {
    name: "Documents complete: move New to To verify",
    description: "When the last required document arrives for a new claim, send it to verification.",
    trigger: "claim.document_received",
    stageFilter: "new",
    conditions: [{ field: "docsComplete", op: "equals", value: "yes" }],
    steps: [step("update_stage", { stageId: "to_verify" }), step("add_note", { text: "All required documents received. Moved to To verify automatically." })],
    enabled: false,
  }),
  seedRule("seed-rejected-ask-docs", {
    name: "Rejected: ask the clinic for appeal documents",
    description: "Asks the clinic for supporting documents as soon as a claim is rejected, so an appeal can be prepared.",
    trigger: "claim.stage_entered",
    stageFilter: "rejected",
    steps: [step("ask_clinic", { template: "Missing document", message: "{patient} ({id}) was rejected. Please share any supporting records we can use for an appeal." })],
    enabled: false,
  }),
  seedRule("seed-query-notify-lead", {
    name: "Payer query: notify the lead",
    description: "Tell the team lead whenever a payer raises a query.",
    trigger: "claim.stage_entered",
    stageFilter: "payer_query",
    steps: [step("notify", { title: "Payer query on {id}", message: "{patient} ({id}) has a payer query. Check it is being answered.", to: "lead" })],
    enabled: true,
  }),
  seedRule("seed-rejected-note-lead", {
    name: "Rejected: add a note and notify the lead",
    description: "Leaves a note on the claim and alerts the lead about the rejection.",
    trigger: "claim.stage_entered",
    stageFilter: "rejected",
    steps: [step("add_note", { text: "Claim rejected. Decide: appeal or write off within the SLA." }), step("notify", { title: "Claim rejected: {id}", message: "{patient} ({id}) was rejected by {payer}.", to: "lead" })],
    enabled: true,
  }),
];

const rules = createStore<Rule[]>("rcm_ma_auto_rules_v1", DEFAULT_RULES);

export const useRules = () => rules.use();
export const getRules = () => rules.get();
export const resetRules = () => rules.reset();

export interface RuleInput {
  name: string;
  description?: string;
  trigger: TriggerKey;
  stageFilter?: string;
  fieldFilter?: string;
  conditions?: Condition[];
  delayMinutes?: number;
  steps: Omit<Step, "id">[] | Step[];
  enabled?: boolean;
}

type SaveResult = { ok: true; rule: Rule } | { ok: false; errors: string[] };

const withIds = (steps: RuleInput["steps"]): Step[] => (steps as Step[]).map((s) => ({ ...s, id: s.id ?? uid("st") }));

export function addRule(input: RuleInput, actor = getActor()): SaveResult {
  const now = Date.now();
  const rule: Rule = {
    id: uid("rule"),
    name: input.name.trim(),
    description: input.description?.trim(),
    trigger: input.trigger,
    stageFilter: input.stageFilter || undefined,
    fieldFilter: input.fieldFilter || undefined,
    conditions: input.conditions ?? [],
    delayMinutes: input.delayMinutes || undefined,
    steps: withIds(input.steps),
    enabled: input.enabled ?? false,
    health: "ok",
    runs: 0,
    createdAt: now,
    updatedAt: now,
    source: "custom",
  };
  const errors = validateRule(rule);
  if (errors.length) return { ok: false, errors };
  rules.set([rule, ...rules.get()]);
  recordAudit({ module: "Automations", action: "created", target: `Rule: ${rule.name}`, summary: `Created rule "${rule.name}" (${rule.enabled ? "active" : "paused"})`, after: rule, actor });
  return { ok: true, rule };
}

export function updateRule(id: string, patch: Partial<Omit<Rule, "id" | "createdAt">>, actor = getActor()): SaveResult {
  const before = rules.get().find((r) => r.id === id);
  if (!before) return { ok: false, errors: ["Rule not found"] };
  const after: Rule = { ...before, ...patch, steps: patch.steps ? withIds(patch.steps) : before.steps, updatedAt: Date.now() };
  const errors = validateRule(after);
  if (errors.length) return { ok: false, errors };
  rules.set(rules.get().map((r) => (r.id === id ? after : r)));
  recordAudit({ module: "Automations", action: "updated", target: `Rule: ${after.name}`, summary: `Edited rule "${after.name}"`, before, after, actor });
  return { ok: true, rule: after };
}

export function removeRule(id: string, actor = getActor()) {
  const r = rules.get().find((x) => x.id === id);
  if (!r) return;
  rules.set(rules.get().filter((x) => x.id !== id));
  pending.set(pending.get().filter((j) => j.ruleId !== id));
  recordAudit({ module: "Automations", action: "deleted", target: `Rule: ${r.name}`, summary: `Deleted rule "${r.name}"`, before: r, actor });
}

/** Turn a rule on or off. Turning on re-runs the save-time checks (a loop blocks it). */
export function toggleRule(id: string, enabled?: boolean, actor = getActor()): SaveResult {
  const r = rules.get().find((x) => x.id === id);
  if (!r) return { ok: false, errors: ["Rule not found"] };
  const next = enabled ?? !r.enabled;
  if (next) {
    const errors = validateRule({ ...r, enabled: true });
    if (errors.length) return { ok: false, errors };
  }
  const after: Rule = { ...r, enabled: next, health: next && r.health === "failed" ? "ok" : r.health, updatedAt: Date.now() };
  rules.set(rules.get().map((x) => (x.id === id ? after : x)));
  recordAudit({ module: "Automations", action: "toggled", target: `Rule: ${r.name}`, summary: `Rule "${r.name}" ${next ? "enabled" : "paused"}`, before: { enabled: r.enabled }, after: { enabled: next }, actor });
  return { ok: true, rule: after };
}

export function duplicateRule(id: string, actor = getActor()): SaveResult {
  const r = rules.get().find((x) => x.id === id);
  if (!r) return { ok: false, errors: ["Rule not found"] };
  const copy = addRule({ ...r, name: `${r.name} (copy)`, steps: r.steps.map((s) => ({ ...s, id: uid("st"), params: { ...s.params } })), enabled: false }, actor);
  return copy;
}

const patchRule = (id: string, fn: (r: Rule) => Rule) => rules.set(rules.get().map((r) => (r.id === id ? fn(r) : r)));

/* ---------- Run log ---------- */

export interface StepLog {
  stepId: string;
  type: StepType;
  status: "completed" | "skipped" | "failed";
  durationMs: number;
  detail?: string;
  error?: string;
}
export interface RunLogEntry {
  id: string;
  ruleId: string;
  ruleName: string;
  trigger: TriggerKey;
  eventId: string;
  caseId?: string;
  at: number;
  status: "success" | "failed" | "needs_attention" | "skipped" | "scheduled";
  depth: number;
  message?: string;
  steps: StepLog[];
}

const LOG_CAP = 300;
const runLog = createStore<RunLogEntry[]>("rcm_ma_auto_log_v1", () => []);
export const getRunLog = (ruleId?: string) => (ruleId ? runLog.get().filter((e) => e.ruleId === ruleId) : runLog.get());
/** Run history, newest first, optionally for one rule. */
export function useRunLog(ruleId?: string): RunLogEntry[] {
  const all = runLog.use();
  return useMemo(() => (ruleId ? all.filter((e) => e.ruleId === ruleId) : all), [all, ruleId]);
}
export const clearRunLog = () => runLog.reset();
const logRun = (e: Omit<RunLogEntry, "id" | "at">) => runLog.set([{ ...e, id: uid("run"), at: Date.now() }, ...runLog.get()].slice(0, LOG_CAP));

/** The four capsules on the Automations page. */
export function ruleStats(list: Rule[] = rules.get(), log: RunLogEntry[] = runLog.get(), now = Date.now()) {
  const week = now - 7 * 86_400_000;
  return {
    total: list.length,
    active: list.filter((r) => r.enabled).length,
    paused: list.filter((r) => !r.enabled).length,
    runsThisWeek: log.filter((e) => e.at >= week && (e.status === "success" || e.status === "failed" || e.status === "needs_attention")).length,
    failed: list.filter((r) => r.health === "failed").length,
  };
}

/* ---------- Running steps ---------- */

const idKey = (s: Step) => s.id;

function vars(c: ClaimCase): Record<string, string> {
  const cl = clinicById(c.clinicId);
  return { patient: c.patient, id: c.id, stage: stageLabel(c.stage), service: c.service, amount: String(c.amount), payer: payerById(c.payerId)?.name ?? "", clinic: cl?.name ?? "", doctor: c.doctor, item: "the requested document" };
}

class StepError extends Error {
  constructor(msg: string, readonly kind: "failed" | "needs_attention" = "failed") {
    super(msg);
  }
}

function execStep(rule: Rule, s: Step, caseId: string): string {
  const actor = `Automation: ${rule.name}`;
  const c = getCase(caseId);
  if (!c) throw new StepError("Claim not found");
  const v = vars(c);
  const txt = (t?: string) => renderTemplate(t ?? "", v);
  switch (s.type) {
    case "update_stage": {
      const r = moveStage(caseId, s.params.stageId, { actor, cause: "rule", ruleId: rule.id, ruleName: rule.name });
      if (!r.ok) throw new StepError(r.message, r.error === "missing_required" ? "needs_attention" : "failed");
      return r.moved ? `Moved to ${stageLabel(s.params.stageId)}` : `Already in ${stageLabel(s.params.stageId)}`;
    }
    case "assign_to": {
      let who = s.params.staffId;
      if (who === "least_loaded") {
        const load = (id: string) => getCases().filter((x) => x.assignedTo === id && x.stage !== "closed").length;
        const best = [...WORKERS].sort((a, b) => load(a.id) - load(b.id))[0];
        if (!best) throw new StepError("No one available to assign to");
        who = best.id;
      }
      assignCases([caseId], who, actor);
      return `Assigned to ${staffById(who)?.name ?? who}`;
    }
    case "notify": {
      const to = s.params.to || "assignee";
      const target = to === "assignee" ? c.assignedTo ?? undefined : to === "lead" ? getMembers().find((m) => m.roleId === "lead" && m.status === "Active")?.id : to === "all" ? undefined : to;
      notify({ type: "claim", title: txt(s.params.title) || `Automation: ${rule.name}`, message: txt(s.params.message), caseId, targetUserId: target });
      return `Notified ${target ? staffById(target)?.name ?? target : "everyone"}`;
    }
    case "ask_clinic": {
      const tpl = getSettings().templates[s.params.template];
      const message = txt(s.params.message || tpl);
      const docKind = (s.params.docKind || undefined) as DocKind | undefined;
      const title = s.params.template || "Request from claims team";
      if (actionDef("ask_clinic").stages.includes(c.stage)) {
        runAction(caseId, "ask_clinic", { template: title, message, hours: "48", ...(docKind ? { docKind } : {}) }, actor, { cause: "rule", ruleId: rule.id, ruleName: rule.name });
      } else {
        addAsk(caseId, { title, detail: message, docKind }, actor);
      }
      return "Asked the clinic";
    }
    case "add_note":
      addActivity(caseId, { type: "note", text: txt(s.params.text), author: actor });
      return "Note added";
    case "set_field":
      setFieldValues(caseId, { [s.params.field]: txt(s.params.value) }, actor);
      return `Set ${s.params.field}`;
  }
}

/* ---------- Engine ---------- */

const seen: string[] = [];
const seenSet = new Set<string>();
/** Idempotency: true the first time a caseId:ruleId:eventId key is seen. Cache of 2000. */
function firstTime(key: string) {
  if (seenSet.has(key)) return false;
  seenSet.add(key);
  seen.push(key);
  if (seen.length > 2000) seenSet.delete(seen.shift()!);
  return true;
}

interface Job {
  id: string;
  ruleId: string;
  runAt: number;
  event: BusEvent;
}
const pending = createStore<Job[]>("rcm_ma_auto_pending_v1", () => []);
export const getPendingJobs = () => pending.get();

/** Does the event match the rule's trigger-specific filters? */
function eventMatches(rule: Rule, e: BusEvent, c: ClaimCase): boolean {
  if (rule.trigger === "claim.stage_entered") {
    if (rule.stageFilter && e.payload.to !== rule.stageFilter) return false;
  } else if (rule.trigger === "claim.stage_exited") {
    if (rule.stageFilter && e.payload.from !== rule.stageFilter) return false;
  } else if (rule.stageFilter && c.stage !== rule.stageFilter) return false;
  if (rule.trigger === "field.updated" && rule.fieldFilter && e.payload.field !== rule.fieldFilter) return false;
  return rule.conditions.every((cond) => evalCondition(c, cond).pass);
}

function runSteps(rule: Rule, e: BusEvent, caseId: string) {
  const steps: StepLog[] = [];
  let status: RunLogEntry["status"] = "success";
  let message: string | undefined;
  withContext({ depth: e.depth + 1, chain: [...e.chain, rule.id] }, () => {
    for (const s of rule.steps) {
      const t0 = Date.now();
      try {
        const detail = execStep(rule, s, caseId);
        steps.push({ stepId: idKey(s), type: s.type, status: "completed", durationMs: Date.now() - t0, detail });
      } catch (err) {
        const kind = err instanceof StepError ? err.kind : "failed";
        const msg = err instanceof Error ? err.message : String(err);
        steps.push({ stepId: idKey(s), type: s.type, status: "failed", durationMs: Date.now() - t0, error: msg });
        status = kind;
        message = msg;
        break; // failures are flagged, never rolled back
      }
    }
  });
  const ran = steps.length;
  rule.steps.slice(ran).forEach((s) => steps.push({ stepId: idKey(s), type: s.type, status: "skipped", durationMs: 0 }));
  logRun({ ruleId: rule.id, ruleName: rule.name, trigger: rule.trigger, eventId: e.id, caseId, status, depth: e.depth, message, steps });
  patchRule(rule.id, (r) => ({ ...r, runs: r.runs + 1, lastRunAt: Date.now(), health: status === "success" ? "ok" : status === "needs_attention" ? "needs_attention" : "failed", healthMessage: message }));
}

function handleEvent(e: BusEvent, skipDelay = false, only?: string) {
  if (!e.caseId) return;
  for (const rule of rules.get()) {
    if (!rule.enabled || rule.trigger !== e.type || (only && rule.id !== only)) continue;
    const base = { ruleId: rule.id, ruleName: rule.name, trigger: rule.trigger, eventId: e.id, caseId: e.caseId, depth: e.depth, steps: [] as StepLog[] };
    if (e.depth >= MAX_CHAIN_DEPTH) {
      logRun({ ...base, status: "skipped", message: `Stopped: chain depth ${MAX_CHAIN_DEPTH} reached` });
      continue;
    }
    if (e.chain.includes(rule.id)) {
      logRun({ ...base, status: "skipped", message: "Loop guard: this rule already ran earlier in this chain" });
      continue;
    }
    const c = getCase(e.caseId);
    if (!c || !eventMatches(rule, e, c)) continue;
    if (!firstTime(`${e.caseId}:${rule.id}:${e.id}`)) continue;
    if (rule.delayMinutes && rule.delayMinutes > 0 && !skipDelay) {
      pending.set([...pending.get(), { id: uid("job"), ruleId: rule.id, runAt: Date.now() + rule.delayMinutes * 60_000, event: e }]);
      logRun({ ...base, status: "scheduled", message: `Runs in ${rule.delayMinutes} min` });
      continue;
    }
    runSteps(rule, e, e.caseId);
  }
}

/** Run delayed rules that are due. Called by the 60 s tick. The job is removed before it runs, so two tabs never both run it. */
export function runDueJobs(now = Date.now()) {
  const due = pending.get().filter((j) => j.runAt <= now);
  if (!due.length) return;
  pending.set(pending.get().filter((j) => j.runAt > now));
  for (const j of due) {
    const rule = rules.get().find((r) => r.id === j.ruleId);
    if (!rule?.enabled) continue;
    handleEvent({ ...j.event, remote: false }, true, j.ruleId);
  }
}

let started = false;
/** Subscribe the engine to the event bus. Idempotent; called by initDataLayer(). */
export function startAutomationEngine() {
  if (started) return;
  started = true;
  for (const t of TRIGGERS) on(t.key, (e) => handleEvent(e));
}

/* ---------- Dry run ---------- */

export interface TestResult {
  /** The claim is in the stage the rule needs (or the rule has no stage filter). */
  stageMatch: boolean;
  conditions: { condition: Condition; actual: unknown; pass: boolean }[];
  /** Everything matches, so the rule would run for this claim on its trigger. */
  wouldRun: boolean;
  steps: { type: StepType; description: string }[];
  issues: string[];
}

/** Dry run: shows whether the rule would fire for this claim and what its steps would do. Changes nothing. */
export function testRule(rule: Rule, c: ClaimCase): TestResult {
  const v = vars(c);
  const stageMatch = !rule.stageFilter || rule.trigger === "claim.stage_exited" || c.stage === rule.stageFilter;
  const conditions = rule.conditions.map((condition) => ({ condition, ...evalCondition(c, condition) }));
  const steps = rule.steps.map((s) => {
    const t = (x?: string) => renderTemplate(x ?? "", v);
    const description =
      s.type === "update_stage"
        ? `Move ${c.id} to ${stageLabel(s.params.stageId)}${c.stage === s.params.stageId ? " (already there, no change)" : ""}`
        : s.type === "assign_to"
          ? `Assign ${c.id} to ${s.params.staffId === "least_loaded" ? "the least loaded worker" : staffById(s.params.staffId)?.name ?? s.params.staffId}`
          : s.type === "notify"
            ? `Notify ${s.params.to || "assignee"}: ${t(s.params.title || s.params.message)}`
            : s.type === "ask_clinic"
              ? `Ask the clinic: ${t(s.params.message || getSettings().templates[s.params.template])}`
              : s.type === "add_note"
                ? `Add note: ${t(s.params.text)}`
                : `Set ${s.params.field} to ${t(s.params.value)}`;
    return { type: s.type, description };
  });
  return { stageMatch, conditions, wouldRun: stageMatch && conditions.every((x) => x.pass), steps, issues: validateRule(rule) };
}

/** Current chain depth (diagnostics for UI/tests). */
export const chainContext = currentContext;
