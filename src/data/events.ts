/**
 * events.ts: the single event bus of the data layer.
 *
 *   emit("claim.stage_entered", { caseId, from, to, ... })   synchronous; returns the BusEvent
 *   const off = on("claim.stage_entered", (e) => ...)       local events only (this tab)
 *   on("*", fn, { remote: true })                            also receives events emitted in other tabs
 *
 * Events are mirrored to other tabs through BroadcastChannel. Remote events are only
 * delivered to listeners that opt in with `{ remote: true }` (UI refresh), so side effects such as automations and
 * notifications run once, in the tab where the thing happened. Their persisted state still syncs through the stores.
 *
 * Cascades: `withContext({ depth, chain }, fn)` makes every event emitted inside `fn` carry that depth, the chain of
 * rule ids that led to it and `causeRuleId`. The automations engine uses this for MAX_CHAIN_DEPTH and loop guards.
 */
export type EventType =
  | "claim.created"
  | "claim.stage_entered"
  | "claim.stage_exited"
  | "claim.assigned"
  | "claim.document_received"
  | "claim.ask_answered"
  | "clinic.message"
  | "sla.breached"
  | "field.updated"
  | "pipeline.stage_removed";

export interface BusEvent<P = Record<string, any>> {
  id: string;
  type: EventType;
  at: number;
  /** Convenience copy of payload.caseId. */
  caseId?: string;
  payload: P;
  /** 0 for a user/system event, +1 for every rule cascade. */
  depth: number;
  /** Rule ids that led to this event (loop guard). */
  chain: string[];
  /** The rule that caused this event, if any. */
  causeRuleId?: string;
  /** True when it was emitted in another tab. */
  remote?: boolean;
}

type Handler = (e: BusEvent) => void;
interface Sub {
  type: EventType | "*";
  fn: Handler;
  remote: boolean;
}
const subs = new Set<Sub>();
let seq = 0;
let ctx: { depth: number; chain: string[] } = { depth: 0, chain: [] };

export function withContext<T>(c: { depth: number; chain: string[] }, fn: () => T): T {
  const prev = ctx;
  ctx = c;
  try {
    return fn();
  } finally {
    ctx = prev;
  }
}
export const currentContext = () => ctx;

function deliver(e: BusEvent) {
  for (const s of [...subs]) {
    if (s.type !== "*" && s.type !== e.type) continue;
    if (e.remote && !s.remote) continue;
    try {
      s.fn(e);
    } catch (err) {
      console.error("[events] handler failed", e.type, err);
    }
  }
}

const TAB = Math.random().toString(36).slice(2, 8);
let channel: BroadcastChannel | null = null;
try {
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("rcm_ma_events");
    channel.onmessage = (m) => {
      const e = m.data as BusEvent | undefined;
      if (e && e.type && e.id && !e.id.startsWith(TAB)) deliver({ ...e, remote: true });
    };
  }
} catch {
  channel = null;
}

export function emit<P extends Record<string, any>>(type: EventType, payload: P): BusEvent<P> {
  const e: BusEvent<P> = {
    id: `${TAB}-${Date.now().toString(36)}-${seq++}`,
    type,
    at: Date.now(),
    caseId: typeof payload.caseId === "string" ? payload.caseId : undefined,
    payload,
    depth: ctx.depth,
    chain: ctx.chain,
    causeRuleId: ctx.chain[ctx.chain.length - 1],
  };
  deliver(e);
  try {
    channel?.postMessage(e);
  } catch {
    /* payload not cloneable: skip the mirror */
  }
  return e;
}

/** Subscribe. Returns an unsubscribe function. */
export function on<P = Record<string, any>>(type: EventType | "*", fn: (e: BusEvent<P>) => void, opts: { remote?: boolean } = {}): () => void {
  const s: Sub = { type, fn: fn as Handler, remote: !!opts.remote };
  subs.add(s);
  return () => subs.delete(s);
}
