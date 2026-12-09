import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import clsx from "clsx";
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, RotateCcw } from "lucide-react";
import { SIDEBAR } from "../nav";
import { AppContext } from "../context";
import { CLINICS } from "../data/refdata";
import { setActor } from "../data/audit";
import { resetDemo, useCases } from "../data/store";
import { QUEUES } from "../data/queues";
import { slaState } from "../lib/format";
import { useNow } from "../lib/useNow";
import { useLinkStatus } from "../lib/bridge";
import { blurbFor, firstAllowed, ownsCase, seesAllQueues } from "../data/permissions";
import GlobalSearch from "./shell/GlobalSearch";
import { NotificationBell, NotificationPopups } from "./shell/NotificationBell";
import { ALL_PERSONAS, canSeeRoute, personaName } from "./shell/access";
import { Avatar, ToastHost, toast } from "./ui";
import { TOPBAR_SLOT_ID } from "../kit/PageHeader";

/*
 * App shell = MantraAssist MainLayout + Sidebar (DESIGN.md section 2):
 *   48px white top bar (logo area aligned with the sidebar, page-title slot, global search, demo role switcher,
 *   link pill, bell, user menu) / docked sidebar 256px expanded, 68px collapsed rail / #fafafa main.
 */

const SIDEBAR_KEY = "rcm_ma_sidebar_v1";
interface SidebarState {
  collapsed: boolean;
  open: Record<string, boolean>;
}
/** MA defaults: only WORKSPACE is expanded until the person opens (or navigates into) another section. */
const loadSidebar = (): SidebarState => {
  try {
    const raw = JSON.parse(localStorage.getItem(SIDEBAR_KEY) ?? "null") as Partial<SidebarState> | null;
    if (raw && typeof raw === "object") return { collapsed: !!raw.collapsed, open: raw.open && typeof raw.open === "object" ? raw.open : {} };
  } catch {
    /* ignore */
  }
  return { collapsed: false, open: { workspace: true } };
};

/** Tooltip rendered into <body> so the sidebar's overflow never clips it (MA SidebarPortalTooltip). */
function RailTip({ text, badge, children }: { text: string; badge?: ReactNode; children: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="relative flex items-center justify-center w-full"
      onMouseEnter={() => {
        const r = ref.current?.getBoundingClientRect();
        if (r) setPos({ top: r.top + r.height / 2, left: r.right + 10 });
      }}
      onMouseLeave={() => setPos(null)}
    >
      {children}
      {pos &&
        createPortal(
          <div
            className="fixed -translate-y-1/2 px-2.5 py-1.5 bg-[#0F172A] text-white text-[11px] font-medium rounded-lg shadow-2xl pointer-events-none flex items-center gap-1.5 border border-slate-700/60 whitespace-nowrap animate-in"
            style={{ top: pos.top, left: pos.left, zIndex: 999999 }}
          >
            <span>{text}</span>
            {badge}
            <div className="absolute right-full top-1/2 -translate-y-1/2 w-0 h-0 border-y-4 border-y-transparent border-r-4 border-r-[#0F172A]" />
          </div>,
          document.body,
        )}
    </div>
  );
}

