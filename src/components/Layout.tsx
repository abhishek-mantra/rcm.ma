import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { Bell, RotateCcw, Search } from "lucide-react";
import { NAV } from "../nav";
import { AppContext } from "../context";
import { CLINICS, PERSONAS, staffById } from "../data/refdata";
import { resetDemo, useCases } from "../data/store";
import { QUEUES } from "../data/queues";
import { slaState } from "../lib/format";
import { useNow } from "../lib/useNow";
import { useLinkStatus } from "../lib/bridge";
import { blurbFor, canSee, firstAllowed, ownsCase, seesAllQueues } from "../data/permissions";
import { Avatar, EASE, SPRING, ToastHost, toast } from "./ui";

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

  const overdueCases = cases.filter(
    (c) => (clinicId === "all" || c.clinicId === clinicId) && (seesAllQueues(persona) || ownsCase(persona, c)) && QUEUES.some((q) => q.match(c, now)) && slaState(c.dueAt, now) === "breached",
  );
  const overdue = overdueCases.length;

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
    ? cases
        .filter((c) => `${c.patient} ${c.id} ${c.externalId ?? ""} ${c.service} ${c.policyNo} ${c.doctor}`.toLowerCase().includes(q.trim().toLowerCase()))
        .slice(0, 6)
    : [];

  /* Notifications */
  const [bellOpen, setBellOpen] = useState(false);
  const fromClinic = cases.filter((c) => c.ball === "team" && c.events.some((e) => e.kind === "clinic" || /clinic/i.test(e.text ?? ""))).length;

  return (
    <AppContext.Provider value={ctx}>
      <div className="flex h-full gap-4 p-4">
        {/* Floating sidebar */}
        <aside className="glass-strong flex w-[248px] shrink-0 flex-col rounded-[28px] p-3">
          <div className="flex items-center gap-2.5 px-3 pb-3 pt-3">
            <img src="/ma_logo.png" alt="MantraAssist" className="h-7 w-auto" />
          </div>
          <div className="mx-3 mb-3 flex items-center gap-2 rounded-2xl bg-[var(--primary-soft)] px-3 py-2">
            <span className="font-[var(--font-display)] text-sm font-semibold text-[var(--primary)]">Claims workspace</span>
          </div>
          <nav className="flex-1 space-y-1">
            {NAV.filter((n) => canSee(persona, n.path)).map(({ path, label, icon: Icon }) => {
              const active = path === "/" ? loc.pathname === "/" : loc.pathname.startsWith(path);
              return (
                <NavLink
                  key={path}
                  to={path}
                  end={path === "/"}
                  className={clsx("relative flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors", active ? "text-white" : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]")}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={SPRING}
                      className="absolute inset-0 rounded-2xl bg-gradient-to-b from-[#2f6bff] to-[#1456f0] shadow-[0_8px_20px_-6px_rgba(20,86,240,0.6)]"
                    />
                  )}
                  <Icon className="relative h-[18px] w-[18px]" />
                  <span className="relative flex-1">{label}</span>
                  {path === "/queues" && overdue > 0 && (
                    <span className="relative rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white">{overdue}</span>
                  )}
                </NavLink>
              );
            })}
          </nav>
          <div className="mx-2 mb-2 rounded-2xl bg-[var(--primary-soft)] p-3 text-[11px] leading-relaxed">
            <div className="font-semibold text-[var(--primary)]">{staffById(persona.userId)?.name} · {persona.label}</div>
            <div className="mt-0.5 text-[var(--muted-foreground)]">{blurbFor(persona)}</div>
          </div>
          <div className="mx-2 mb-1 rounded-2xl bg-[var(--muted)] p-3 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            Prototype · demo data only. Changes stay in this browser.
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {/* Glass header */}
          <header className="glass relative z-30 flex h-16 shrink-0 items-center gap-3 rounded-[24px] px-4">
            <div className="min-w-0 flex-1" />
            <div className="relative w-[380px] min-w-[170px] shrink">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
                placeholder="Search patient, claim, policy…  Ctrl K"
                className="field !rounded-full !pl-10"
              />
              <AnimatePresence>
                {searchOpen && q.trim() && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE }}
                    className="glass-strong absolute left-0 right-0 top-12 overflow-hidden rounded-2xl p-1.5"
                  >
                    {hits.length === 0 ? (
                      <div className="px-3 py-4 text-center text-sm text-[var(--muted-foreground)]">No cases match “{q}”</div>
                    ) : (
                      hits.map((c) => (
                        <button
                          key={c.id}
                          onMouseDown={() => { setQ(""); nav(`/claims/${c.id}`); }}
                          className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--primary-soft)] cursor-pointer"
                        >
                          <Avatar name={c.patient} size={28} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{c.patient}</div>
                            <div className="truncate text-xs text-[var(--muted-foreground)]">{c.id} · {c.service}</div>
                          </div>
                        </button>
                      ))
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex flex-1 shrink-0 items-center justify-end gap-2.5">
              <select value={clinicId} onChange={(e) => setClinicId(e.target.value)} className="field !w-auto !rounded-full" aria-label="Clinic">
                <option value="all">All clinics</option>
                {CLINICS.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.country})</option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]" title="Demo only: see the app as a different team member. It changes whose cases show as 'mine'.">
                <span className="hidden 2xl:inline">Viewing as</span>
                <select value={personaId} onChange={(e) => setPersonaId(e.target.value)} className="field !w-auto !rounded-full" aria-label="Viewing as">
                  {PERSONAS.map((p) => (
                    <option key={p.id} value={p.id}>{staffById(p.userId)?.name} · {p.label}</option>
                  ))}
                </select>
              </label>

              {link === "linked" && <span
                title="Claims raised in MA arrive here; your requests show up in MA"
                className={clsx("inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium", "bg-[var(--success-bg)] text-[var(--success)]")}
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                  <span className={clsx("relative h-2 w-2 rounded-full", "bg-emerald-500")} />
                </span>
                Linked to MA
              </span>}

              <div className="relative">
                <button onClick={() => setBellOpen((v) => !v)} aria-label="Notifications" className="btn btn-ghost !h-10 !w-10 !p-0">
                  <Bell className="h-4 w-4" />
                  {overdue > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
                </button>
                <AnimatePresence>
                  {bellOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} />
                      <motion.div
                        initial={{ opacity: 0, y: -8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.2, ease: EASE }}
                        className="glass-strong absolute right-0 top-12 z-50 w-80 rounded-2xl p-2"
                      >
                        <div className="px-3 py-2 text-sm font-semibold">Needs attention</div>
                        {overdue === 0 && fromClinic === 0 ? (
                          <div className="px-3 pb-4 text-sm text-[var(--muted-foreground)]">All clear. Nothing is overdue.</div>
                        ) : (
                          <>
                            {overdueCases.slice(0, 5).map((c) => (
                              <button key={c.id} onClick={() => { setBellOpen(false); nav(`/claims/${c.id}`); }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[var(--primary-soft)] cursor-pointer">
                                <span className="h-2 w-2 rounded-full bg-red-500" />
                                <span className="min-w-0 flex-1 truncate text-sm">{c.patient} <span className="text-[var(--muted-foreground)]">· SLA breached</span></span>
                              </button>
                            ))}
                            <button onClick={() => { setBellOpen(false); nav("/queues"); }} className="mt-1 w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-[var(--primary)] hover:bg-[var(--primary-soft)] cursor-pointer">
                              Open my queues →
                            </button>
                          </>
                        )}
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>

              <button
                onClick={() => { resetDemo(); toast("Demo reset to fresh data", "info"); }}
                className="btn btn-ghost !h-10 !w-10 !p-0"
                aria-label="Reset demo"
                title="Reset demo data (reload the demo cases and deadlines)"
               
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-auto rounded-[24px] pr-1">
            <motion.div
              key={loc.pathname.split("/")[1] || "home"}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="pb-8"
            >
              {canSee(persona, loc.pathname) ? <Outlet /> : <Navigate to={firstAllowed(persona)} replace />}
            </motion.div>
          </main>
        </div>
      </div>
      <ToastHost />
    </AppContext.Provider>
  );
}
