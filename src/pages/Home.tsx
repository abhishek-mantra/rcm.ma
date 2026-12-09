import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import clsx from "clsx";
import { Play, UserPlus } from "lucide-react";
import { canSee, seesAllQueues } from "../data/permissions";
import { useApp } from "../context";
import { useCases } from "../data/store";
import { useNow } from "../lib/useNow";
import { QUEUES, queueOf, BALL_LABEL } from "../data/queues";
import { CLINICS, WORKERS, clinicById, payerById, staffById } from "../data/refdata";
import type { Ball, ClaimCase } from "../data/types";
import { ageDays, slaState, sumByCurrency, fmtMoney, currencyOf } from "../lib/format";
import { Bar, BallChip, Card, EmptyState, MoneyLines, Segmented, SlaChip, Tile } from "../components/ui";
import { Badge, Button, PageHeader, TableComponent, toast } from "../kit";

const DAY = 86_400_000;
const IN_PROGRESS = new Set(["new", "to_verify", "preauth", "waiting_clinic", "ready_to_submit", "with_payer", "payer_query"]);

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);
const ratio = (n: number, d: number) => (d === 0 ? 0 : (n / d) * 100);
const BIG = "text-2xl font-bold text-slate-900";

type Period = "7" | "30" | "90";

/** Makes any block a keyboard-friendly click target. */
function Hit({ onClick, children, className, label }: { onClick: () => void; children: ReactNode; className?: string; label: string }) {
  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={label}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
      className={clsx("cursor-pointer rounded-2xl outline-none hover:[&>div]:border-slate-300 focus-visible:ring-2 focus-visible:ring-blue-500", className)}
    >
      {children}
    </div>
  );
}

const tableProps = { enableSelection: false, enableColumnCustomization: false, pagination: false } as const;

