import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Download } from "lucide-react";
import { useApp } from "../context";
import { useCases } from "../data/store";
import { useNow } from "../lib/useNow";
import { STAGE_LABEL } from "../data/queues";
import { CLINICS, PAYERS, WORKERS } from "../data/refdata";
import type { ClaimCase, StageKey } from "../data/types";
import { sumByCurrency } from "../lib/format";
import { Bar, Card, EmptyState, MoneyLines, Segmented, Tile } from "../components/ui";
import { Button, PageHeader, TableComponent, toast } from "../kit";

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

const FUNNEL: StageKey[] = ["new", "to_verify", "preauth", "waiting_clinic", "ready_to_submit", "with_payer", "payer_query", "rejected", "settlement", "patient_balance", "closed"];
const STAGE_QUEUE: Partial<Record<StageKey, string>> = {
  new: "new",
  to_verify: "verify",
  preauth: "preauth",
  ready_to_submit: "submit",
  waiting_clinic: "clinic",
  with_payer: "followup",
  payer_query: "query",
  rejected: "rejected",
  settlement: "settlement",
  patient_balance: "balance",
};

type Period = "30" | "90" | "all";
type View = "payer" | "clinic" | "team";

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
  const { clinicId } = useApp();
  const all = useCases();
  const now = useNow();
  const nav = useNavigate();

  const [period, setPeriod] = useState<Period>("all");
  const [clinicSel, setClinicSel] = useState<string | null>(null);
  const [payer, setPayer] = useState("all");
  const [view, setView] = useState<View>("payer");
  useEffect(() => setClinicSel(null), [clinicId]);
  const clinic = clinicSel ?? clinicId;

  const cases = useMemo(
    () =>
      all.filter(
        (c) =>
          (clinic === "all" || c.clinicId === clinic) &&
          (payer === "all" || c.payerId === payer) &&
          (period === "all" || now - c.raisedAt <= Number(period) * DAY),
      ),
    [all, clinic, payer, period, now],
  );

  const claimed = sumByCurrency(cases, (c) => c.amount);
  const approved = sumByCurrency(cases, (c) => c.decision?.approved ?? 0);
  const patientShare = sumByCurrency(cases, (c) => c.decision?.patientOwes ?? 0);
  const overall = statsOf(cases);
  const counts = FUNNEL.map((s) => ({ s, n: cases.filter((c) => c.stage === s).length }));
  const maxStage = Math.max(1, ...counts.map((x) => x.n));

  // Weekly intake over the last 8 weeks (follows clinic and payer, not the period).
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
    if (view === "payer") {
      return {
        head: ["Payer / TPA", "Cases", "Decided", "Rejection rate", "First-pass", "Avg days to settle"],
        rows: PAYERS.map((p) => statRow(p.id, p.name, p.kind, cases.filter((c) => c.payerId === p.id))).filter((r) => r.cols[0] !== 0),
      };
    }
    if (view === "clinic") {
      return {
        head: ["Clinic", "Cases", "Decided", "Rejection rate", "First-pass", "Avg days to settle"],
        rows: CLINICS.map((cl) => statRow(cl.id, cl.name, cl.country, cases.filter((c) => c.clinicId === cl.id))).filter((r) => r.cols[0] !== 0),
      };
    }
    return {
      head: ["Person", "Open cases", "Closed", "Actions logged"],
      rows: WORKERS.map((w): Row => {
        const mine = cases.filter((c) => c.assignedTo === w.id);
        const open = mine.filter((c) => c.stage !== "closed").length;
        const actions = cases.reduce((n, c) => n + c.events.filter((e) => e.kind === "team" && e.actor === w.name).length, 0);
        return { key: w.id, label: w.name, sub: w.role, cols: [open, mine.length - open, actions] };
      }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cases, view]);

  const exportCsv = () => {
    const scope = `${clinic === "all" ? "all-clinics" : clinic}_${payer}_${period === "all" ? "all-time" : `${period}d`}`;
    const rows: (string | number)[][] = [table.head, ...table.rows.map((r) => [r.sub ? `${r.label} (${r.sub})` : r.label, ...r.cols])];
    download(`rcm-report-${view}_${scope}_${new Date(now).toISOString().slice(0, 10)}.csv`, rows);
    toast(`Exported ${table.rows.length} rows to CSV`);
  };

  const onRow = (r: Row) => {
    if (view === "payer") {
      setPayer(payer === r.key ? "all" : r.key);
      toast(payer === r.key ? "Payer filter cleared" : `Filtered to ${r.label}`, "info");
    } else if (view === "clinic") {
      setClinicSel(clinic === r.key ? "all" : r.key);
      toast(clinic === r.key ? "Showing all clinics" : `Filtered to ${r.label}`, "info");
    } else {
      toast(`Opening claims for ${r.label}`, "info");
      nav(`/claims?who=${r.key}`);
    }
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
              <Button size="sm" onClick={exportCsv}>
                <Download className="h-4 w-4" /> Export CSV
              </Button>
            </>
          }
        />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3.5 shadow-xs">
          <Filter label="Period">
            <Segmented id="rep-period" size="sm" value={period} onChange={setPeriod} options={[{ value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "all", label: "All time" }]} />
          </Filter>
          <Filter label="Clinic">
            <Segmented id="rep-clinic" size="sm" value={clinic} onChange={setClinicSel} options={[{ value: "all", label: "All" }, ...CLINICS.map((c) => ({ value: c.id, label: c.name }))]} />
          </Filter>
          <Filter label="Payer">
            <Segmented id="rep-payer" size="sm" value={payer} onChange={setPayer} options={[{ value: "all", label: "All" }, ...PAYERS.map((p) => ({ value: p.id, label: p.name }))]} />
          </Filter>
          <span className="ml-auto text-xs text-slate-500">{cases.length} claims in view</span>
        </div>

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
          <Card
            title="Where claims are now"
            subtitle="Tap a stage to open it in Claims"
            action={<span className="text-xs text-slate-500">{cases.length} claims</span>}
            className="h-full lg:col-span-3"
          >
            <ul className="space-y-0.5">
              {counts.map(({ s, n }) => (
                <li key={s}>
                  <button
                    onClick={() => {
                      const q = STAGE_QUEUE[s];
                      toast(`${n} claims ${STAGE_LABEL[s].toLowerCase()}`, "info");
                      nav(q ? `/claims?view=${q}` : `/claims?stage=${s}`);
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-xs transition-colors hover:bg-slate-50"
                  >
                    <span className="w-32 text-left text-slate-500">{STAGE_LABEL[s]}</span>
                    <div className="flex-1">
                      <Bar pct={(n / maxStage) * 100} tone={s === "rejected" ? "#dc2626" : s === "closed" ? "#10b981" : "#1E293B"} />
                    </div>
                    <span className="w-6 text-right font-mono font-semibold text-slate-900">{n}</span>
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
                    <rect
                      x={x}
                      y={150 - h}
                      width="28"
                      height={h}
                      rx="6"
                      fill={i === 7 ? "#1E293B" : "#CBD5E1"}
                      className="cursor-pointer hover:opacity-75"
                      onClick={() => toast(`${w.n} claims raised ${w.label === "Now" ? "this week" : `${w.label.slice(1)} weeks ago`}`, "info")}
                    >
                      <title>{`${w.n} claims`}</title>
                    </rect>
                    <text x={x + 14} y={150 - h - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="#1E293B">
                      {w.n}
                    </text>
                    <text x={x + 14} y="170" textAnchor="middle" fontSize="10" fill="#94A3B8">
                      {w.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </Card>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">Breakdown</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">{view === "team" ? "Actions logged on cases. Tap a person to open their claims." : "Tap a row to filter the whole report to it"}</p>
            </div>
            <Segmented
              id="rep-view"
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "payer", label: "By payer" },
                { value: "clinic", label: "By clinic" },
                { value: "team", label: "Team" },
              ]}
            />
          </div>
          {table.rows.length === 0 ? (
            <Card>
              <EmptyState title="No claims match these filters" hint="Widen the period or reset the clinic and payer filters." action={<Button size="sm" onClick={resetFilters}>Reset filters</Button>} />
            </Card>
          ) : (
            <TableComponent<Row>
              key={view}
              tableId={`reports-${view}`}
              data={table.rows}
              columns={columns}
              getRowId={(r) => r.key}
              onRowClick={onRow}
              rowClassName={(r) => ((view === "payer" && payer === r.key) || (view === "clinic" && clinic === r.key) ? "bg-[#E8F0FE]" : "")}
              enableSelection={false}
              enableColumnCustomization={false}
              pagination={false}
            />
          )}
        </div>
      </div>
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
