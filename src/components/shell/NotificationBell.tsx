import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import clsx from "clsx";
import { Bell, BellRing, CheckCheck, CheckCircle2, MessageCircle, Receipt, CheckSquare, Trash2, X, FileText, type LucideIcon } from "lucide-react";
import { clearNotifications, markAll, markRead, useNotifications, type AppNotification, type NotificationType } from "../../data/notifications";
import { useAllowedItems } from "./prefs";
import { timeAgo } from "./access";
import { toast } from "../ui";

const ICON: Record<NotificationType, { Icon: LucideIcon; tile: string }> = {
  claim: { Icon: FileText, tile: "bg-blue-50 text-[#1456f0]" },
  task: { Icon: CheckSquare, tile: "bg-blue-50 text-blue-600" },
  chat: { Icon: MessageCircle, tile: "bg-emerald-50 text-emerald-600" },
  billing: { Icon: Receipt, tile: "bg-amber-50 text-amber-600" },
  reminder: { Icon: BellRing, tile: "bg-amber-50 text-amber-600" },
  system: { Icon: Bell, tile: "bg-slate-100 text-slate-500" },
};

type Tab = "all" | "unread" | "reminders";

/** MA notification dropdown: anchored 380px popover with All / Unread / Reminders. */
export function NotificationBell({ userId }: { userId: string }) {
  const nav = useNavigate();
  const { items: raw } = useNotifications(userId);
  const items = useAllowedItems(raw);
  const unread = items.filter((n) => !n.read).length;
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("all");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener("rcm-open-notifications", h);
    return () => window.removeEventListener("rcm-open-notifications", h);
  }, []);

  const reminders = items.filter((n) => n.type === "reminder");
  const remindersPending = reminders.filter((n) => !n.read).length;
  const shown = tab === "unread" ? items.filter((n) => !n.read) : tab === "reminders" ? reminders : items;

  const click = (n: AppNotification) => {
    markRead(n.id);
    setOpen(false);
    if (n.link) nav(n.link);
  };

  const TABS: { id: Tab; label: string; count?: number; amber?: boolean }[] = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread", count: unread },
    { id: "reminders", label: "Reminders", count: remindersPending, amber: true },
  ];

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label={unread ? `${unread} unread notifications` : "Notifications"} title={unread ? `${unread} unread notification${unread === 1 ? "" : "s"}` : "Notifications"} className="relative w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-500 hover:text-gray-900 cursor-pointer transition-colors">
        <Bell className="h-4 w-4" />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#1E293B] text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="animate-in absolute right-0 top-10 z-50 w-[380px] rounded-2xl border border-gray-200/90 bg-white shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 pt-3 pb-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1E293B]" style={{ fontFamily: "Outfit, sans-serif" }}>Notifications</span>
              {unread > 0 && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1456f0]">{unread} new</span>}
            </div>
            <div className="flex items-center gap-1">
              <button type="button" title="Mark all as read" disabled={unread === 0} onClick={() => (markAll(userId), toast("All notifications marked as read", "info"))} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-default cursor-pointer">
                <CheckCheck className="h-3.5 w-3.5" /> Mark read
              </button>
              <button type="button" title="Clear history" disabled={items.length === 0} onClick={() => (clearNotifications(userId), toast("Notification history cleared", "info"))} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600 disabled:opacity-40 disabled:cursor-default cursor-pointer">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="flex gap-1 px-3 pb-2 border-b border-gray-100">
            {TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => setTab(t.id)} className={clsx("flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer transition-colors", tab === t.id ? "bg-[#1E293B] text-white" : "text-slate-600 hover:bg-slate-100")}>
                {t.label}
                {t.count ? <span className={clsx("rounded-full px-1.5 text-[10px] font-bold", tab === t.id ? "bg-white/20 text-white" : t.amber ? "bg-amber-100 text-amber-700" : "bg-blue-50 text-[#1456f0]")}>{t.count}</span> : null}
              </button>
            ))}
          </div>
          <div className="max-h-[380px] overflow-y-auto divide-y divide-gray-100">
            {shown.length === 0 ? (
              <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
                <CheckCircle2 className="h-6 w-6 text-slate-300" />
                <p className="text-sm font-semibold text-slate-800">{tab === "reminders" ? "No reminders" : "No notifications"}</p>
                <p className="text-xs text-slate-500">{tab === "reminders" ? "SLA deadlines that are close or breached will appear here." : "You're completely caught up with all updates."}</p>
              </div>
            ) : (
              shown.map((n) => {
                const { Icon, tile } = ICON[n.type] ?? ICON.system;
                return (
                  <button key={n.id} type="button" onClick={() => click(n)} className={clsx("flex w-full items-start gap-3 px-4 py-3 text-left cursor-pointer hover:bg-slate-50", !n.read && "bg-blue-50/30")}>
                    <span className={clsx("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl", tile)}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-slate-900">{n.title}</span>
                        {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#1456f0]" />}
                        <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-400">{timeAgo(n.at)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-slate-500">{n.message}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface Popup {
  n: AppNotification;
}

/** Live popup (MA NotificationPopup) for notifications that arrive while the app is open. 8 s, pauses on hover. */
export function NotificationPopups({ userId }: { userId: string }) {
  const nav = useNavigate();
  const { items: raw } = useNotifications(userId);
  const items = useAllowedItems(raw);
  const seen = useRef<Set<string> | null>(null);
  const [popups, setPopups] = useState<Popup[]>([]);

  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(items.map((n) => n.id));
      return;
    }
    const fresh = items.filter((n) => !seen.current!.has(n.id) && !n.read);
    for (const n of items) seen.current.add(n.id);
    if (fresh.length) setPopups((p) => [...fresh.slice(0, 3).map((n) => ({ n })), ...p].slice(0, 3));
  }, [items]);

  // Layout mounts this with key={userId}, so switching person never replays history as "new".
  const dismiss = (id: string) => setPopups((p) => p.filter((x) => x.n.id !== id));

  return (
    <div className="pointer-events-none fixed right-4 top-14 z-[99999] flex flex-col gap-2">
      {popups.map(({ n }) => (
        <PopupCard
          key={n.id}
          n={n}
          onClose={() => dismiss(n.id)}
          onOpen={() => {
            markRead(n.id);
            dismiss(n.id);
            if (n.link) nav(n.link);
          }}
        />
      ))}
    </div>
  );
}

function PopupCard({ n, onClose, onOpen }: { n: AppNotification; onClose: () => void; onOpen: () => void }) {
  const [paused, setPaused] = useState(false);
  const left = useRef(8000);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const t = window.setTimeout(() => closeRef.current(), left.current);
    return () => {
      window.clearTimeout(t);
      left.current = Math.max(500, left.current - (Date.now() - started));
    };
  }, [paused]);
  const { Icon, tile } = ICON[n.type] ?? ICON.system;
  return (
    <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onClick={onOpen} className="animate-in pointer-events-auto w-[356px] cursor-pointer rounded-2xl border border-gray-200/90 bg-white p-3.5 shadow-2xl">
      <div className="flex items-start gap-3">
        <span className={clsx("flex h-8 w-8 shrink-0 items-center justify-center rounded-xl", tile)}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-bold text-slate-900">{n.title}</span>
            <span className="font-mono text-[10px] text-slate-400">Just now</span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">{n.message}</p>
          <p className="mt-1 text-[10px] font-semibold text-[#1456f0]">{n.link ? "Click to open" : "Notification"}</p>
        </div>
        <button type="button" aria-label="Dismiss" onClick={(e) => (e.stopPropagation(), onClose())} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
