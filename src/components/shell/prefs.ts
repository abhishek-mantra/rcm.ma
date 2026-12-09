import type { AppNotification } from "../../data/notifications";
import { notifEnabled, useNotifPrefs } from "../settings/notifPrefs";

/** Per-type notification preferences (Settings > Notifications). Call inside components so they re-render on change. */
export function useAllowedItems(items: AppNotification[]): AppNotification[] {
  const prefs = useNotifPrefs();
  return items.filter((n) => prefs[n.type] !== false);
}
export { notifEnabled };