const countBadge = (n: number, danger: boolean) => (
  <span className={clsx("ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full", danger ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700")}>{n}</span>
);

export default function Layout() {
  const [clinicId, setClinicId] = useState("all");
  const [personaId, setPersonaId] = useState(ALL_PERSONAS[0].id);
  const persona = ALL_PERSONAS.find((p) => p.id === personaId)!;
  setActor(personaName(persona));
  const ctx = useMemo(() => ({ clinicId, persona }), [clinicId, persona]);

  const link = useLinkStatus();
  const cases = useCases();
  const now = useNow();
  const loc = useLocation();
  const nav = useNavigate();
  const [params] = useSearchParams();

  const [sb, setSb] = useState<SidebarState>(loadSidebar);
  const collapsed = sb.collapsed;
  const openSections = sb.open;
  const saveSb = (next: SidebarState) => {
    setSb(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const setCollapsed = (v: boolean) => saveSb({ ...sb, collapsed: v });
  const setOpenSections = (f: (p: Record<string, boolean>) => Record<string, boolean>) => saveSb({ ...sb, open: f(sb.open) });

  const overdueCases = cases.filter(
    (c) => (clinicId === "all" || c.clinicId === clinicId) && (seesAllQueues(persona) || ownsCase(persona, c)) && QUEUES.some((q) => q.match(c, now)) && slaState(c.dueAt, now) === "breached",
  );
  const overdue = overdueCases.length;

  /* Top-bar popovers */
  const [userOpen, setUserOpen] = useState(false);

  /* Clinic switcher (replaces MA's organization switcher) */
  const [clinicOpen, setClinicOpen] = useState(false);
  const clinicRef = useRef<HTMLDivElement>(null);
  const clinicBtnRef = useRef<HTMLButtonElement>(null);
  const [flyout, setFlyout] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!clinicOpen) return;
    const h = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!clinicRef.current?.contains(t) && !clinicBtnRef.current?.contains(t)) setClinicOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [clinicOpen]);
  const activeClinic = CLINICS.find((c) => c.id === clinicId);
  const clinicLabel = activeClinic ? activeClinic.name : "All clinics";
  const clinicLetter = clinicLabel.charAt(0).toUpperCase();
  const pickClinic = (id: string, label: string) => {
    setClinicId(id);
    setClinicOpen(false);
    toast(`Showing ${label}`, "info");
  };
  const clinicMenu = (
    <>
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-2.5 py-1">Clinics</p>
      {[{ id: "all", name: "All clinics", sub: "" }, ...CLINICS.map((c) => ({ id: c.id, name: c.name, sub: c.country }))].map((c) => {
        const cur = c.id === clinicId;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => pickClinic(c.id, c.name)}
            className={clsx("w-full flex items-center justify-between p-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer", cur ? "bg-blue-50 text-[#1456f0]" : "text-gray-700 hover:bg-gray-50")}
          >
            <div className="flex items-center gap-2 truncate">
              <div className="w-5 h-5 rounded-md bg-[#1E293B] text-white flex items-center justify-center text-[10px] font-bold shrink-0">{c.name.charAt(0).toUpperCase()}</div>
              <span className="truncate">{c.name}</span>
              {c.sub && <span className="text-[10px] font-medium text-gray-400">{c.sub}</span>}
            </div>
            {cur && <Check className="w-3.5 h-3.5 text-[#1456f0]" />}
          </button>
        );
      })}
    </>
  );

  /* Sidebar items, gated by role */
  const sections = SIDEBAR.map((s) => ({ ...s, items: s.items.filter((i) => canSeeRoute(persona, i.path)) })).filter((s) => s.items.length > 0);
  const isActive = (path: string, search?: string) => {
    const onPath = path === "/" ? loc.pathname === "/" : loc.pathname === path || loc.pathname.startsWith(path + "/");
    if (!onPath) return false;
    if (!search) return true;
    const want = new URLSearchParams(search).get("tab");
    const have = params.get("tab") ?? "team";
    return want === have;
  };
  /* Auto-expand the section that holds the active route. */
  const activeSection = sections.find((s) => s.items.some((i) => isActive(i.path, i.search)))?.id;
  useEffect(() => {
    if (activeSection && !collapsed && !sb.open[activeSection]) saveSb({ ...sb, open: { ...sb.open, [activeSection]: true } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, loc.pathname, loc.search]);
  const badgeFor = (id: string) => (id === "claims" && overdue > 0 ? overdue : 0);

  const sideW = collapsed ? "w-[68px] min-w-[68px] max-w-[68px]" : "w-64 min-w-[256px] max-w-[256px]";
  const persName = personaName(persona);

  return (
    <AppContext.Provider value={ctx}>
      <div className="h-screen flex flex-col overflow-hidden bg-[#fafafa] font-sans antialiased text-[#222222]">
        {/* ── Top bar ── */}
        <header className="h-12 bg-white border-b border-gray-200/90 flex items-center shrink-0 z-40 select-none">
          <div className={clsx("h-full flex items-center shrink-0 transition-[width] duration-300 ease-in-out border-r border-gray-200/90", collapsed ? "w-[68px] min-w-[68px] max-w-[68px] justify-center px-2" : "w-64 min-w-[256px] max-w-[256px] justify-between px-4")}>
            {collapsed ? (
              <button type="button" onClick={() => setCollapsed(false)} className="p-1 rounded-xl hover:bg-gray-100 transition-all cursor-pointer flex items-center justify-center group" aria-label="Expand sidebar" title="Expand sidebar">
                <img src="/Ma-symbol-mark.png" alt="MantraAssist" className="h-7 w-7 object-contain transition-transform group-hover:scale-105" />
              </button>
            ) : (
              <Link to="/" className="flex items-center gap-2 shrink-0">
                <img src="/ma_logo.png" alt="MantraAssist" className="h-6 w-auto max-w-[140px] object-contain" />
                <span className="text-[10px] font-bold tracking-wider text-slate-500 border border-slate-200 rounded-md px-1.5 py-0.5" style={{ fontFamily: "Outfit, sans-serif" }}>RCM</span>
              </Link>
            )}
          </div>

          {/* Page header slot (kit <PageHeader> portals its title + actions here) */}
          <div className="flex-1 h-full px-6 sm:px-10 flex items-center justify-between gap-3 min-w-0">
            <div id={TOPBAR_SLOT_ID} className="flex-1 flex items-center justify-between gap-3 min-w-0" />

            <div className="flex items-center gap-2.5 shrink-0">
              <GlobalSearch />

              {/* Demo role switcher */}
              <label className="flex items-center gap-1.5" title="Demo preview only: see the app as a different team member. The signed-in person's role decides this in the real product.">
                <span className="hidden xl:inline text-[10px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>
                  Viewing as
                </span>
                <select
                  value={personaId}
                  onChange={(e) => setPersonaId(e.target.value)}
                  aria-label="Viewing as (demo preview)"
                  className="h-8 rounded-lg border border-dashed border-[#CBD5E1] bg-white px-2 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-blue-500"
                >
                  {ALL_PERSONAS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {personaName(p)} · {p.label}
                    </option>
                  ))}
                </select>
              </label>

              {link === "linked" && (
                <span title="Claims raised in MA arrive here; your requests show up in MA" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                    <span className="relative h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  Linked to MA
                </span>
              )}

              <NotificationBell userId={persona.userId} />

              {/* User menu */}
              <div className="relative">
                <button type="button" onClick={() => setUserOpen((v) => !v)} aria-label="User menu" aria-expanded={userOpen} className="cursor-pointer rounded-full hover:ring-2 hover:ring-slate-200 transition-all">
                  <Avatar name={persName} size={28} />
                </button>
                {userOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setUserOpen(false)} />
                    <div className="animate-in absolute right-0 top-10 z-50 w-64 rounded-2xl border border-gray-200/90 bg-white p-1.5 shadow-2xl">
                      <div className="px-3 py-2">
                        <div className="text-xs font-bold text-gray-900" style={{ fontFamily: "Outfit, sans-serif" }}>
                          {persName}
                        </div>
                        <div className="text-[11px] text-slate-500">{persona.label} · demo preview</div>
                        <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{blurbFor(persona)}</div>
                      </div>
                      <div className="border-t border-gray-100 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setUserOpen(false);
                            resetDemo();
                            toast("Demo reset to fresh data", "info");
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4 text-gray-500" />
                          Reset demo data
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* ── Sidebar + main ── */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          <aside className={clsx("h-full bg-white border-r border-gray-200/90 flex flex-col shrink-0 select-none transition-[width] duration-300 ease-in-out z-30 relative", sideW)}>
            {/* Round collapse trigger on the divider */}
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              className="absolute -right-2.5 top-[60px] w-5 h-5 rounded-full bg-white border border-gray-200/90 shadow-xs hover:shadow-sm flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-50 transition-all z-40 cursor-pointer"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <ChevronRight className="w-3 h-3 text-gray-600" /> : <ChevronLeft className="w-3 h-3 text-gray-600" />}
            </button>

            <div className="h-full w-full flex flex-col justify-between overflow-hidden">
              {/* Clinic switcher */}
              {collapsed ? (
                <div className="p-3 flex justify-center">
                  <RailTip text={clinicLabel}>
                    <button
                      ref={clinicBtnRef}
                      type="button"
                      onClick={() => {
                        const r = clinicBtnRef.current?.getBoundingClientRect();
                        if (r) setFlyout({ top: r.top, left: r.right + 10 });
                        setClinicOpen((v) => !v);
                      }}
                      className="w-10 h-10 rounded-xl bg-[#1E293B] text-white flex items-center justify-center font-bold text-xs shadow-2xs hover:ring-2 hover:ring-[#1456f0]/30 transition-all cursor-pointer"
                    >
                      {clinicLetter}
                    </button>
                  </RailTip>
                  {clinicOpen &&
                    flyout &&
                    createPortal(
                      <div ref={clinicRef} className="animate-in fixed w-56 bg-white border border-gray-200/90 rounded-2xl shadow-2xl p-2 space-y-1" style={{ top: flyout.top, left: flyout.left, zIndex: 999999 }}>
                        {clinicMenu}
                      </div>,
                      document.body,
                    )}
                </div>
              ) : (
                <div className="p-4 pb-1">
                  <div className="relative">
                    <button
                      ref={clinicBtnRef}
                      type="button"
                      onClick={() => setClinicOpen((v) => !v)}
                      className="w-full bg-white border border-gray-200/90 hover:border-gray-300 rounded-xl p-2.5 px-3 flex items-center justify-between shadow-2xs transition-all cursor-pointer group"
                      aria-label="Switch clinic"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-[#1E293B] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">{clinicLetter}</div>
                        <span className="text-xs font-bold text-gray-900 truncate" style={{ fontFamily: "Outfit, sans-serif" }}>
                          {clinicLabel}
                        </span>
                      </div>
                      <ChevronsUpDown className="w-3.5 h-3.5 text-gray-400 group-hover:text-gray-600 shrink-0" />
                    </button>
                    {clinicOpen && (
                      <div ref={clinicRef} className="animate-in absolute top-full left-0 right-0 mt-2 bg-white border border-gray-200/90 rounded-2xl shadow-xl p-2 z-50 space-y-1">
                        {clinicMenu}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Navigation */}
              {collapsed ? (
                <div className="flex-1 overflow-y-auto scrollbar-thin-clean px-2 py-3 flex flex-col items-center gap-1.5 min-h-0">
                  {sections.map((s, si) => (
                    <div key={s.id} className={clsx("w-full flex flex-col items-center gap-1.5", si > 0 && "pt-1.5 mt-0.5 border-t border-gray-100")}>
                      {s.items.map((item) => {
                        const active = isActive(item.path, item.search);
                        const Icon = item.icon;
                        const n = badgeFor(item.id);
                        return (
                          <RailTip key={item.id} text={item.label} badge={n ? <span className="text-[9px] font-bold px-1.5 rounded bg-red-500/20 text-red-300">{n}</span> : undefined}>
                            <Link
                              to={item.path + (item.search ?? "")}
                              aria-label={item.label}
                              className={clsx("w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer relative", active ? "bg-[#1E293B] text-white shadow-xs" : "text-[#475569] hover:text-[#0F172A] hover:bg-gray-100")}
                            >
                              <Icon className={clsx("w-[18px] h-[18px] shrink-0", active ? "text-white" : "text-[#64748B]")} />
                              {n > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />}
                            </Link>
                          </RailTip>
                        );
                      })}
                    </div>
                  ))}
                  <RailTip text="View more">
                    <button type="button" onClick={() => setCollapsed(false)} className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-all cursor-pointer group mt-1" aria-label="Expand sidebar">
                      <ChevronDown className="w-[18px] h-[18px] transition-transform group-hover:translate-y-0.5" />
                    </button>
                  </RailTip>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto scrollbar-thin-clean p-4 space-y-4 min-h-0">
                  {sections.map((s) => {
                    const open = openSections[s.id] === true;
                    return (
                      <div key={s.id} className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => setOpenSections((p) => ({ ...p, [s.id]: !open }))}
                          className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-bold tracking-wider text-gray-700 hover:text-gray-900 rounded-lg hover:bg-gray-50/80 transition-all cursor-pointer"
                        >
                          <span>{s.title}</span>
                          {open ? <ChevronDown className="w-3.5 h-3.5 text-gray-400" /> : <ChevronRight className="w-3.5 h-3.5 text-gray-400" />}
                        </button>
                        {open && (
                          <div className="pt-1 pb-2 space-y-1 pl-1">
                            {s.items.map((item) => {
                              const active = isActive(item.path, item.search);
                              const Icon = item.icon;
                              const n = badgeFor(item.id);
                              return (
                                <Link
                                  key={item.id}
                                  to={item.path + (item.search ?? "")}
                                  className={clsx("w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-[13px] font-medium transition-all", active ? "bg-[#1E293B] text-white font-semibold shadow-xs" : "text-[#475569] hover:text-[#0F172A] hover:bg-gray-50")}
                                >
                                  <Icon className={clsx("w-4 h-4 shrink-0", active ? "text-white" : "text-[#64748B]")} />
                                  <span className="truncate flex-1">{item.label}</span>
                                  {n > 0 && countBadge(n, true)}
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Footer: who am I (demo) */}
              {collapsed ? (
                <div className="shrink-0 p-3 border-t border-gray-100 bg-[#FAFAFA] flex justify-center">
                  <RailTip text={`${persName} · ${persona.label}`}>
                    <Avatar name={persName} size={32} />
                  </RailTip>
                </div>
              ) : (
                <div className="shrink-0 p-3 border-t border-gray-100 bg-[#FAFAFA]">
                  <div className="flex items-center gap-2.5 p-2 min-w-0">
                    <Avatar name={persName} size={32} />
                    <div className="flex flex-col text-left min-w-0">
                      <span className="text-xs font-bold text-gray-900 truncate" style={{ fontFamily: "Outfit, sans-serif" }}>
                        {persName}
                      </span>
                      <span className="text-[11px] text-gray-500 truncate">{persona.label} · demo preview</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>

          <main className="flex-1 overflow-y-auto relative min-w-0 bg-[#fafafa]">{canSeeRoute(persona, loc.pathname) ? <Outlet /> : <Navigate to={firstAllowed(persona)} replace />}</main>
        </div>
      </div>
      <NotificationPopups key={persona.userId} userId={persona.userId} />
      <ToastHost />
    </AppContext.Provider>
  );
}