export default function Home() {
  const { clinicId, persona } = useApp();
  const all = useCases();
  const now = useNow();
  const nav = useNavigate();
  const [period, setPeriod] = useState<Period>("30");

  const isLead = persona.id === "lead";
  const isAm = persona.id === "am";
  const isWorker = !seesAllQueues(persona) && !isAm;
  const cases = useMemo(
    () => all.filter((c) => (clinicId === "all" || c.clinicId === clinicId) && (!isWorker || c.assignedTo === persona.userId)),
    [all, clinicId, isWorker, persona.userId],
  );
  const reportsPath = canSee(persona, "/reports") ? "/reports" : "/claims";
  const me = staffById(persona.userId)!;

  const inProgress = cases.filter((c) => IN_PROGRESS.has(c.stage));
  const rejected = cases.filter((c) => c.stage === "rejected");
  const settledRecently = cases.filter((c) => c.decision && c.decision.approved > 0 && c.settledAt && now - c.settledAt <= Number(period) * DAY);
  const decided = cases.filter((c) => c.decision);
  const paid = decided.filter((c) => c.decision!.approved > 0);
  const avgDays = paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null;
  const firstPass = decided.filter((c) => c.decision!.firstPass).length;

  // Quick actions: the most urgent case assigned to me. Never auto-assigns.
  const queued = cases.filter((c) => queueOf(c, now));
  const byDue = (a: ClaimCase, b: ClaimCase) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity);
  const mine = queued.filter((c) => c.assignedTo === persona.userId).sort(byDue);
  const unassigned = queued.filter((c) => c.assignedTo === null).sort(byDue);
  const overdue = queued.filter((c) => slaState(c.dueAt, now) === "breached").length;

  const startNext = () => {
    const next = mine[0];
    if (!next) return toast("Nothing assigned to you yet. The team lead assigns cases", "info");
    toast(`Starting ${next.id} · ${next.patient}`);
    nav(`/claims/${next.id}`);
  };

  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const scope = clinicId === "all" ? "all clinics" : clinicById(clinicId).name;

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title={`${greeting}, ${me.name.split(" ")[0]}`}
          subtitle={
            isWorker
              ? `${persona.label} · showing only cases assigned to you · ${mine.length} on your list, ${overdue} overdue`
              : isLead
                ? `${persona.label} · ${scope} · whole team · ${unassigned.length} unassigned, ${overdue} overdue`
                : `${persona.label} · ${scope} · all cases`
          }
          actions={
            isLead ? (
              <Button size="sm" onClick={() => nav(unassigned.length ? `/claims?view=${queueOf(unassigned[0], now)!.key}&who=unassigned` : "/claims")}>
                <UserPlus className="h-4 w-4" /> Assign work{unassigned.length > 0 ? ` (${unassigned.length} unassigned)` : ""}
              </Button>
            ) : isWorker ? (
              <Button size="sm" onClick={startNext} disabled={mine.length === 0} title={mine.length === 0 ? "Nothing assigned to you yet. The team lead assigns cases" : undefined}>
                <Play className="h-4 w-4" /> Start next case
              </Button>
            ) : undefined
          }
        />

        {/* Money and health */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>
              Settled window
            </span>
            <Segmented
              id="home-period"
              size="sm"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "7", label: "7 days" },
                { value: "30", label: "30 days" },
                { value: "90", label: "90 days" },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Hit label="Open claims in progress" className="h-full" onClick={() => nav("/claims")}>
              <Tile label="In progress with insurers" sub={`${inProgress.length} claims`}>
                <MoneyLines big totals={sumByCurrency(inProgress, (c) => c.amount)} />
              </Tile>
            </Hit>
            <Hit label="Settled claims" className="h-full" onClick={() => nav("/claims")}>
              <Tile label={`Settled, last ${period} days`} sub={`${settledRecently.length} claims`}>
                <MoneyLines big totals={sumByCurrency(settledRecently, (c) => c.decision!.approved)} />
              </Tile>
            </Hit>
            <Hit label="Rejected claims" className="h-full" onClick={() => nav(isAm ? "/claims?stage=rejected" : "/claims?view=rejected")}>
              <Tile label="Rejected, to work" sub={`${rejected.length} claims`}>
                <MoneyLines big totals={sumByCurrency(rejected, (c) => c.amount)} />
              </Tile>
            </Hit>
            <Hit label="Payer performance report" className="h-full" onClick={() => nav(reportsPath)}>
              <Tile label="Avg days to settle" sub={`${paid.length} paid claims`}>
                <div className={BIG}>{avgDays === null ? "—" : avgDays.toFixed(1)}</div>
              </Tile>
            </Hit>
            <Hit label="Rejection and first-pass report" className="h-full col-span-2 lg:col-span-1" onClick={() => nav(reportsPath)}>
              <Tile label="First-pass acceptance" sub={`Rejection rate ${pct(decided.filter((c) => c.stage === "rejected").length, decided.length)}`}>
                <div className={BIG}>{decided.length === 0 ? "—" : `${Math.round(ratio(firstPass, decided.length))}%`}</div>
              </Tile>
            </Hit>
          </div>
        </div>

        {/* Persona-specific panel */}
        {isLead ? <TeamWorkload cases={cases} now={now} /> : isAm ? <ClinicHealth /> : <MyDay cases={cases} now={now} />}

        {/* Queues */}
        {!isAm && (
          <Card
            title="Queues"
            subtitle="Tap a queue to start working it"
            action={
              <button type="button" onClick={() => nav("/claims")} className="text-xs font-semibold text-[#1456f0] hover:underline cursor-pointer">
                Open claims
              </button>
            }
          >
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {QUEUES.map((q) => {
                const items = cases.filter((c) => q.match(c, now));
                const breached = items.filter((c) => slaState(c.dueAt, now) === "breached").length;
                return (
                  <button
                    key={q.key}
                    onClick={() => nav(`/claims?view=${q.key}`)}
                    className="cursor-pointer rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition-colors hover:border-blue-200/60 hover:bg-blue-50/50"
                  >
                    <div className="text-[11px] font-medium text-slate-500 truncate">{q.label}</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-xl font-bold text-slate-900 tabular-nums" style={{ fontFamily: "Outfit, sans-serif" }}>
                        {items.length}
                      </span>
                      {breached > 0 && <Badge tone="red">{breached} overdue</Badge>}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <Aging cases={cases} now={now} />
          <BallInCourt cases={cases} />
        </div>
      </div>
    </div>
  );
}

/* ---------- Persona panels ---------- */

function PanelTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">{title}</h2>
      {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
    </div>
  );
}

function MyDay({ cases, now }: { cases: ClaimCase[]; now: number }) {
  const nav = useNavigate();
  const shown = cases.filter((c) => queueOf(c, now)).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));

  return (
    <div>
      <PanelTitle title="My day" subtitle={`${shown.length} assigned to you and waiting on a step`} />
      {shown.length === 0 ? (
        <Card>
          <EmptyState title="Nothing assigned to you yet" hint="The team lead assigns cases. They will show up here." />
        </Card>
      ) : (
        <TableComponent<ClaimCase>
          {...tableProps}
          tableId="home-my-day"
          data={shown.slice(0, 7)}
          getRowId={(c) => c.id}
          onRowClick={(c) => nav(`/claims/${c.id}`)}
          columns={[
            {
              id: "case",
              header: "Case",
              render: (c) => (
                <span className="whitespace-nowrap">
                  <span className="font-mono text-slate-500">{c.id}</span> <span className="font-medium text-slate-900">{c.patient}</span>
                </span>
              ),
            },
            { id: "queue", header: "Queue", render: (c) => <span>{queueOf(c, now)!.label}</span> },
            { id: "payer", header: "Payer", render: (c) => <span>{payerById(c.payerId).name}</span> },
            { id: "amount", header: "Amount", render: (c) => <span className="font-mono">{fmtMoney(c.amount, currencyOf(c))}</span> },
            { id: "due", header: "Due", render: (c) => <SlaChip dueAt={c.dueAt} now={now} followUp={c.stage === "with_payer"} /> },
          ]}
        />
      )}
    </div>
  );
}

function TeamWorkload({ cases, now }: { cases: ClaimCase[]; now: number }) {
  const nav = useNavigate();
  const queued = cases.filter((c) => queueOf(c, now));
  const rows = [
    ...WORKERS.map((w) => ({ id: w.id, name: w.name, role: w.role, items: queued.filter((c) => c.assignedTo === w.id) })),
    { id: "none", name: "Unassigned", role: "", items: queued.filter((c) => c.assignedTo === null) },
  ];
  const max = Math.max(1, ...rows.map((r) => r.items.length));

  const open = (r: (typeof rows)[number]) => {
    const worst = [...r.items].sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))[0];
    if (!worst) return toast(`${r.name} has nothing in queues`, "info");
    const q = queueOf(worst, now)!;
    toast(`Opening ${q.label} for ${r.name}`, "info");
    nav(`/claims?view=${q.key}&who=${r.id === "none" ? "unassigned" : r.id}`);
  };

  return (
    <div>
      <PanelTitle title="Team workload" subtitle="Cases currently in a queue. Tap a person to open their most urgent queue, filtered to them." />
      <TableComponent<(typeof rows)[number]>
        {...tableProps}
        tableId="home-workload"
        data={rows}
        getRowId={(r) => r.id}
        onRowClick={open}
        columns={[
          {
            id: "person",
            header: "Person",
            render: (r) => (
              <span className="whitespace-nowrap">
                <span className={clsx("font-medium", r.id === "none" ? "text-amber-600" : "text-slate-900")}>{r.name}</span>
                {r.role && <span className="ml-2 text-slate-400">{r.role}</span>}
              </span>
            ),
          },
          {
            id: "load",
            header: "Workload",
            minWidth: 220,
            render: (r) => (
              <div className="w-full min-w-[180px]">
                <Bar pct={(r.items.length / max) * 100} tone={r.id === "none" ? "#d97706" : "#1E293B"} />
              </div>
            ),
          },
          { id: "n", header: "Cases", align: "right", render: (r) => <span className="font-mono font-semibold">{r.items.length}</span> },
          {
            id: "overdue",
            header: "Overdue",
            render: (r) => {
              const b = r.items.filter((c) => slaState(c.dueAt, now) === "breached").length;
              return b > 0 ? <Badge tone="red">{b} overdue</Badge> : <span className="text-slate-400">—</span>;
            },
          },
        ]}
      />
    </div>
  );
}

