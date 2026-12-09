import type { Ball, BuiltinStageKey, StageKey } from "./types";
import { createStore, uid } from "./persist";
import { emit } from "./events";
import { getActor, recordAudit } from "./audit";

/**
 * pipeline.ts: the editable claim pipeline (MA Workflow page, "Claim pipeline stages config").
 * Storage keys: rcm_ma_pipeline_v1 (stages), rcm_ma_stage_required_v1 (per-stage required fields, user edits only).
 *
 * Stage model: id, name, description, color, stageCategory (in_progress | success | lost), systemCategory,
 * isPredefined, position, ball (who the claim waits on), optional slaHours (custom stages; built-ins use Settings SLAs).
 * The 11 built-in stages keep their StageKey as id (new, to_verify, preauth, waiting_clinic, ready_to_submit,
 * with_payer, payer_query, rejected, settlement, patient_balance, closed). They are all predefined: they can be
 * renamed, recolored, re-described and reordered but not deleted or re-categorised, because queues and actions are
 * written against them. Custom stages are always in_progress, ball "team" (editable), can be deleted with a replacement.
 * Required systemCategories (draft, submitted, paid, denied) map to new, with_payer, closed, rejected.
 *
 * Hooks / reads:  usePipeline(), getStages(), stageById(id), stageLabel(id), stageBall(id), stageColor(id), groupedStages()
 * Edits:          addStage, updateStage, removeStage(id, replacementId), reorderStages(ids), moveStageBy(id, +/-1), resetPipeline()
 * Required:       getRequired(stageId), setRequired(stageId, keys), useRequiredByStage(), resetRequired(), DEFAULT_REQUIRED, REQUIRED_FIELD_LABELS
 * Edits are audited and `removeStage` emits `pipeline.stage_removed` (the case store re-homes the claims).
 */
export type StageCategory = "in_progress" | "success" | "lost";
export type SystemCategory = "draft" | "submitted" | "paid" | "denied";

export interface Stage {
  id: StageKey;
  name: string;
  description: string;
  color: string;
  stageCategory: StageCategory;
  systemCategory: SystemCategory | null;
  isPredefined: boolean;
  position: number;
  ball: Ball;
  /** Deadline in hours for custom stages (built-in stages use Settings.slaHours). */
  slaHours?: number;
}

export const STAGE_PRESET_COLORS = ["#64748B", "#3B82F6", "#06B6D4", "#8B5CF6", "#F59E0B", "#EC4899", "#10B981", "#EF4444", "#1E293B"];

const B = (id: BuiltinStageKey, name: string, description: string, color: string, ball: Ball, extra: Partial<Stage> = {}): Stage => ({
  id,
  name,
  description,
  color,
  stageCategory: "in_progress",
  systemCategory: null,
  isPredefined: true,
  position: 0,
  ball,
  ...extra,
});

const DEFAULT_STAGES: Stage[] = [
  B("new", "New", "The clinic raised the claim; check the file arrived complete.", "#64748B", "team", { systemCategory: "draft" }),
  B("to_verify", "To verify", "Check eligibility and benefits with the payer.", "#06B6D4", "team"),
  B("preauth", "Pre-auth", "Raise and track pre-authorization (cashless).", "#8B5CF6", "team"),
  B("waiting_clinic", "Waiting on clinic", "Waiting for documents or answers from the clinic.", "#F59E0B", "clinic"),
  B("ready_to_submit", "Ready to submit", "Everything is in; QA, build the pack and submit.", "#3B82F6", "team"),
  B("with_payer", "With payer", "Submitted; waiting on the payer or TPA.", "#1D4ED8", "payer", { systemCategory: "submitted" }),
  B("payer_query", "Payer query", "The payer asked a question that needs our answer.", "#EC4899", "team"),
  B("rejected", "Rejected", "Denied by the payer: work it, appeal or write it off.", "#EF4444", "team", { stageCategory: "lost", systemCategory: "denied" }),
  B("settlement", "Settlement", "Decision logged; record the payment when it lands.", "#14B8A6", "team"),
  B("patient_balance", "Patient balance", "Collect the patient's share.", "#F97316", "patient"),
  B("closed", "Closed", "Paid and reconciled, or written off.", "#10B981", "none", { stageCategory: "success", systemCategory: "paid" }),
].map((s, i) => ({ ...s, position: i }));

const defaults = () => structuredClone(DEFAULT_STAGES);

const renumber = (list: Stage[]) => list.map((s, i) => ({ ...s, position: i }));

