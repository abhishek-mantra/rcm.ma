import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import clsx from "clsx";
import { Download } from "lucide-react";
import { useApp } from "../context";
import { useCases } from "../data/store";
import { usePipeline } from "../data/pipeline";
import { canExport } from "../data/permissions";
import { useNow } from "../lib/useNow";
import { CLINICS, PAYERS, WORKERS } from "../data/refdata";
import type { ClaimCase } from "../data/types";
import { sumByCurrency } from "../lib/format";
import { Bar, Card, EmptyState, MoneyLines, Tile } from "../components/ui";
import { Button, PageHeader, PillTabs, TableComponent, toast } from "../kit";
import { visibleCases } from "../components/shell/access";

const DAY = 86_400_000;
const ratio = (n: number, d: number) => (d ? (n / d) * 100 : 0);
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

interface Stats {
  total: number;
  decided: number;
  rejected: number;
  firstPass: number;
  avg: number | null;
}
function statsOf(cases: ClaimCase[]): Stats {
  const decided = cases.filter((c) => c.decision);
  const paid = decided.filter((c) => c.decision!.approved > 0);
  return {
    total: cases.length,
    decided: decided.length,
    rejected: decided.length - paid.length,
    firstPass: decided.filter((c) => c.decision!.firstPass).length,
    avg: paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null,
  };
}

type Period = "7" | "30" | "90" | "all";
type Tab = "overview" | "payer" | "clinic" | "team";
const PERIODS: { id: Period; label: string }[] = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
];

interface Row {
  key: string;
  label: string;
  sub?: string;
  cols: (string | number)[];
}