function ClinicHealth() {
  const all = useCases();
  const now = useNow();
  const nav = useNavigate();
  const rows = CLINICS.map((cl) => {
    const mine = all.filter((c) => c.clinicId === cl.id);
    const waiting = mine.filter((c) => c.stage === "waiting_clinic");
    const longest = waiting.length ? Math.max(...waiting.map((c) => ageDays(c, now))) : 0;
    const decided = mine.filter((c) => c.decision);
    const paid = decided.filter((c) => c.decision!.approved > 0);
    const avg = paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null;
    return {
      id: cl.id,
      name: cl.name,
      country: cl.country,
      open: mine.filter((c) => c.stage !== "closed").length,
      waiting: waiting.length,
      longest,
      firstPass: pct(decided.filter((c) => c.decision!.firstPass).length, decided.length),
      avg,
    };
  });
  return (
    <div>
      <PanelTitle title="Clinic health" subtitle="Tap a clinic to see its profile" />
      <TableComponent<(typeof rows)[number]>
        {...tableProps}
        tableId="home-clinic-health"
        data={rows}
        getRowId={(r) => r.id}
        onRowClick={() => nav("/clinics")}
        columns={[
          {
            id: "clinic",
            header: "Clinic",
            render: (r) => (
              <span className="whitespace-nowrap">
                <span className="font-medium text-slate-900">{r.name}</span> <span className="text-slate-400">{r.country}</span>
              </span>
            ),
          },
          { id: "open", header: "Open cases", align: "right", render: (r) => <span className="font-mono">{r.open}</span> },
          { id: "waiting", header: "Waiting on clinic", align: "right", render: (r) => <span className="font-mono">{r.waiting}</span> },
          { id: "longest", header: "Longest wait", align: "right", render: (r) => <span className="font-mono">{r.waiting ? `${r.longest}d` : "—"}</span> },
          { id: "fp", header: "First-pass", align: "right", render: (r) => <span className="font-mono">{r.firstPass}</span> },
          { id: "avg", header: "Avg days", align: "right", render: (r) => <span className="font-mono">{r.avg === null ? "—" : r.avg.toFixed(1)}</span> },
        ]}
      />
    </div>
  );
}