/** Fill in anything a saved pipeline lacks (a built-in stage is never lost). */
function revive(raw: unknown): Stage[] {
  const saved = Array.isArray(raw) ? (raw as Stage[]) : [];
  const byId = new Map(saved.map((s) => [s.id, s]));
  const out: Stage[] = [];
  for (const d of DEFAULT_STAGES) {
    const s = byId.get(d.id);
    out.push(s ? { ...d, ...s, isPredefined: true, stageCategory: d.stageCategory, systemCategory: d.systemCategory } : { ...d });
  }
  for (const s of saved) if (!DEFAULT_STAGES.some((d) => d.id === s.id)) out.push({ ...s, isPredefined: false, stageCategory: "in_progress" });
  return renumber(out.sort((a, b) => a.position - b.position));
}

const stages = createStore<Stage[]>("rcm_ma_pipeline_v1", defaults, { revive });

export const usePipeline = () => stages.use();
/** Stages in pipeline order. */
export const getStages = () => stages.get();
export const stageById = (id: string | null | undefined) => stages.get().find((s) => s.id === id);
/** Display name; falls back to the raw id for unknown stages. */
export const stageLabel = (id: string) => stageById(id)?.name ?? id;
export const stageBall = (id: string): Ball => stageById(id)?.ball ?? "team";
export const stageColor = (id: string) => stageById(id)?.color ?? "#64748B";
/** Stages grouped for the ribbon: In progress / Success / Lost. */
export function groupedStages(list: Stage[] = stages.get()): Record<StageCategory, Stage[]> {
  return {
    in_progress: list.filter((s) => s.stageCategory === "in_progress"),
    success: list.filter((s) => s.stageCategory === "success"),
    lost: list.filter((s) => s.stageCategory === "lost"),
  };
}

export type EditResult<T = Stage> = { ok: true; stage: T } | { ok: false; error: string };

const nameTaken = (name: string, exceptId?: string) => stages.get().some((s) => s.id !== exceptId && s.name.trim().toLowerCase() === name.trim().toLowerCase());

/** Add a custom (in_progress) stage. Placed after `afterId`, else just before the first success/lost stage. */
export function addStage(input: { name: string; description?: string; color?: string; ball?: Ball; afterId?: string; slaHours?: number }, actor = getActor()): EditResult {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Please enter a stage name" };
  if (nameTaken(name)) return { ok: false, error: "A stage with this name already exists" };
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "stage";
  const stage: Stage = {
    id: uid(`c_${slug}`),
    name,
    description: input.description?.trim() ?? "",
    color: input.color ?? STAGE_PRESET_COLORS[1],
    stageCategory: "in_progress",
    systemCategory: null,
    isPredefined: false,
    position: 0,
    ball: input.ball ?? "team",
    slaHours: input.slaHours,
  };
  const list = [...stages.get()];
  let at = input.afterId ? list.findIndex((s) => s.id === input.afterId) + 1 : -1;
  if (at <= 0) at = list.findIndex((s) => s.stageCategory !== "in_progress");
  if (at < 0) at = list.length;
  list.splice(at, 0, stage);
  stages.set(renumber(list));
  recordAudit({ module: "Pipeline", action: "created", target: `Stage: ${name}`, summary: `Added stage "${name}"`, after: stage, actor });
  return { ok: true, stage };
}

export type StagePatch = Partial<Pick<Stage, "name" | "description" | "color" | "ball" | "slaHours">>;

/** Rename / recolor / re-describe a stage. Allowed for predefined stages too. `ball` and `slaHours` only change for custom stages. */
export function updateStage(id: string, patch: StagePatch, actor = getActor()): EditResult {
  const before = stageById(id);
  if (!before) return { ok: false, error: "Stage not found" };
  if (patch.name !== undefined) {
    if (!patch.name.trim()) return { ok: false, error: "Please enter a stage name" };
    if (nameTaken(patch.name, id)) return { ok: false, error: "A stage with this name already exists" };
  }
  const allowed: StagePatch = { ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() } : {}) };
  if (before.isPredefined) {
    delete allowed.ball;
    delete allowed.slaHours;
  }
  const after = { ...before, ...allowed };
  stages.set(stages.get().map((s) => (s.id === id ? after : s)));
  recordAudit({ module: "Pipeline", action: "updated", target: `Stage: ${before.name}`, summary: `Edited stage "${before.name}"${after.name !== before.name ? ` (now "${after.name}")` : ""}`, before, after, actor });
  return { ok: true, stage: after };
}

/** Whether a stage can be deleted (custom stage, and at least one stage remains). */
export const isStageDeletable = (id: string) => {
  const s = stageById(id);
  return !!s && !s.isPredefined && stages.get().length > 1;
};

