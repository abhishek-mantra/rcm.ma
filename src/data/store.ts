import { useMemo, useSyncExternalStore } from "react";
import type { Activity, ActivityType, BridgeDoc, CaseEvent, ClaimCase, ClaimType, ClinicAsk, DocKind, StageKey } from "./types";
import { buildSeed } from "./seed";
import { applyAction, moveTo, removeDoc, resolveAskForDoc, type ActionKey, type Payload } from "./actions";
import { emit as bus, on } from "./events";
import { getActor, recordAudit } from "./audit";
import { createStore, onDemoReset, runDemoResets, uid } from "./persist";
import { stageById, stageLabel } from "./pipeline";
import { applyFieldValues, getMissingRequired, type MissingField } from "./claimFields";
import { CLINICS, PAYERS, staffById } from "./refdata";
import { caseFromRaise, mergeRaise, type RaisePayload } from "./intake";
import { addDocuments, normDoc, sampleDocsFor } from "./documents";
import { itemByKey, upgradeCase } from "./checklist";
import { send } from "../lib/bridge";

/** Bump when the shape of a case changes, so stale saved data is not loaded. */
const KEY = "rcm_ma_state_v2";
/** File contents of documents, by doc id, kept apart so the main state stays small. */
const DOCS_KEY = "rcm_ma_docs_v1";
/** Seed deadlines are relative to load time, so refresh the demo after a working session. */
const MAX_AGE_MS = 8 * 3_600_000;

/** 3: checklists follow the case's region and claim type. Older saved states keep only the cases raised from MA (upgraded in place); seed cases are rebuilt. */
const VERSION = 3;

interface State {
  seededAt: number;
  cases: ClaimCase[];
  version?: number;
}

function persist(s: State) {
  try {
    const urls: Record<string, string> = {};
    const light: State = {
      ...s,
      cases: s.cases.map((c) => ({
        ...c,
        documents: (c.documents ?? []).map(({ dataUrl, ...d }) => {
          if (dataUrl) urls[d.id] = dataUrl;
          return d;
        }),
      })),
    };
    localStorage.setItem(KEY, JSON.stringify(light));
    try {
      localStorage.setItem(DOCS_KEY, JSON.stringify(urls));
    } catch {
      /* storage full: previews are lost after a reload, the rest still works */
    }
  } catch {
    /* storage unavailable: demo still works for this session */
  }
}

/** Puts file contents back on documents, and gives cases saved before documents existed a documents list. */
function hydrate(s: State): State {
  let urls: Record<string, string> = {};
  try {
    urls = JSON.parse(localStorage.getItem(DOCS_KEY) ?? "{}");
  } catch {
    /* no saved files */
  }
  return {
    ...s,
    cases: s.cases.map((c0) => {
      // Cases saved before profiles keep their checklist; their items just get keys.
      const c = upgradeCase(c0);
      if (!Array.isArray(c.documents)) {
        const bare = { ...c, documents: [] as BridgeDoc[] };
        return c.externalId ? bare : { ...bare, documents: sampleDocsFor(bare, c.raisedAt) };
      }
      return { ...c, documents: c.documents.map((d) => (d.dataUrl || !urls[d.id] ? d : { ...d, dataUrl: urls[d.id] })) };
    }),
  };
}

function fresh(): State {
  return freshWith([]);
}

function freshWith(kept: ClaimCase[]): State {
  const now = Date.now();
  const s: State = { seededAt: now, cases: [...kept, ...buildSeed(now)], version: VERSION };
  persist(s);
  return s;
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (Date.now() - s.seededAt < MAX_AGE_MS) {
        const h = hydrate(s);
        if (s.version === VERSION) return h;
        // Saved before profiles: rebuild the seed cases with their proper checklists, keep the claims raised from MA.
        return freshWith(h.cases.filter((c) => c.externalId));
      }
    }
  } catch {
    /* fall through to a fresh seed */
  }
  return fresh();
}

let state = load();
const listeners = new Set<() => void>();