/* ---------- Shared panels ---------- */

const BUCKETS: { label: string; from: number; to: number; tone: string }[] = [
  { label: "0–30 days", from: 0, to: 30, tone: "#1E293B" },
  { label: "31–60 days", from: 31, to: 60, tone: "#1E293B" },
  { label: "61–90 days", from: 61, to: 90, tone: "#d97706" },
  { label: "90+ days", from: 91, to: Infinity, tone: "#dc2626" },
];

function Aging({ cases, now }: { cases: ClaimCase[]; now: number }) {
  const nav = useNavigate();
  const open = cases.filter((c) => c.stage !== "closed");
  const rows = BUCKETS.map((b) => ({
    ...b,
    items: open.filter((c) => {
      const a = ageDays(c, now);
      return a >= b.from && a <= b.to;
    }),
  }));
  const max = Math.max(1, ...rows.map((r) => r.items.length));

  return (
    <Card title="Aging of open claims" subtitle="Since the clinic raised them. Tap a bucket to browse claims." className="h-full">
      <div className="space-y-1">
        {rows.map((r) => (
          <button
            key={r.label}
            onClick={() => {
              toast(`${r.items.length} claims aged ${r.label}`, "info");
              nav("/claims");
            }}
            className="grid w-full cursor-pointer grid-cols-[80px_1fr_auto] items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors hover:bg-slate-50"
          >
            <span className="text-slate-500">{r.label}</span>
            <Bar pct={(r.items.length / max) * 100} tone={r.tone} />
            <span className="flex items-center gap-3">
              <span className="w-5 text-right font-mono font-semibold text-slate-900">{r.items.length}</span>
              <span className="min-w-[88px] text-right font-mono text-slate-500">
                {sumByCurrency(r.items, (c) => c.amount)
                  .map(([cur, v]) => fmtMoney(v, cur, true))
                  .join(" · ") || "—"}
              </span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}

const BALL_ORDER: Ball[] = ["team", "clinic", "payer", "patient"];
const BALL_COLOR: Record<string, string> = { team: "#1E293B", clinic: "#d97706", payer: "#8b5cf6", patient: "#94a3b8" };
const BALL_VIEW: Record<string, string> = { team: "/claims", clinic: "/claims?view=clinic", payer: "/claims?view=followup", patient: "/claims?view=balance" };

function BallInCourt({ cases }: { cases: ClaimCase[] }) {
  const nav = useNavigate();
  const { persona } = useApp();
  const [hover, setHover] = useState<Ball | null>(null);
  const open = cases.filter((c) => c.ball !== "none");
  const counts = BALL_ORDER.map((b) => ({ ball: b, n: open.filter((c) => c.ball === b).length }));
  const toClaims = persona.id === "am";
  const go = (b: Ball) => {
    toast(`Opening ${BALL_LABEL[b]} cases`, "info");
    nav(toClaims ? `/claims?ball=${b}` : BALL_VIEW[b]);
  };

  return (
    <Card title="Ball in whose court" subtitle={`${open.length} open claims. Tap a segment to work those cases.`} className="h-full">
      <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-slate-100">
        {counts.map(({ ball, n }) => (
          <button
            key={ball}
            aria-label={`${BALL_LABEL[ball]}: ${n}`}
            onClick={() => go(ball)}
            onMouseEnter={() => setHover(ball)}
            onMouseLeave={() => setHover(null)}
            className="h-full cursor-pointer transition-opacity"
            style={{ width: `${ratio(n, Math.max(1, open.length))}%`, background: BALL_COLOR[ball], opacity: hover && hover !== ball ? 0.45 : 1 }}
          />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {counts.map(({ ball, n }) => (
          <button
            key={ball}
            onClick={() => go(ball)}
            onMouseEnter={() => setHover(ball)}
            onMouseLeave={() => setHover(null)}
            className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-slate-50"
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: BALL_COLOR[ball] }} />
            <span className="text-slate-500">{BALL_LABEL[ball]}</span>
            <span className="ml-auto font-mono font-semibold text-slate-900">{n}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 text-[11px] text-slate-500">
        <BallChip ball="clinic" /> cases are the ones the clinic is holding up. Chase them from the Waiting on clinic queue.
      </div>
    </Card>
  );
}
