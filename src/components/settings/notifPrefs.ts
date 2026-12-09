import { useSyncExternalStore } from "react";
import type { NotificationType } from "../../data/notifications";

/**
 * Per-type notification preferences (Settings > Notifications). Stored in localStorage `rcm_ma_notif_prefs_v1`.
 * The bell reads `getNotifPrefs()` / `notifEnabled(type)` to hide types the person switched off.
 */
export const NOTIF_PREFS_KEY = "rcm_ma_notif_prefs_v1";
export type NotifPrefs = Record<NotificationType, boolean>;

export const NOTIF_TYPES: { key: NotificationType; label: string; description: string }[] = [
  { key: "claim", label: "Claim updates", description: "Stage changes, new claims and assignments." },
  { key: "task", label: "Tasks and requests", description: "Asks sent to clinics and answers coming back." },
  { key: "chat", label: "Clinic messages", description: "Messages and replies from clinics." },
  { key: "billing", label: "Billing", description: "Payments, remittances and patient balances." },
  { key: "reminder", label: "SLA reminders", description: "Deadlines that are close or already breached." },
  { key: "system", label: "System", description: "Automation failures and other system notices." },
];

const defaults = (): NotifPrefs => ({ claim: true, task: true, chat: true, billing: true, reminder: true, system: true });

function load(): NotifPrefs {
  try {
    const raw = localStorage.getItem(NOTIF_PREFS_KEY);
    if (raw) return { ...defaults(), ...(JSON.parse(raw) as Partial<NotifPrefs>) };
  } catch {
    /* defaults */
  }
  return defaults();
}

let state = load();
const listeners = new Set<() => void>();
const commit = (next: NotifPrefs) => {
  state = next;
  try {
    localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
};

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === NOTIF_PREFS_KEY) {
      state = load();
      listeners.forEach((l) => l());
    }
  });
}

export const getNotifPrefs = (): NotifPrefs => state;
export const notifEnabled = (type: NotificationType) => state[type] !== false;
export const setNotifPref = (type: NotificationType, on: boolean) => commit({ ...state, [type]: on });
export const resetNotifPrefs = () => commit(defaults());
export const useNotifPrefs = (): NotifPrefs =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
