import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { motion } from "motion/react";
import { Download } from "lucide-react";
import { useApp } from "../context";
import { useCases } from "../data/store";
import { useNow } from "../lib/useNow";
import { STAGE_LABEL } from "../data/queues";
import { CLINICS, PAYERS, WORKERS } from "../data/refdata";
import type { ClaimCase, StageKey } from "../data/types";
import { sumByCurrency } from "../lib/format";
import { Bar, Button, Card, CountUp, EASE, EmptyState, MoneyLines, PageHeader, Reveal, Segmented, Tile, toast } from "../components/ui";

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
  bar?: number;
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
    return { key, label, sub, bar: ratio(s.rejected, s.decided), cols: [s.total, s.decided, pct(s.rejected, s.decided), pct(s.firstPass, s.decided), s.avg === null ? "—" : s.avg.toFixed(1)] };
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
      toast(`Opening queues for ${r.label}`, "info");
      nav("/queues");
    }
  };

  const filtersOn = clinic !== "all" || payer !== "all" || period !== "all";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Reveal>
        <PageHeader
          title="Reports"
          subtitle="How the claims business is doing. Rupees and dollars are never added together."
          actions={
            <>
              {filtersOn && (
                <Button
                  size="sm"
                  onClick={() => {
                    setPeriod("all");
                    setPayer("all");
                    setClinicSel("all");
                    toast("Filters reset", "info");
                  }}
                >
                  Reset filters
                </Button>
              )}
              <Button variant="primary" onClick={exportCsv}>
                <Download className="h-4 w-4" /> Export CSV
              </Button>
            </>
          }
        />
      </Reveal>

      <Reveal i={1}>
        <div className="glass flex flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl px-5 py-3.5">
          <Filter label="Period">
            <Segmented id="rep-period" size="sm" value={period} onChange={setPeriod} options={[{ value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "all", label: "All time" }]} />
          </Filter>
          <Filter label="Clinic">
            <Segmented id="rep-clinic" size="sm" value={clinic} onChange={setClinicSel} options={[{ value: "all", label: "All" }, ...CLINICS.map((c) => ({ value: c.id, label: c.name }))]} />
          </Filter>
          <Filter label="Payer">
            <Segmented id="rep-payer" size="sm" value={payer} onChange={setPayer} options={[{ value: "all", label: "All" }, ...PAYERS.map((p) => ({ value: p.id, label: p.name }))]} />
          </Filter>
          <span className="ml-auto text-xs text-[var(--muted-foreground)]">{cases.length} claims in view</span>
        </div>
      </Reveal>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Tile i={2} accent="var(--primary)" label="Claimed" sub={`${cases.length} claims`}>
          <MoneyLines totals={claimed} big />
        </Tile>
        <Tile i={3} accent="var(--success)" label="Approved by payers" sub={`${overall.decided - overall.rejected} paid`}>
          <MoneyLines totals={approved} big />
        </Tile>
        <Tile i={4} accent="var(--warning)" label="Patient share billed">
          <MoneyLines totals={patientShare} big />
        </Tile>
        <Tile i={5} accent="var(--danger)" label="Rejection rate" sub={`${overall.rejected} of ${overall.decided} decided`}>
          <span className="text-3xl font-semibold">
            {overall.decided ? <CountUp value={ratio(overall.rejected, overall.decided)} format={(n) => `${Math.round(n)}%`} /> : "—"}
          </span>
        </Tile>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Reveal i={6} className="lg:col-span-3">
          <Card title="Where claims are now" subtitle="Tap a stage to open its queue" action={<span className="text-xs text-[var(--muted-foreground)]">{cases.length} claims</span>} className="h-full">
            <ul className="space-y-0.5">
              {counts.map(({ s, n }, i) => (
                <li key={s}>
                  <button
                    onClick={() => {
                      const q = STAGE_QUEUE[s];
                      toast(`${n} claims ${STAGE_LABEL[s].toLowerCase()}`, "info");
                      nav(q ? `/queues?q=${q}` : "/claims");
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-1.5 text-sm transition-colors hover:bg-[var(--primary-soft)]"
                  >
                    <span className="w-32 text-left text-[var(--muted-foreground)]">{STAGE_LABEL[s]}</span>
                    <div className="flex-1">
                      <Bar pct={(n / maxStage) * 100} tone={s === "rejected" ? "var(--danger)" : s === "closed" ? "var(--success)" : "var(--primary)"} delay={i * 0.04} />
                    </div>
                    <span className="w-6 text-right font-semibold">{n}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </Reveal>

        <Reveal i={7} className="lg:col-span-2">
          <Card title="Claims raised per week" subtitle="Last 8 weeks, follows clinic and payer" className="h-full">
            <svg viewBox="0 0 320 180" className="w-full" role="img" aria-label="Claims raised per week">
              {[0.5, 1].map((f) => (
                <line key={f} x1="0" x2="320" y1={150 - f * 120} y2={150 - f * 120} stroke="var(--border)" strokeDasharray="3 4" />
              ))}
              {weekly.map((w, i) => {
                const h = (w.n / maxWeek) * 120;
                const x = i * 40 + 6;
                return (
                  <g key={i}>
                    <motion.rect
                      x={x}
                      width="28"
                      rx="9"
                      fill={i === 7 ? "var(--primary)" : "var(--primary-soft)"}
                      stroke="var(--primary)"
                      strokeWidth="1"
                      initial={{ y: 150, height: 0 }}
                      animate={{ y: 150 - h, height: h }}
                      transition={{ duration: 0.8, ease: EASE, delay: i * 0.05 }}
                      whileHover={{ opacity: 0.75 }}
                      style={{ cursor: "pointer" }}
                      onClick={() => toast(`${w.n} claims raised ${w.label === "Now" ? "this week" : `${w.label.slice(1)} weeks ago`}`, "info")}
                    >
                      <title>{`${w.n} claims`}</title>
                    </motion.rect>
                    <text x={x + 14} y={150 - h - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--foreground)">
                      {w.n}
                    </text>
                    <text x={x + 14} y="170" textAnchor="middle" fontSize="10" fill="var(--muted-foreground)">
                      {w.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </Card>
        </Reveal>
      </div>

      <Reveal i={8}>
        <Card
          title="Breakdown"
          subtitle={view === "team" ? "Actions logged on cases" : "Tap a row to filter the whole report to it"}
          action={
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
          }
        >
          {table.rows.length === 0 ? (
            <EmptyState title="No claims match these filters" hint="Widen the period or reset the clinic and payer filters." action={<Button size="sm" onClick={() => { setPeriod("all"); setPayer("all"); setClinicSel("all"); }}>Reset filters</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-[var(--muted-foreground)]">
                  <tr>
                    {table.head.map((h, i) => (
                      <th key={h} className={i === 0 ? "pb-2 font-medium" : "pb-2 text-right font-medium"}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((r) => {
                    const active = (view === "payer" && payer === r.key) || (view === "clinic" && clinic === r.key);
                    return (
                      <tr
                        key={r.key}
                        onClick={() => onRow(r)}
                        className={`cursor-pointer border-t border-[var(--border)] transition-colors hover:bg-[var(--primary-soft)] ${active ? "bg-[var(--primary-soft)]" : ""}`}
                      >
                        <td className="rounded-l-2xl px-2 py-2.5">
                          <span className="font-medium">{r.label}</span> {r.sub && <span className="text-xs text-[var(--muted-foreground)]">{r.sub}</span>}
                          {r.bar !== undefined && (
                            <div className="mt-1.5 w-40">
                              <Bar pct={r.bar} tone="var(--danger)" />
                            </div>
                          )}
                        </td>
                        {r.cols.map((v, i) => (
                          <td key={i} className="px-2 py-2.5 text-right">
                            {v}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </Reveal>
    </div>
  );
}

function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium text-[var(--muted-foreground)]">{label}</span>
      {children}
    </div>
  );
}
