import { useSyncExternalStore } from "react";
import type { ClaimCase } from "./types";
import { buildSeed } from "./seed";
import { applyAction, type ActionKey, type Payload } from "./actions";
import { caseFromRaise, type RaisePayload } from "./intake";
import { send } from "../lib/bridge";

/** Bump when the shape of a case changes, so stale saved data is not loaded. */
const KEY = "rcm_ma_state_v2";
/** Seed deadlines are relative to load time, so refresh the demo after a working session. */
const MAX_AGE_MS = 8 * 3_600_000;

interface State {
  seededAt: number;
  cases: ClaimCase[];
}

function persist(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: demo still works for this session */
  }
}

function fresh(): State {
  const now = Date.now();
  const s: State = { seededAt: now, cases: buildSeed(now) };
  persist(s);
  return s;
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (Date.now() - s.seededAt < MAX_AGE_MS) return s;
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

export function assignCases(ids: string[], staffId: string | null) {
  const set = new Set(ids);
  state = { ...state, cases: state.cases.map((c) => (set.has(c.id) ? { ...c, assignedTo: staffId } : c)) };
  emit();
}

export function runAction(id: string, key: ActionKey, payload: Payload, actor: string) {
  const now = Date.now();
  state = { ...state, cases: state.cases.map((c) => (c.id === id ? applyAction(c, key, payload, now, actor) : c)) };
  emit();
  const after = state.cases.find((c) => c.id === id);
  if (after) syncCase(after);
}

/** Tell MA where a linked case stands. Safe to call any time; MA applies it idempotently. */
export function syncCase(c: ClaimCase) {
  if (!c.externalId) return;
  send({
    kind: "team.sync",
    externalId: c.externalId,
    caseId: c.id,
    stage: c.stage,
    verified: !!c.checklist.find((i) => i.label === "Eligibility verified")?.done,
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
  if (existing) return syncCase(existing);
  const c = caseFromRaise(p, Date.now());
  state = { ...state, cases: [c, ...state.cases] };
  emit();
  syncCase(c);
}

/** The clinic answered a request, or sent a message, in MA. */
export function fromClinic(externalId: string, kind: "response" | "message", d: { requestId?: string; file?: string; text?: string }) {
  const target = state.cases.find((c) => c.externalId === externalId);
  if (!target) return;
  if (kind === "response") {
    runAction(target.id, "simulate_clinic", { requestId: d.requestId ?? "", file: d.file ?? "", text: d.text ?? "" }, "Clinic");
  } else {
    const now = Date.now();
    state = {
      ...state,
      cases: state.cases.map((c) =>
        c.id === target.id ? { ...c, events: [...c.events, { id: `${c.id}-${now}-m`, at: now, actor: "Clinic", kind: "clinic" as const, text: `Message: ${d.text}` }] } : c,
      ),
    };
    emit();
  }
}

export function resetDemo() {
  state = fresh();
  listeners.forEach((l) => l());
  send({ kind: "hello", from: "rcm-ma" });
}