/** Only the stages the user has edited are stored; any other stage uses DEFAULT_REQUIRED. */
const required = createStore<Record<string, string[]>>("rcm_ma_stage_required_v1", () => ({}));

/**
 * Delete a custom stage. Claims in it are moved to `replacementId` by the case store (listening to `pipeline.stage_removed`).
 * Predefined stages are locked.
 */
export function removeStage(id: string, replacementId: string, actor = getActor()): EditResult<null> {
  const s = stageById(id);
  if (!s) return { ok: false, error: "Stage not found" };
  if (s.isPredefined) return { ok: false, error: "Predefined workflow stage: it can be renamed, recolored or reordered, not deleted" };
  const rep = stageById(replacementId);
  if (!rep || rep.id === id) return { ok: false, error: "Choose a replacement stage" };
  stages.set(renumber(stages.get().filter((x) => x.id !== id)));
  const req = { ...required.get() };
  delete req[id];
  required.set(req);
  recordAudit({ module: "Pipeline", action: "deleted", target: `Stage: ${s.name}`, summary: `Deleted stage "${s.name}"; claims moved to "${rep.name}"`, before: s, actor });
  emit("pipeline.stage_removed", { stageId: id, replacementId, actor });
  return { ok: true, stage: null };
}

/** Set the full order from a list of stage ids (ids not listed keep their relative order at the end). */
export function reorderStages(ids: string[], actor = getActor()) {
  const cur = stages.get();
  const rank = new Map(ids.map((id, i) => [id, i]));
  const sorted = [...cur].sort((a, b) => (rank.get(a.id) ?? 1e6 + a.position) - (rank.get(b.id) ?? 1e6 + b.position));
  stages.set(renumber(sorted));
  recordAudit({ module: "Pipeline", action: "updated", target: "Stage order", summary: "Reordered pipeline stages", before: cur.map((s) => s.name), after: sorted.map((s) => s.name), actor });
}

/** Move one stage up (-1) or down (+1). */
export function moveStageBy(id: string, delta: number, actor = getActor()) {
  const ids = stages.get().map((s) => s.id as string);
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  reorderStages(ids, actor);
}

export function resetPipeline(actor = getActor()) {
  stages.reset();
  required.reset();
  recordAudit({ module: "Pipeline", action: "reset", target: "Pipeline", summary: "Pipeline restored to defaults", actor });
}

/* ---------- Required fields per stage ---------- */

/** Human labels for the built-in required-field keys. Keys from the field registry that are not listed show their own label. */
export const REQUIRED_FIELD_LABELS: Record<string, string> = {
  policyNo: "Policy number",
  service: "Service / procedure",
  amount: "Claim amount",
  eligibility: "Eligibility verified",
  preauthRef: "Pre-auth reference",
  submissionRef: "Submission reference",
  payerClaimNo: "Payer claim number",
  denialReason: "Denial reason",
  paidAmount: "Paid amount",
  paidDate: "Paid date",
  codes: "Diagnosis / procedure codes",
};

/**
 * Defaults per MA's claim examples: Verify needs the policy; Pre-auth needs eligibility; Ready to submit needs the
 * pre-auth ref (cashless India only, see claimFields.fieldApplies) and the service; With payer needs a submission ref;
 * Rejected needs a reason; Closed and Patient balance need paid amount and date.
 */
export const DEFAULT_REQUIRED: Record<string, string[]> = {
  to_verify: ["policyNo"],
  preauth: ["eligibility"],
  ready_to_submit: ["preauthRef", "service"],
  with_payer: ["submissionRef"],
  rejected: ["denialReason"],
  patient_balance: ["paidAmount", "paidDate"],
  closed: ["paidAmount", "paidDate"],
};

/** Per-stage required field keys (defaults merged with user edits). */
export const useRequiredByStage = () => {
  const edits = required.use();
  return { ...DEFAULT_REQUIRED, ...edits } as Record<string, string[]>;
};
/** Field keys required to enter a stage. */
export const getRequired = (stageId: string): string[] => required.get()[stageId] ?? DEFAULT_REQUIRED[stageId] ?? [];

export function setRequired(stageId: string, keys: string[], actor = getActor()) {
  const before = getRequired(stageId);
  const uniq = [...new Set(keys)];
  required.set({ ...required.get(), [stageId]: uniq });
  recordAudit({ module: "Pipeline", action: "updated", target: `Required fields: ${stageLabel(stageId)}`, summary: `Required fields for "${stageLabel(stageId)}" changed`, before, after: uniq, actor });
}
export function resetRequired() {
  required.reset();
}
