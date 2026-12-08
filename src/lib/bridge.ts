import { useSyncExternalStore } from "react";

/**
 * Link between MA (the clinic app) and RCM.MA, for the prototype.
 * There is no backend, so the two apps talk through window.postMessage:
 * MA opens RCM.MA from its "Claims team view" button, and RCM.MA talks back through window.opener.
 * Messages are state snapshots, so either side can reload and catch up on the next "hello".
 */
export const BRIDGE = "mantra-bridge";

type Handler = (msg: Record<string, any>) => void;

const subs = new Set<() => void>();
let seenAt = 0;
const emit = () => subs.forEach((s) => s());

/** MA's window: the tab that opened this one, or the page this is embedded in. */
const opener = (): Window | null => {
  try {
    if (window.opener && !window.opener.closed) return window.opener;
    return window.parent !== window ? window.parent : null;
  } catch {
    return null;
  }
};

export function send(msg: Record<string, unknown>): boolean {
  const w = opener();
  if (!w) return false;
  w.postMessage({ app: BRIDGE, v: 1, ...msg }, "*");
  return true;
}

export function startBridge(handler: Handler) {
  window.addEventListener("message", (e) => {
    if (e.source !== opener() || e.data?.app !== BRIDGE) return;
    seenAt = Date.now();
    emit();
    handler(e.data);
  });
  send({ kind: "hello", from: "rcm-ma" });
  window.setInterval(emit, 4000);
}

const snapshot = () => (opener() ? (seenAt ? "linked" : "waiting") : "unlinked");
const subscribe = (l: () => void) => {
  subs.add(l);
  return () => subs.delete(l);
};

/** "linked": MA is open and talking. "waiting": opened from MA, no reply yet. "unlinked": opened on its own. */
export const useLinkStatus = () => useSyncExternalStore(subscribe, snapshot);