function emit() {
  persist(state);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useCases = () => useSyncExternalStore(subscribe, () => state.cases);
export const useCase = (id: string | undefined) => useSyncExternalStore(subscribe, () => state.cases.find((c) => c.id === id));

/* ---------- Reading cases ---------- */

export const getCases = () => state.cases;
export const getCase = (id: string) => state.cases.find((c) => c.id === id);

/* ---------- Stage-move log ---------- */

/** Why a claim changed stage. */
export type MoveCause = "manual" | "rule" | "action" | "import" | "bridge";

/** One row of the stage-move history (MA `mantra_stage_moves_log_v1`). */
export interface StageMove {
  id: string;
  caseId: string;
  from: StageKey;
  to: StageKey;
  cause: MoveCause;
  actor: string;
  at: number;
  ruleId?: string;
  ruleName?: string;
  /** Set when this move was undone. */
  revertedAt?: number;
  /** Set on the move that undid another one. */
  undoOf?: string;
}

const MOVES_CAP = 500;
/** Storage key: rcm_ma_moves_v1. Newest first. */
const moves = createStore<StageMove[]>("rcm_ma_moves_v1", () => []);
export const getMoveLog = (caseId?: string) => (caseId ? moves.get().filter((m) => m.caseId === caseId) : moves.get());
/** Stage-move history, newest first, optionally for one claim. */
export function useMoveLog(caseId?: string): StageMove[] {
  const all = moves.use();
  return useMemo(() => (caseId ? all.filter((m) => m.caseId === caseId) : all), [all, caseId]);
}

interface MoveMeta {
  ruleId?: string;
  ruleName?: string;
  undoOf?: string;
}

/** Writes the StageMove, the audit entry, and emits claim.stage_exited / claim.stage_entered. Called after the case is already updated. */
function logMove(from: ClaimCase, to: ClaimCase, cause: MoveCause, actor: string, meta: MoveMeta = {}) {
  const move: StageMove = { id: uid("mv"), caseId: to.id, from: from.stage, to: to.stage, cause, actor, at: Date.now(), ...meta };
  moves.set([move, ...moves.get()].slice(0, MOVES_CAP));
  recordAudit({
    module: "Claims",
    action: meta.undoOf ? "reverted" : "stage_moved",
    target: to.id,
    summary: `${to.id} ${stageLabel(from.stage)} → ${stageLabel(to.stage)} (${cause}${meta.ruleName ? `: ${meta.ruleName}` : ""})`,
    before: { stage: from.stage },
    after: { stage: to.stage },
    actor,
  });
  const payload = { caseId: to.id, patient: to.patient, clinicId: to.clinicId, from: from.stage, to: to.stage, cause, actor, moveId: move.id, ruleId: meta.ruleId };
  bus("claim.stage_exited", payload);
  bus("claim.stage_entered", payload);
}

/** Replace one case through `produce`, log a StageMove if its stage changed, then push to MA. Event handlers may further change the case. */
function commitCase(id: string, produce: (c: ClaimCase) => ClaimCase, cause: MoveCause, actor: string, meta?: MoveMeta): ClaimCase | undefined {
  const before = state.cases.find((c) => c.id === id);
  if (!before) return undefined;
  const after = produce(before);
  if (after === before) return before;
  state = { ...state, cases: state.cases.map((c) => (c.id === id ? after : c)) };
  emit();
  if (after.stage !== before.stage) logMove(before, after, cause, actor, meta);
  const latest = state.cases.find((c) => c.id === id);
  if (latest) syncCase(latest);
  return latest;
}

const ev = (c: ClaimCase, now: number, actor: string, kind: CaseEvent["kind"], text: string): CaseEvent => ({ id: `${c.id}-${now}-${uid("e")}`, at: now, actor, kind, text });

/* ---------- Moving between stages (the one door) ---------- */

export interface MoveOpts {
  actor: string;
  cause: MoveCause;
  /** Field values to save with the move (answers from the Required Fields modal). Keyed by field key. */
  values?: Record<string, unknown>;
  /** Skip the required-field check (it only applies to causes "manual" and "rule" anyway). */
  force?: boolean;
  ruleId?: string;
  ruleName?: string;
  undoOf?: string;
}

export type MoveResult =
  | { ok: true; moved: boolean; case: ClaimCase }
  | { ok: false; error: "not_found" | "unknown_stage" | "missing_required"; message: string; missing?: MissingField[] };

/** getMissingRequired(case, targetStage): required fields for entering the stage that the case does not have (MissingField[] = {key, label}). */
export { getMissingRequired };

/**
 * Move a claim to a stage. Every stage change goes through here (or through runAction, which logs with cause "action").
 *  - same stage: no-op ({ ok: true, moved: false }); nothing is logged
 *  - manual / rule moves are blocked when required fields are still missing after `opts.values` are applied
 *    (nothing is saved then; the UI opens the Required Fields modal and calls again with values)
 *  - on success: stage, ball and due date are updated, `values` are saved, a StageMove and a "Stage moved to X" timeline
 *    event are written, an audit entry is added, claim.stage_exited / claim.stage_entered are emitted, MA is told.
 */
export function moveStage(caseId: string, targetStage: StageKey, opts: MoveOpts): MoveResult {
  const c0 = getCase(caseId);
  if (!c0) return { ok: false, error: "not_found", message: "Claim not found" };
  if (!stageById(targetStage)) return { ok: false, error: "unknown_stage", message: `Unknown stage ${targetStage}` };
  const now = Date.now();
  const withValues = opts.values && Object.keys(opts.values).length ? applyFieldValues(c0, opts.values, now) : c0;
  if (c0.stage === targetStage) {
    if (withValues !== c0) commitCase(caseId, () => withValues, opts.cause, opts.actor);
    return { ok: true, moved: false, case: getCase(caseId)! };
  }
  if (!opts.force && (opts.cause === "manual" || opts.cause === "rule")) {
    const missing = getMissingRequired(withValues, targetStage);
    if (missing.length) return { ok: false, error: "missing_required", missing, message: `Required: ${missing.map((m) => m.label).join(", ")}` };
  }
  const fromStage = c0.stage;
  const after = commitCase(
    caseId,
    (c) => {
      const base = withValues === c0 ? c : withValues;
      let next = moveTo(base, targetStage, now);
      next = { ...next, resumeStage: targetStage === "waiting_clinic" && fromStage === "payer_query" ? "payer_query" : fromStage === "waiting_clinic" ? undefined : next.resumeStage };
      return { ...next, events: [...next.events, ev(next, now, opts.actor, opts.cause === "manual" ? "team" : "system", `Stage moved to ${stageLabel(targetStage)}${opts.ruleName ? ` (rule: ${opts.ruleName})` : ""}`)] };
    },
    opts.cause,
    opts.actor,
    { ruleId: opts.ruleId, ruleName: opts.ruleName, undoOf: opts.undoOf },
  );
  if (opts.values) for (const [field, value] of Object.entries(opts.values)) bus("field.updated", { caseId, field, value, actor: opts.actor });
  return { ok: true, moved: true, case: after ?? getCase(caseId)! };
}

/** Undo a stage move: puts the claim back where it was, if it has not moved again since. */
export function undoMove(moveId: string, actor = getActor()): { ok: boolean; message: string } {
  const m = moves.get().find((x) => x.id === moveId);
  if (!m) return { ok: false, message: "Move not found" };
  if (m.revertedAt) return { ok: false, message: "Already undone" };
  const c = getCase(m.caseId);
  if (!c) return { ok: false, message: "Claim not found" };
  if (c.stage !== m.to) return { ok: false, message: "The claim has moved on since" };
  const r = moveStage(m.caseId, m.from, { actor, cause: "manual", force: true, undoOf: m.id });
  if (!r.ok) return { ok: false, message: r.message };
  moves.set(moves.get().map((x) => (x.id === moveId ? { ...x, revertedAt: Date.now() } : x)));
  return { ok: true, message: `Moved back to ${stageLabel(m.from)}` };
}

/* ---------- Case edits ---------- */

/** Assign (or unassign with null) cases. Emits claim.assigned per changed case; audited. */
export function assignCases(ids: string[], staffId: string | null, actor = getActor()) {
  const set = new Set(ids);
  const now = Date.now();
  const changed: { c: ClaimCase; from: string | null }[] = [];
  state = {
    ...state,
    cases: state.cases.map((c) => {
      if (!set.has(c.id) || c.assignedTo === staffId) return c;
      changed.push({ c, from: c.assignedTo });
      const who = staffId ? staffById(staffId)?.name ?? staffId : null;
      return { ...c, assignedTo: staffId, events: [...c.events, ev(c, now, actor, "team", who ? `Assigned to ${who}` : "Unassigned")] };
    }),
  };
  if (!changed.length) return;
  emit();
  for (const { c, from } of changed) {
    recordAudit({
      module: "Claims",
      action: staffId ? "assigned" : "unassigned",
      target: c.id,
      summary: staffId ? `${c.id} assigned to ${staffById(staffId)?.name ?? staffId}` : `${c.id} unassigned`,
      before: { assignedTo: from },
      after: { assignedTo: staffId },
      actor,
    });
    bus("claim.assigned", { caseId: c.id, patient: c.patient, from, to: staffId, actor });
  }
  changed.forEach(({ c }) => {
    const latest = getCase(c.id);
    if (latest) syncCase(latest);
  });
}

/** Edit basic case details from the claim drawer (policy no., service, amount). Emits field.updated per changed field. */
export function updateCase(id: string, patch: Partial<Pick<ClaimCase, "policyNo" | "service" | "amount">>, actor = getActor()) {
  const before = getCase(id);
  state = { ...state, cases: state.cases.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
  emit();
  if (!before) return;
  for (const [field, value] of Object.entries(patch)) if ((before as any)[field] !== value) bus("field.updated", { caseId: id, field, value, actor });
}

/** Save values of fields by key (custom fields, required-field answers). Mirrors known keys onto the case; emits field.updated. */
export function setFieldValues(id: string, values: Record<string, unknown>, actor = getActor()) {
  const now = Date.now();
  commitCase(id, (c) => applyFieldValues(c, values, now), "manual", actor);
  for (const [field, value] of Object.entries(values)) bus("field.updated", { caseId: id, field, value, actor });
}

/** Add an entry to a claim activity feed (comment, call, email, note, document, activity). */
export function addActivity(caseId: string, a: { type: ActivityType; text: string; author?: string }): Activity | null {
  const text = a.text.trim();
  if (!text || !getCase(caseId)) return null;
  const entry: Activity = { id: uid("act"), type: a.type, text, author: a.author ?? getActor(), at: Date.now() };
  state = { ...state, cases: state.cases.map((c) => (c.id === caseId ? { ...c, activities: [...(c.activities ?? []), entry] } : c)) };
  emit();
  return entry;
}

/** Add a request to the clinic WITHOUT changing the stage (used by automations when the stage does not allow the Ask clinic action). */
export function addAsk(caseId: string, a: { title: string; detail: string; docKind?: DocKind }, actor = getActor()): ClinicAsk | null {
  if (!getCase(caseId)) return null;
  const now = Date.now();
  const ask: ClinicAsk = { id: uid(`${caseId}-ask`), title: a.title, detail: a.detail, at: now, ...(a.docKind ? { docKind: a.docKind } : {}) };
  commitCase(caseId, (c) => ({ ...c, asks: [...(c.asks ?? []), ask], events: [...c.events, ev(c, now, actor, "team", `Asked clinic (${a.title}): ${a.detail}`)] }), "action", actor);
  return ask;
}

/**
 * Run a manual action (Verify, Submit, ...). Any stage change it causes is logged like a move, with cause "action"
 * (rules pass cause "rule" and their ruleId so history stays attributable).
 */
export function runAction(id: string, key: ActionKey, payload: Payload, actor: string, opts: { cause?: MoveCause; ruleId?: string; ruleName?: string } = {}) {
  const now = Date.now();
  return commitCase(id, (c) => applyAction(c, key, payload, now, actor), opts.cause ?? "action", actor, { ruleId: opts.ruleId, ruleName: opts.ruleName });
}

/** Tell MA where a linked case stands. Safe to call any time; MA applies it idempotently. */
export function syncCase(c: ClaimCase) {
  if (!c.externalId) return;
  send({
    kind: "team.sync",
    externalId: c.externalId,
    caseId: c.id,
    stage: c.stage,
    verified: !!itemByKey(c.checklist, "elig")?.done,
    approved: c.decision?.approved ?? 0,
    note: c.note ?? null,
    asks: c.asks ?? [],
    events: c.events.slice(-12),
    missing: c.readiness.missing,
  });
}

export const syncAll = () => state.cases.forEach(syncCase);

/** A clinic raised a claim in MA. Creates the case once; later messages for it are ignored. */
export function intake(p: RaisePayload) {
  const existing = state.cases.find((c) => c.externalId === p.externalId);
  if (existing) {
    const merged = mergeRaise(existing, p, Date.now());
    if (merged !== existing) commitCase(existing.id, () => merged, "import", "MA");
    return;
  }
  const c = caseFromRaise(p, Date.now());
  state = { ...state, cases: [c, ...state.cases] };
  emit();
  syncCase(c);
  recordAudit({ module: "Claims", action: "created", target: c.id, summary: `${c.id} raised from MA for ${c.patient}`, actor: "MA" });
  bus("claim.created", { caseId: c.id, patient: c.patient, clinicId: c.clinicId, externalId: c.externalId });
}

/** The clinic answered a request, or sent a message, in MA. */
export function fromClinic(externalId: string, kind: "response" | "message", d: { requestId?: string; file?: string; document?: BridgeDoc; text?: string }) {
  const target = state.cases.find((c) => c.externalId === externalId);
  if (!target) return;
  const doc = kind === "response" ? normDoc(d.document, Date.now()) : null;
  if (doc) {
    receiveDocument(target.id, doc, d.requestId, d.text);
  } else if (kind === "response") {
    const hadOpen = (target.asks ?? []).some((a) => !a.resolved);
    runAction(target.id, "simulate_clinic", { requestId: d.requestId ?? "", file: d.file ?? "", text: d.text ?? "" }, "Clinic", { cause: "bridge" });
    if (hadOpen) bus("claim.ask_answered", { caseId: target.id, patient: target.patient, askId: d.requestId });
    bus("clinic.message", { caseId: target.id, patient: target.patient, text: d.text ?? d.file ?? "Replied", kind: "response" });
  } else {
    const now = Date.now();
    commitCase(target.id, (c) => ({ ...c, events: [...c.events, ev(c, now, "Clinic", "clinic", `Message: ${d.text}`)] }), "bridge", "Clinic");
    bus("clinic.message", { caseId: target.id, patient: target.patient, text: d.text ?? "", kind: "message" });
  }
}

/** The clinic sent a document (from MA, or the demo control): add it, tick its checklist item, resolve the ask it answers. */
export function receiveDocument(caseId: string, doc: BridgeDoc, requestId?: string, text?: string) {
  const now = Date.now();
  const before = getCase(caseId);
  const openBefore = (before?.asks ?? []).filter((a) => !a.resolved).length;
  const after = commitCase(caseId, (c) => resolveAskForDoc(addDocuments(c, [doc], now), doc, requestId, text, now), "bridge", "Clinic");
  if (!before || !after) return;
  bus("claim.document_received", { caseId, patient: before.patient, docId: doc.id, docName: doc.name, kind: doc.kind });
  if ((after.asks ?? []).filter((a) => !a.resolved).length < openBefore) bus("claim.ask_answered", { caseId, patient: before.patient, askId: requestId });
}

/** The team removed a document (illegible or wrong). */
export function removeDocument(caseId: string, docId: string, reason: string, actor: string) {
  const now = Date.now();
  const doc = getCase(caseId)?.documents.find((d) => d.id === docId);
  commitCase(caseId, (c) => removeDoc(c, docId, reason, actor, now), "action", actor);
  if (doc) recordAudit({ module: "Documents", action: "deleted", target: `${caseId}: ${doc.name}`, summary: `Removed ${doc.name} from ${caseId}: ${reason}`, before: { name: doc.name, kind: doc.kind }, actor });
}

/* ---------- SLA breaches (60 s tick) ---------- */

/** Keys "caseId:stage" that already raised sla.breached, so each case breaches once per stage. Storage: rcm_ma_sla_fired_v1. */
const slaFired = createStore<string[]>("rcm_ma_sla_fired_v1", () => []);

/** Emit sla.breached once for every open claim whose deadline passed. Returns the case ids that fired. */
export function checkSla(now = Date.now()): string[] {
  const fired = new Set(slaFired.get());
  const hit: ClaimCase[] = [];
  for (const c of state.cases) {
    if (c.dueAt === null || c.dueAt >= now || c.ball === "none") continue;
    const k = `${c.id}:${c.stage}`;
    if (fired.has(k)) continue;
    fired.add(k);
    hit.push(c);
  }
  if (!hit.length) return [];
  slaFired.set([...fired].slice(-2000));
  for (const c of hit) bus("sla.breached", { caseId: c.id, patient: c.patient, stage: c.stage, dueAt: c.dueAt, assignedTo: c.assignedTo });
  return hit.map((c) => c.id);
}

/* ---------- Pipeline edits that touch cases ---------- */

// Deleting a custom stage re-homes its claims in the replacement stage (history is logged as cause "action").
on("pipeline.stage_removed", (e) => {
  const { stageId, replacementId, actor } = e.payload as { stageId: string; replacementId: string; actor: string };
  state.cases.filter((c) => c.stage === stageId).forEach((c) => moveStage(c.id, replacementId, { actor: actor ?? "System", cause: "action", force: true }));
});

/* ---------- Reset ---------- */

/** Fresh seed cases, and every other store (moves, audit, notifications, automations, team, pipeline...) back to defaults. */
export function resetDemo() {
  state = fresh();
  listeners.forEach((l) => l());
  runDemoResets();
  send({ kind: "hello", from: "rcm-ma" });
}

// Other tabs: reload cases when they change.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try {
      state = hydrate(JSON.parse(e.newValue) as State);
      listeners.forEach((l) => l());
    } catch {
      /* ignore a half-written value */
    }
  });
}

