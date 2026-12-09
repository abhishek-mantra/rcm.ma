import { useMemo } from "react";
import { on } from "./events";
import { createStore, uid } from "./persist";
import { getCase } from "./store";
import { stageLabel } from "./pipeline";
import { staffById } from "./refdata";

/**
 * notifications.ts: in-app notification store (MA bell + drawer). Storage key: rcm_ma_notifs_v1 (cap 200).
 *
 *   notify({ type, title, message, targetUserId?, link?, caseId? })   add one
 *   useNotifications(userId?)  -> { items (newest first), unread }   items for that person (untargeted ones are for everyone)
 *   markRead(id), markAll(userId?), clearNotifications(userId?)
 *
 * Generated automatically from bus events once `initDataLayer()` has run (see init.ts):
 * stage change, clinic uploaded a document, clinic message/reply, ask answered, SLA breach, claim assigned, claim created.
 * `targetUserId` is a staff/team-member id (priya, rahul ...). Event listeners run in the tab where the thing happened.
 */
export type NotificationType = "claim" | "task" | "chat" | "billing" | "reminder" | "system";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  at: number;
  read: boolean;
  /** App route to open, e.g. /claims/EM-1051. */
  link?: string;
  caseId?: string;
  /** Staff / team-member id this is for; missing means everyone. */
  targetUserId?: string;
}

const CAP = 200;
const store = createStore<AppNotification[]>("rcm_ma_notifs_v1", () => []);

export function notify(n: { type: NotificationType; title: string; message: string; targetUserId?: string; link?: string; caseId?: string }): AppNotification {
  const item: AppNotification = { id: uid("ntf"), at: Date.now(), read: false, ...n, link: n.link ?? (n.caseId ? `/claims/${n.caseId}` : undefined) };
  store.set([item, ...store.get()].slice(0, CAP));
  return item;
}

const mine = (n: AppNotification, userId?: string) => !userId || !n.targetUserId || n.targetUserId === userId;

export function useNotifications(userId?: string): { items: AppNotification[]; unread: number } {
  const all = store.use();
  return useMemo(() => {
    const items = all.filter((n) => mine(n, userId));
    return { items, unread: items.filter((n) => !n.read).length };
  }, [all, userId]);
}

export const getNotifications = (userId?: string) => store.get().filter((n) => mine(n, userId));
export const markRead = (id: string) => store.set(store.get().map((n) => (n.id === id ? { ...n, read: true } : n)));
export const markAll = (userId?: string) => store.set(store.get().map((n) => (mine(n, userId) ? { ...n, read: true } : n)));
/** Clear history (for one person: their targeted ones plus the shared ones they can see). */
export const clearNotifications = (userId?: string) => store.set(userId ? store.get().filter((n) => !mine(n, userId)) : []);

/* ---------- Generated from events ---------- */

const assigneeOf = (caseId: string) => getCase(caseId)?.assignedTo ?? undefined;
let started = false;

/** Subscribe the generators to the event bus. Idempotent; called by initDataLayer(). */
export function startNotificationListeners() {
  if (started) return;
  started = true;

  on("claim.created", (e) => {
    const p = e.payload;
    notify({ type: "claim", title: "New claim raised", message: `${p.patient} (${p.caseId}) arrived from the clinic.`, caseId: p.caseId });
  });

  on("claim.stage_entered", (e) => {
    const p = e.payload;
    const target = assigneeOf(p.caseId);
    if (!target) return;
    // Do not tell people about their own manual moves.
    if (p.cause === "manual" && staffById(target)?.name === p.actor) return;
    notify({ type: "claim", title: `Stage moved to ${stageLabel(p.to)}`, message: `${p.caseId} (${p.patient}) moved from ${stageLabel(p.from)} (${p.cause}${p.actor ? `, ${p.actor}` : ""}).`, caseId: p.caseId, targetUserId: target });
  });

  on("claim.document_received", (e) => {
    const p = e.payload;
    notify({ type: "claim", title: "Clinic uploaded a document", message: `${p.docName} for ${p.caseId} (${p.patient}).`, caseId: p.caseId, targetUserId: assigneeOf(p.caseId) });
  });

  on("clinic.message", (e) => {
    const p = e.payload;
    notify({ type: "chat", title: p.kind === "response" ? "Clinic replied" : "Clinic message", message: `${p.caseId} (${p.patient}): ${String(p.text).slice(0, 140)}`, caseId: p.caseId, targetUserId: assigneeOf(p.caseId) });
  });

  on("claim.ask_answered", (e) => {
    const p = e.payload;
    notify({ type: "task", title: "Ask answered", message: `The clinic answered your request on ${p.caseId} (${p.patient}).`, caseId: p.caseId, targetUserId: assigneeOf(p.caseId) });
  });

  on("sla.breached", (e) => {
    const p = e.payload;
    notify({ type: "reminder", title: "SLA breached", message: `${p.caseId} (${p.patient}) is past its deadline in ${stageLabel(p.stage)}.`, caseId: p.caseId, targetUserId: p.assignedTo ?? undefined });
  });

  on("claim.assigned", (e) => {
    const p = e.payload;
    if (!p.to) return;
    notify({ type: "task", title: "Claim assigned to you", message: `${p.caseId} (${p.patient}) was assigned to you${p.actor ? ` by ${p.actor}` : ""}.`, caseId: p.caseId, targetUserId: p.to });
  });
}
