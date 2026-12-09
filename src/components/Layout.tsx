import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import clsx from "clsx";
import { Bell, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, RotateCcw, Search } from "lucide-react";
import { SIDEBAR } from "../nav";
import { AppContext } from "../context";
import { CLINICS, PERSONAS, staffById } from "../data/refdata";
import { resetDemo, useCases } from "../data/store";
import { QUEUES } from "../data/queues";
import { slaState } from "../lib/format";
import { useNow } from "../lib/useNow";
import { useLinkStatus } from "../lib/bridge";
import { blurbFor, canSee, firstAllowed, ownsCase, seesAllQueues } from "../data/permissions";
import { Avatar, ToastHost, toast } from "./ui";
import { TOPBAR_SLOT_ID } from "../kit/PageHeader";

/*
 * App shell = MantraAssist MainLayout + Sidebar (DESIGN.md section 2):
 *   48px white top bar (logo area aligned with the sidebar, page-title slot, global search, demo role switcher,
 *   link pill, bell, user menu) / docked sidebar 256px expanded, 68px collapsed rail / #fafafa main.
 */

const COLLAPSE_KEY = "rcm_ma_sidebar_collapsed";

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
  const [personaId, setPersonaId] = useState(PERSONAS[0].id);
  const persona = PERSONAS.find((p) => p.id === personaId)!;
  const ctx = useMemo(() => ({ clinicId, persona }), [clinicId, persona]);

  const link = useLinkStatus();
  const cases = useCases();
  const now = useNow();
  const loc = useLocation();
  const nav = useNavigate();
  const [params] = useSearchParams();

  const [collapsed, setCollapsedState] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const setCollapsed = (v: boolean) => {
    setCollapsedState(v);
    try {
      localStorage.setItem(COLLAPSE_KEY, v ? "1" : "0");
    } catch {
      /* ignore */
    }
  };
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => Object.fromEntries(SIDEBAR.map((s) => [s.id, true])));

  const overdueCases = cases.filter(
    (c) => (clinicId === "all" || c.clinicId === clinicId) && (seesAllQueues(persona) || ownsCase(persona, c)) && QUEUES.some((q) => q.match(c, now)) && slaState(c.dueAt, now) === "breached",
  );
  const overdue = overdueCases.length;
  const fromClinic = cases.filter((c) => c.ball === "team" && c.events.some((e) => e.kind === "clinic" || /clinic/i.test(e.text ?? ""))).length;

  /* Global case search (Ctrl K) */
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  const hits = q.trim()
    ? cases.filter((c) => `${c.patient} ${c.id} ${c.externalId ?? ""} ${c.service} ${c.policyNo} ${c.doctor}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6)
    : [];

  /* Top-bar popovers */
  const [bellOpen, setBellOpen] = useState(false);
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
  const sections = SIDEBAR.map((s) => ({ ...s, items: s.items.filter((i) => canSee(persona, i.path)) })).filter((s) => s.items.length > 0);
  const isActive = (path: string, search?: string) => {
    const onPath = path === "/" ? loc.pathname === "/" : loc.pathname === path || loc.pathname.startsWith(path + "/");
    if (!onPath) return false;
    if (!search) return true;
    const want = new URLSearchParams(search).get("tab");
    const have = params.get("tab") ?? "team";
    return want === have;
  };
  const badgeFor = (id: string) => (id === "claims" && overdue > 0 ? overdue : 0);

  const sideW = collapsed ? "w-[68px] min-w-[68px] max-w-[68px]" : "w-64 min-w-[256px] max-w-[256px]";
  const persName = staffById(persona.userId)?.name ?? persona.label;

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
              {/* Global case search */}
              <div className="relative w-[210px] 2xl:w-[280px] shrink">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={inputRef}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
                  placeholder="Search patient, claim, policy...  Ctrl K"
                  className="w-full h-8 bg-white border border-[#E2E8F0] rounded-lg pl-8 pr-2 text-xs text-gray-800 placeholder-gray-400 hover:border-[#CBD5E1] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 transition-all"
                  style={{ fontFamily: "Outfit, sans-serif" }}
                />
                {searchOpen && q.trim() && (
                  <div className="animate-in absolute right-0 top-10 w-[320px] overflow-hidden rounded-xl border border-gray-200/90 bg-white p-1.5 shadow-2xl z-50">
                    {hits.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-slate-500">No cases match "{q}"</div>
                    ) : (
                      hits.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={() => {
                            setQ("");
                            nav(`/claims/${c.id}`);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 cursor-pointer"
                        >
                          <Avatar name={c.patient} size={26} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-slate-800">{c.patient}</div>
                            <div className="truncate text-[11px] text-slate-500">
                              {c.id} · {c.service}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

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
                  {PERSONAS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {staffById(p.userId)?.name} · {p.label}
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

              {/* Notifications */}
              <div className="relative">
                <button type="button" onClick={() => setBellOpen((v) => !v)} aria-label="Notifications" className="relative w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-500 hover:text-gray-900 cursor-pointer transition-colors">
                  <Bell className="h-4 w-4" />
                  {overdue > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />}
                </button>
                {bellOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} />
                    <div className="animate-in absolute right-0 top-10 z-50 w-80 rounded-2xl border border-gray-200/90 bg-white p-2 shadow-2xl">
                      <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#1E293B]">Needs attention</div>
                      {overdue === 0 && fromClinic === 0 ? (
                        <div className="px-3 pb-4 text-xs text-slate-500">All clear. Nothing is overdue.</div>
                      ) : (
                        <>
                          {overdueCases.slice(0, 5).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setBellOpen(false);
                                nav(`/claims/${c.id}`);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-gray-50 cursor-pointer"
                            >
                              <span className="h-2 w-2 rounded-full bg-red-500" />
                              <span className="min-w-0 flex-1 truncate text-xs">
                                {c.patient} <span className="text-slate-500">· SLA breached</span>
                              </span>
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setBellOpen(false);
                              nav("/claims");
                            }}
                            className="mt-1 w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#1456f0] hover:bg-blue-50/60 cursor-pointer"
                          >
                            Open claims
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>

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
                    const open = openSections[s.id] !== false;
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

          <main className="flex-1 overflow-y-auto relative min-w-0 bg-[#fafafa]">{canSee(persona, loc.pathname) ? <Outlet /> : <Navigate to={firstAllowed(persona)} replace />}</main>
        </div>
      </div>
      <ToastHost />
    </AppContext.Provider>
  );
}