/* ---------- Manual claim creation (Claims page "+ New claim") ---------- */

export interface ManualClaimInput {
  clinicId: string;
  payerId: string;
  patient: string;
  doctor: string;
  service: string;
  policyNo: string;
  amount: number;
  claimType?: ClaimType;
  raisedAt?: number;
  assignedTo?: string | null;
  /** Extra field values by key (custom fields, date of service ...), saved on the case. */
  values?: Record<string, unknown>;
}

/** Create a claim by hand (no MA link). Stage "new", checklist per region / claim type / payer. Audited; emits claim.created. */
export function createManualClaim(i: ManualClaimInput, actor = getActor()): ClaimCase {
  const now = Date.now();
  const clinic = CLINICS.find((x) => x.id === i.clinicId) ?? CLINICS[0];
  const payer = PAYERS.find((x) => x.id === i.payerId) ?? PAYERS.find((p) => p.country === clinic.country) ?? PAYERS[0];
  let n = "";
  do n = String(Math.floor(10000 + Math.random() * 89999));
  while (state.cases.some((c) => c.id === `RQ-${n}`));
  const none = { policy: false, card: false, note: false, bill: false, codes: false, discharge: false, reports: false, kyc: false };
  let c = caseFromRaise(
    { externalId: `manual-${n}`, claimNumber: n, clinicName: clinic.name, country: clinic.country, claimType: i.claimType, patient: i.patient, doctor: i.doctor, service: i.service, payerName: payer.name, policyNo: i.policyNo, amount: i.amount, raisedAt: i.raisedAt ?? now, has: none, codes: [], billLines: [] },
    now,
  );
  c = {
    ...c,
    externalId: undefined,
    clinicId: clinic.id,
    payerId: payer.id,
    assignedTo: i.assignedTo ?? null,
    events: c.events.map((e, k) => (k === 0 ? { ...e, actor, kind: "team" as const, text: `Claim created manually by ${actor}` } : e)),
  };
  if (i.values && Object.keys(i.values).length) c = applyFieldValues(c, i.values, now);
  state = { ...state, cases: [c, ...state.cases] };
  emit();
  recordAudit({ module: "Claims", action: "created", target: c.id, summary: `${c.id} created manually for ${c.patient}`, actor });
  bus("claim.created", { caseId: c.id, patient: c.patient, clinicId: c.clinicId });
  return c;
}
