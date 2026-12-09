import { useSyncExternalStore } from "react";
import type { BridgeDoc, ClaimCase } from "./types";
import { buildSeed } from "./seed";
import { applyAction, removeDoc, resolveAskForDoc, type ActionKey, type Payload } from "./actions";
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

export function assignCases(ids: string[], staffId: string | null) {
  const set = new Set(ids);
  state = { ...state, cases: state.cases.map((c) => (set.has(c.id) ? { ...c, assignedTo: staffId } : c)) };
  emit();
}

/** Edit basic case details from the claim drawer (policy no., service, amount). */
export function updateCase(id: string, patch: Partial<Pick<ClaimCase, "policyNo" | "service" | "amount">>) {
  state = { ...state, cases: state.cases.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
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
    if (merged !== existing) {
      state = { ...state, cases: state.cases.map((c) => (c === existing ? merged : c)) };
      emit();
    }
    return syncCase(merged);
  }
  const c = caseFromRaise(p, Date.now());
  state = { ...state, cases: [c, ...state.cases] };
  emit();
  syncCase(c);
}

/** The clinic answered a request, or sent a message, in MA. */
export function fromClinic(externalId: string, kind: "response" | "message", d: { requestId?: string; file?: string; document?: BridgeDoc; text?: string }) {
  const target = state.cases.find((c) => c.externalId === externalId);
  if (!target) return;
  const doc = kind === "response" ? normDoc(d.document, Date.now()) : null;
  if (doc) {
    receiveDocument(target.id, doc, d.requestId, d.text);
  } else if (kind === "response") {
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

/** The clinic sent a document (from MA, or the demo control): add it, tick its checklist item, resolve the ask it answers. */
export function receiveDocument(caseId: string, doc: BridgeDoc, requestId?: string, text?: string) {
  const now = Date.now();
  state = { ...state, cases: state.cases.map((c) => (c.id === caseId ? resolveAskForDoc(addDocuments(c, [doc], now), doc, requestId, text, now) : c)) };
  emit();
  const after = state.cases.find((c) => c.id === caseId);
  if (after) syncCase(after);
}

/** The team removed a document (illegible or wrong). */
export function removeDocument(caseId: string, docId: string, reason: string, actor: string) {
  const now = Date.now();
  state = { ...state, cases: state.cases.map((c) => (c.id === caseId ? removeDoc(c, docId, reason, actor, now) : c)) };
  emit();
  const after = state.cases.find((c) => c.id === caseId);
  if (after) syncCase(after);
}

export function resetDemo() {
  state = fresh();
  listeners.forEach((l) => l());
  send({ kind: "hello", from: "rcm-ma" });
}
