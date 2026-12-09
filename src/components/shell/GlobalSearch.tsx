import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import clsx from "clsx";
import { FileText, Search, X, type LucideIcon } from "lucide-react";
import { SIDEBAR } from "../../nav";
import { QUEUES } from "../../data/queues";
import { payerById } from "../../data/refdata";
import { useCases } from "../../data/store";
import { stageLabel } from "../../data/pipeline";
import { useApp } from "../../context";
import { Avatar } from "../ui";
import { canSeeRoute, visibleCases } from "./access";

interface JumpItem {
  id: string;
  label: string;
  path: string;
  to: string;
  category: string;
  keywords: string[];
  icon: LucideIcon;
}

const CATEGORY: Record<string, string> = { workspace: "Workspace", revenue: "Revenue & Insights", customizations: "Customizations", settings: "Settings" };

const EXTRA: Omit<JumpItem, "icon">[] = [
  { id: "x-sla", label: "SLA targets", path: "/settings", to: "/settings?tab=sla", category: "Settings", keywords: ["deadline", "turnaround", "hours"] },
  { id: "x-roles", label: "Roles & permissions", path: "/settings", to: "/settings?tab=team", category: "Settings", keywords: ["permission", "access", "role"] },
  { id: "x-required", label: "Required fields per stage", path: "/pipeline", to: "/pipeline", category: "Customizations", keywords: ["stage", "required", "pipeline"] },
  { id: "x-funnel", label: "Stage funnel", path: "/reports", to: "/reports", category: "Revenue & Insights", keywords: ["funnel", "conversion", "rejection"] },
];

function score(it: JumpItem, q: string): number {
  const label = it.label.toLowerCase();
  let s = 0;
  if (label === q) s = 100;
  else if (label.startsWith(q)) s = 80;
  else if (label.includes(q)) s = 60;
  for (const k of it.keywords) {
    const kw = k.toLowerCase();
    s = Math.max(s, kw === q ? 45 : kw.startsWith(q) ? 35 : kw.includes(q) ? 20 : 0);
  }
  if (it.path.toLowerCase().includes(q)) s = Math.max(s, 10);
  if (it.category.toLowerCase().includes(q)) s = Math.max(s, 5);
  return s;
}

type Row = { kind: "page"; item: JumpItem } | { kind: "claim"; id: string; patient: string; sub: string };

/** Top-bar quick jump (MA TopBarGlobalSearch) plus a Claims group. Ctrl/Cmd+K focuses it. */
export default function GlobalSearch() {
  const nav = useNavigate();
  const { persona } = useApp();
  const all = useCases();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const catalogue = useMemo<JumpItem[]>(() => {
    const out: JumpItem[] = [];
    for (const s of SIDEBAR)
      for (const i of s.items) out.push({ id: i.id, label: i.label, path: i.path, to: i.path + (i.search ?? ""), category: CATEGORY[s.id] ?? s.title, keywords: [s.title], icon: i.icon });
    for (const e of EXTRA) out.push({ ...e, icon: FileText });
    for (const qu of QUEUES) out.push({ id: `q-${qu.key}`, label: qu.label, path: "/claims", to: `/claims?view=${qu.key}`, category: "Workspace", keywords: [qu.action, "queue", "claims"], icon: FileText });
    return out.filter((i) => canSeeRoute(persona, i.path));
  }, [persona]);

  const rows = useMemo<Row[]>(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const pages = catalogue
      .map((item) => ({ item, s: score(item, needle) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 10)
      .map((x): Row => ({ kind: "page", item: x.item }));
    const claims = visibleCases(all, persona)
      .filter((c) => `${c.id} ${c.externalId ?? ""} ${c.patient} ${payerById(c.payerId)?.name ?? ""} ${c.policyNo}`.toLowerCase().includes(needle))
      .slice(0, 6)
      .map((c): Row => ({ kind: "claim", id: c.id, patient: c.patient, sub: `${c.id} · ${payerById(c.payerId)?.name ?? ""} · ${stageLabel(c.stage)}` }));
    return [...pages, ...claims];
  }, [q, catalogue, all, persona]);

  useEffect(() => setActive(0), [q]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !wrapRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const go = (r: Row) => {
    nav(r.kind === "page" ? r.item.to : `/claims/${r.id}`);
    setQ("");
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    } else if (e.key === "ArrowDown" && rows.length) {
      e.preventDefault();
      setActive((a) => (a + 1) % rows.length);
    } else if (e.key === "ArrowUp" && rows.length) {
      e.preventDefault();
      setActive((a) => (a - 1 + rows.length) % rows.length);
    } else if (e.key === "Enter" && rows[active]) {
      e.preventDefault();
      go(rows[active]);
    }
  };

  const pageRows = rows.filter((r) => r.kind === "page");
  const claimRows = rows.filter((r) => r.kind === "claim");

  return (
    <div ref={wrapRef} className="relative w-[210px] 2xl:w-[256px] shrink">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        placeholder="Search pages, claims..."
        aria-label="Search pages and claims"
        className="w-full h-8 bg-white border border-[#E2E8F0] rounded-lg pl-8 pr-14 text-xs text-gray-800 placeholder-gray-400 hover:border-[#CBD5E1] focus:outline-none focus:border-[#1456f0] focus:ring-2 focus:ring-[#1456f0]/10 transition-all"
        style={{ fontFamily: "Outfit, sans-serif" }}
      />
      {q ? (
        <button type="button" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer">
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-slate-50 px-1.5 text-[10px] font-semibold text-slate-400">Ctrl K</kbd>
      )}
      {open && q.trim() && (
        <div className="animate-in absolute right-0 top-10 w-80 overflow-hidden rounded-2xl border border-gray-200/90 bg-white shadow-2xl z-50">
          {rows.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-500">No matching pages, tabs or claims for "{q}"</div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto p-1.5">
              {pageRows.length > 0 && (
                <>
                  <div className="flex items-center justify-between px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Matching Pages & Tabs</span>
                    <span>
                      {pageRows.length} result{pageRows.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {rows.map((r, i) => {
                    if (r.kind !== "page") return null;
                    const Icon = r.item.icon;
                    return (
                      <button key={r.item.id} type="button" onMouseEnter={() => setActive(i)} onMouseDown={(e) => (e.preventDefault(), go(r))} className={clsx("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left cursor-pointer", i === active ? "bg-blue-50" : "hover:bg-slate-50")}>
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={clsx("block truncate text-xs font-semibold", i === active ? "text-[#1456f0]" : "text-slate-800")}>{r.item.label}</span>
                          <span className="block truncate text-[11px] text-slate-400">{r.item.to}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">{r.item.category}</span>
                      </button>
                    );
                  })}
                </>
              )}
              {claimRows.length > 0 && (
                <>
                  <div className="flex items-center justify-between px-2.5 py-1.5 mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Claims</span>
                    <span>
                      {claimRows.length} result{claimRows.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {rows.map((r, i) =>
                    r.kind !== "claim" ? null : (
                      <button key={r.id} type="button" onMouseEnter={() => setActive(i)} onMouseDown={(e) => (e.preventDefault(), go(r))} className={clsx("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left cursor-pointer", i === active ? "bg-blue-50" : "hover:bg-slate-50")}>
                        <Avatar name={r.patient} size={26} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-slate-800">{r.patient}</span>
                          <span className="block truncate text-[11px] text-slate-500">{r.sub}</span>
                        </span>
                      </button>
                    ),
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