function download(name: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(esc).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Reports() {
  const { clinicId, persona } = useApp();
  const everything = useCases();
  const stages = usePipeline();
  const now = useNow();
  const nav = useNavigate();
  const all = useMemo(() => visibleCases(everything, persona), [everything, persona]);

  const [period, setPeriod] = useState<Period>("all");
  const [clinicSel, setClinicSel] = useState<string | null>(null);
  const [payer, setPayer] = useState("all");
  const [tab, setTab] = useState<Tab>("overview");
  useEffect(() => setClinicSel(null), [clinicId]);
  const clinic = clinicSel ?? clinicId;
  const exportable = canExport(persona, "reports");

  const cases = useMemo(
    () => all.filter((c) => (clinic === "all" || c.clinicId === clinic) && (payer === "all" || c.payerId === payer) && (period === "all" || now - c.raisedAt <= Number(period) * DAY)),
    [all, clinic, payer, period, now],
  );

  const claimed = sumByCurrency(cases, (c) => c.amount);
  const approved = sumByCurrency(cases, (c) => c.decision?.approved ?? 0);
  const patientShare = sumByCurrency(cases, (c) => c.decision?.patientOwes ?? 0);
  const overall = statsOf(cases);

  /** Query string carrying the report filters into Claims. */
  const filterQs = (extra: Record<string, string>) => {
    const q = new URLSearchParams();
    if (clinic !== "all") q.set("clinic", clinic);
    if (payer !== "all") q.set("payer", payer);
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    const s = q.toString();
    return `/claims${s ? `?${s}` : ""}`;
  };

  // Funnel: every pipeline stage (custom ones included), in pipeline order.
  const funnel = useMemo(() => stages.map((s) => ({ id: String(s.id), name: s.name, color: s.color, n: cases.filter((c) => c.stage === s.id).length })), [stages, cases]);
  const maxStage = Math.max(1, ...funnel.map((x) => x.n));

  const weekly = useMemo(() => {
    const base = all.filter((c) => (clinic === "all" || c.clinicId === clinic) && (payer === "all" || c.payerId === payer));
    return Array.from({ length: 8 }, (_, i) => {
      const end = now - (7 - i) * 7 * DAY;
      return { label: i === 7 ? "Now" : `-${7 - i}w`, n: base.filter((c) => c.raisedAt <= end && c.raisedAt > end - 7 * DAY).length };
    });
  }, [all, clinic, payer, now]);
  const maxWeek = Math.max(1, ...weekly.map((w) => w.n));

  const statRow = (key: string, label: string, sub: string | undefined, list: ClaimCase[]): Row => {
    const s = statsOf(list);
    return { key, label, sub, cols: [s.total, s.decided, pct(s.rejected, s.decided), pct(s.firstPass, s.decided), s.avg === null ? "—" : s.avg.toFixed(1)] };
  };

  const table = useMemo(() => {
    if (tab === "clinic")
      return { head: ["Clinic", "Cases", "Decided", "Rejection rate", "First-pass", "Avg days to settle"], rows: CLINICS.map((cl) => statRow(cl.id, cl.name, cl.country, cases.filter((c) => c.clinicId === cl.id))).filter((r) => r.cols[0] !== 0) };
    if (tab === "team")
      return {
        head: ["Person", "Open cases", "Closed", "Actions logged"],
        rows: WORKERS.map((w): Row => {
          const mine = cases.filter((c) => c.assignedTo === w.id);
          const open = mine.filter((c) => c.stage !== "closed").length;
          const actions = cases.reduce((n, c) => n + c.events.filter((e) => e.kind === "team" && e.actor === w.name).length, 0);
          return { key: w.id, label: w.name, sub: w.role, cols: [open, mine.length - open, actions] };
        }),
      };
    return { head: ["Payer / TPA", "Cases", "Decided", "Rejection rate", "First-pass", "Avg days to settle"], rows: PAYERS.map((p) => statRow(p.id, p.name, p.kind, cases.filter((c) => c.payerId === p.id))).filter((r) => r.cols[0] !== 0) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cases, tab]);

  const scopeName = `${clinic === "all" ? "all-clinics" : clinic}_${payer}_${period === "all" ? "all-time" : `${period}d`}`;
  const exportCsv = () => {
    if (!exportable) return toast("Your role cannot export reports", "error");
    const day = new Date(now).toISOString().slice(0, 10);
    if (tab === "overview") {
      const rows: (string | number)[][] = [["Stage", "Claims"], ...funnel.map((f) => [f.name, f.n])];
      download(`rcm-report-funnel_${scopeName}_${day}.csv`, rows);
      toast(`Exported ${funnel.length} stages to CSV`);
      return;
    }
    download(`rcm-report-${tab}_${scopeName}_${day}.csv`, [table.head, ...table.rows.map((r) => [r.sub ? `${r.label} (${r.sub})` : r.label, ...r.cols])]);
    toast(`Exported ${table.rows.length} rows to CSV`);
  };

  const drill = (r: Row) => {
    if (tab === "payer") nav(filterQs({ payer: r.key }));
    else if (tab === "clinic") nav(filterQs({ clinic: r.key }));
    else nav(filterQs({ who: r.key }));
  };

  const resetFilters = () => {
    setPeriod("all");
    setPayer("all");
    setClinicSel("all");
  };
  const filtersOn = clinic !== "all" || payer !== "all" || period !== "all";

  const columns = table.head.map((h, i) => ({
    id: `c${i}`,
    header: h,
    ...(i > 0 ? { align: "right" as const } : {}),
    render: (r: Row) =>
      i === 0 ? (
        <span className="whitespace-nowrap">
          <span className="font-medium text-slate-900">{r.label}</span> {r.sub && <span className="text-slate-400">{r.sub}</span>}
        </span>
      ) : (
        <span className="font-mono">{r.cols[i - 1]}</span>
      ),
  }));

  // Bars by payer / clinic for the overview (click drills into Claims).
  const byPayer = PAYERS.map((p) => ({ id: p.id, label: p.name, n: cases.filter((c) => c.payerId === p.id).length })).filter((x) => x.n > 0);
  const byClinic = CLINICS.map((c) => ({ id: c.id, label: c.name, n: cases.filter((x) => x.clinicId === c.id).length })).filter((x) => x.n > 0);

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title="Reports"
          subtitle="How the claims business is doing. Rupees and dollars are never added together."
          actions={
            <>
              {filtersOn && (
                <Button size="sm" variant="outline" onClick={() => { resetFilters(); toast("Filters reset", "info"); }}>
                  Reset filters
                </Button>
              )}
              <Button size="sm" onClick={exportCsv} disabled={!exportable} title={exportable ? undefined : "Your role cannot export reports"}>
                <Download className="h-4 w-4" /> Export CSV
              </Button>
            </>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <PillTabs
            layoutId="reports-tabs"
            activeTab={tab}
            onChange={(t) => setTab(t as Tab)}
            tabs={[
              { id: "overview", label: "Overview" },
              { id: "payer", label: "By payer" },
              { id: "clinic", label: "By clinic" },
              { id: "team", label: "Team" },
            ]}
          />
          <span className="text-xs text-slate-500">{cases.length} claims in view</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3.5 shadow-xs">
          <Filter label="Date range">
            <Pills value={period} onChange={setPeriod} options={PERIODS} />
          </Filter>
          <Filter label="Clinic">
            <Pills value={clinic} onChange={setClinicSel} options={[{ id: "all", label: "All" }, ...CLINICS.map((c) => ({ id: c.id, label: c.name }))]} />
          </Filter>
          <Filter label="Payer">
            <Pills value={payer} onChange={setPayer} options={[{ id: "all", label: "All" }, ...PAYERS.map((p) => ({ id: p.id, label: p.name }))]} />
          </Filter>
        </div>

        {tab === "overview" ? (
          <>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Tile label="Claimed" sub={`${cases.length} claims`}>
                <MoneyLines totals={claimed} big />
              </Tile>
              <Tile label="Approved by payers" sub={`${overall.decided - overall.rejected} paid`}>
                <MoneyLines totals={approved} big />
              </Tile>
              <Tile label="Patient share billed">
                <MoneyLines totals={patientShare} big />
              </Tile>
              <Tile label="Rejection rate" sub={`${overall.rejected} of ${overall.decided} decided`}>
                <span className="text-2xl font-bold text-slate-900">{overall.decided ? `${Math.round(ratio(overall.rejected, overall.decided))}%` : "—"}</span>
              </Tile>
            </div>

            <div className="grid gap-6 lg:grid-cols-5">
              <Card title="Stage funnel" subtitle="Where claims are now. Tap a stage to open it in Claims." action={<span className="text-xs text-slate-500">{cases.length} claims</span>} className="h-full lg:col-span-3">
                <ul className="space-y-0.5">
                  {funnel.map((f) => (
                    <li key={f.id}>
                      <button onClick={() => nav(filterQs({ stage: f.id }))} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-xs transition-colors hover:bg-slate-50">
                        <span className="w-32 truncate text-left text-slate-500">{f.name}</span>
                        <div className="flex-1">
                          <Bar pct={(f.n / maxStage) * 100} tone={f.color} />
                        </div>
                        <span className="w-6 text-right font-mono font-semibold text-slate-900">{f.n}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title="Claims raised per week" subtitle="Last 8 weeks, follows clinic and payer" className="h-full lg:col-span-2">
                <svg viewBox="0 0 320 180" className="w-full" role="img" aria-label="Claims raised per week">
                  {[0.5, 1].map((f) => (
                    <line key={f} x1="0" x2="320" y1={150 - f * 120} y2={150 - f * 120} stroke="#E2E8F0" strokeDasharray="3 4" />
                  ))}
                  {weekly.map((w, i) => {
                    const h = (w.n / maxWeek) * 120;
                    const x = i * 40 + 6;
                    return (
                      <g key={i}>
                        <rect x={x} y={150 - h} width="28" height={h} rx="6" fill={i === 7 ? "#1E293B" : "#CBD5E1"} className="cursor-pointer hover:opacity-75" onClick={() => nav(filterQs({ sort: "raised", scope: "" }))}>
                          <title>{`${w.n} claims. Click to open newest first`}</title>
                        </rect>
                        <text x={x + 14} y={150 - h - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="#1E293B">{w.n}</text>
                        <text x={x + 14} y="170" textAnchor="middle" fontSize="10" fill="#94A3B8">{w.label}</text>
                      </g>
                    );
                  })}
                </svg>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <BarCard title="Claims by payer" subtitle="Tap a bar to open that payer's claims" rows={byPayer} onClick={(id) => nav(filterQs({ payer: id }))} />
              <BarCard title="Claims by clinic" subtitle="Tap a bar to open that clinic's claims" rows={byClinic} onClick={(id) => nav(filterQs({ clinic: id }))} />
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">{tab === "payer" ? "By payer" : tab === "clinic" ? "By clinic" : "Team"}</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Tap a row to open those claims.</p>
            </div>
            {table.rows.length === 0 ? (
              <Card>
                <EmptyState title="No claims match these filters" hint="Widen the date range or reset the clinic and payer filters." action={<Button size="sm" onClick={resetFilters}>Reset filters</Button>} />
              </Card>
            ) : (
              <TableComponent<Row> key={tab} tableId={`reports-${tab}`} data={table.rows} columns={columns} getRowId={(r) => r.key} onRowClick={drill} enableSelection={false} enableColumnCustomization={false} pagination={false} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function BarCard({ title, subtitle, rows, onClick }: { title: string; subtitle: string; rows: { id: string; label: string; n: number }[]; onClick: (id: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Card title={title} subtitle={subtitle} className="h-full">
      {rows.length === 0 ? (
        <EmptyState title="No claims in view" />
      ) : (
        <ul className="space-y-0.5">
          {rows.map((r) => (
            <li key={r.id}>
              <button onClick={() => onClick(r.id)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-xs hover:bg-slate-50">
                <span className="w-36 truncate text-left text-slate-500">{r.label}</span>
                <div className="flex-1">
                  <Bar pct={(r.n / max) * 100} tone="#1E293B" />
                </div>
                <span className="w-6 text-right font-mono font-semibold text-slate-900">{r.n}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Pills<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white p-1">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} className={clsx("rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors", value === o.id ? "bg-[#1E293B] text-white font-semibold" : "text-[#45515e] hover:text-[#222222]")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>
        {label}
      </span>
      {children}
    </div>
  );
}
