import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import clsx from "clsx";
import { Activity as ActivityIcon, AlertTriangle, ListChecks, Play, UserPlus } from "lucide-react";
import { canAssign, canViewAudit, scopeOf, seesAllQueues } from "../data/permissions";
import { useApp } from "../context";
import { useCases } from "../data/store";
import { useAudit } from "../data/audit";
import { usePipeline } from "../data/pipeline";
import { useNow } from "../lib/useNow";
import { QUEUES, queueOf, BALL_LABEL, STAGE_LABEL } from "../data/queues";
import { CLINICS, PAYERS, WORKERS, clinicById, payerById } from "../data/refdata";
import type { Ball, ClaimCase } from "../data/types";
import { ageDays, slaState, sumByCurrency, fmtMoney, currencyOf } from "../lib/format";
import { Bar, BallChip, Card, EmptyState, SlaChip } from "../components/ui";
import { Badge, Button, MetricCapsuleRow, PageHeader, TableComponent, toast, type MetricCapsuleItem } from "../kit";
import { canSeeRoute, personaName, timeAgo } from "../components/shell/access";

const DAY = 86_400_000;
const IN_PROGRESS = new Set(["new", "to_verify", "preauth", "waiting_clinic", "ready_to_submit", "with_payer", "payer_query"]);

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);
const ratio = (n: number, d: number) => (d === 0 ? 0 : (n / d) * 100);

type Range = "today" | "7" | "30" | "90" | "all";
const RANGES: { id: Range; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
];
const RANGE_NOUN: Record<Range, string> = { today: "today", "7": "last 7 days", "30": "last 30 days", "90": "last 90 days", all: "all time" };

const tableProps = { enableSelection: false, enableColumnCustomization: false, pagination: false } as const;
const moneyOf = (cases: ClaimCase[], pick: (c: ClaimCase) => number) =>
  sumByCurrency(cases, pick).map(([cur, v]) => fmtMoney(v, cur, true)).join(" · ") || "—";

export default function Home() {
  const { clinicId, persona } = useApp();
  const all = useCases();
  usePipeline();
  const now = useNow();
  const nav = useNavigate();
  const [range, setRange] = useState<Range>("30");

  const teamView = seesAllQueues(persona);
  const isWorker = scopeOf(persona, "claims", "read") === "own";
  const isAm = !teamView && !isWorker;
  const sinceMs = range === "all" ? 0 : range === "today" ? new Date(now).setHours(0, 0, 0, 0) : now - Number(range) * DAY;
  const inRange = (t?: number | null) => t !== undefined && t !== null && t >= sinceMs;

  const cases = useMemo(
    () => all.filter((c) => (clinicId === "all" || c.clinicId === clinicId) && (!isWorker || c.assignedTo === persona.userId)),
    [all, clinicId, isWorker, persona.userId],
  );
  const name = personaName(persona);

  const open = cases.filter((c) => c.stage !== "closed");
  const inProgress = cases.filter((c) => IN_PROGRESS.has(c.stage));
  const rejected = cases.filter((c) => c.stage === "rejected");
  const raisedInRange = cases.filter((c) => inRange(c.raisedAt));
  const settled = cases.filter((c) => c.decision && c.decision.approved > 0 && inRange(c.settledAt));
  const decidedInRange = cases.filter((c) => c.decision && (c.settledAt ? inRange(c.settledAt) : range === "all"));
  const paid = decidedInRange.filter((c) => c.decision!.approved > 0);
  const avgDays = paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null;
  const firstPass = decidedInRange.filter((c) => c.decision!.firstPass).length;

  const queued = cases.filter((c) => queueOf(c, now));
  const byDue = (a: ClaimCase, b: ClaimCase) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity);
  const mine = queued.filter((c) => c.assignedTo === persona.userId).sort(byDue);
  const unassigned = queued.filter((c) => c.assignedTo === null).sort(byDue);
  const breached = queued.filter((c) => slaState(c.dueAt, now) === "breached").sort(byDue);
  const atRisk = queued.filter((c) => slaState(c.dueAt, now) === "at_risk").sort(byDue);
  const followUps = cases.filter((c) => c.stage === "with_payer" && c.dueAt !== null && c.dueAt <= now).sort(byDue);
  const waitingClinic = cases.filter((c) => c.stage === "waiting_clinic");

  const startNext = () => {
    const next = mine[0];
    if (!next) return toast("Nothing assigned to you yet. The team lead assigns cases", "info");
    toast(`Starting ${next.id} · ${next.patient}`);
    nav(`/claims/${next.id}`);
  };

  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const scope = clinicId === "all" ? "all clinics" : clinicById(clinicId).name;
  const sub = isWorker
    ? `${persona.label} · showing only cases assigned to you · ${mine.length} on your list, ${breached.length} overdue`
    : teamView
      ? `${persona.label} · ${scope} · whole team · ${unassigned.length} unassigned, ${breached.length} overdue`
      : `${persona.label} · ${scope} · clinic and payer health`;

  const kpis: MetricCapsuleItem[] = [
    { label: isWorker ? "On my list" : "Needs you", value: isWorker ? mine.length : queued.length, subLabel: "in queues", onClick: () => nav(isWorker ? "/claims?sort=due" : "/claims?sort=due") },
    { label: "SLA breached", value: breached.length, valueColor: breached.length ? "#dc2626" : undefined, subLabel: atRisk.length ? `${atRisk.length} at risk` : "none at risk", onClick: () => nav(breached[0] ? `/claims?view=${queueOf(breached[0], now)!.key}&sort=due` : "/claims?sort=due") },
    { label: "Raised", value: raisedInRange.length, subLabel: RANGE_NOUN[range], onClick: () => nav("/claims?sort=raised") },
    { label: "Open claims", value: open.length, subLabel: moneyOf(open, (c) => c.amount), onClick: () => nav("/claims?scope=open") },
    { label: "In progress", value: inProgress.length, subLabel: moneyOf(inProgress, (c) => c.amount), onClick: () => nav("/claims?scope=open&sort=amount") },
    { label: "Settled", value: settled.length, subLabel: moneyOf(settled, (c) => c.decision!.approved), onClick: () => nav("/claims?scope=closed") },
    { label: "Rejected", value: rejected.length, valueColor: rejected.length ? "#b45309" : undefined, subLabel: moneyOf(rejected, (c) => c.amount), onClick: () => nav("/claims?view=rejected") },
    { label: "First-pass", value: decidedInRange.length ? `${Math.round(ratio(firstPass, decidedInRange.length))}%` : "—", subLabel: `avg ${avgDays === null ? "—" : avgDays.toFixed(1)}d to settle`, onClick: () => nav(canSeeRoute(persona, "/reports") ? "/reports" : "/claims") },
  ];

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title={`${greeting}, ${name.split(" ")[0]}`}
          subtitle={sub}
          actions={
            canAssign(persona) ? (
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

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>
              Date range
            </span>
            <div className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white p-1 shadow-2xs">
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={clsx("rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors", range === r.id ? "bg-[#1E293B] text-white font-semibold" : "text-[#45515e] hover:text-[#222222]")}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <MetricCapsuleRow items={kpis} />
        </div>

        {/* My day / team panel */}
        {teamView ? <TeamWorkload cases={cases} now={now} /> : isAm ? <ClinicHealth /> : <MyDay cases={cases} now={now} />}
        {isAm && <PayerHealth />}

        <div className="grid gap-6 lg:grid-cols-2">
          <NeedsYou breached={breached} atRisk={atRisk} unassigned={teamView ? unassigned : []} now={now} />
          <ActiveTasks followUps={followUps} waitingClinic={waitingClinic} now={now} canWork={!isAm} />
        </div>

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
                const b = items.filter((c) => slaState(c.dueAt, now) === "breached").length;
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
                      {b > 0 && <Badge tone="red">{b} overdue</Badge>}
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

        <RecentActivity cases={cases} sinceMs={sinceMs} range={range} showAudit={canViewAudit(persona)} />
      </div>
    </div>
  );
}

/* ---------- Panels ---------- */

function PanelTitle({ title, subtitle, icon }: { title: string; subtitle?: string; icon?: ReactNode }) {
  return (
    <div className="mb-3">
      <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1E293B]">
        {icon}
        {title}
      </h2>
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
          data={shown.slice(0, 8)}
          getRowId={(c) => c.id}
          onRowClick={(c) => nav(`/claims/${c.id}`)}
          columns={[
            { id: "case", header: "Case", render: (c) => <span className="whitespace-nowrap"><span className="font-mono text-slate-500">{c.id}</span> <span className="font-medium text-slate-900">{c.patient}</span></span> },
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
    ...WORKERS.map((w) => ({ id: w.id, name: w.name, role: w.role as string, items: queued.filter((c) => c.assignedTo === w.id) })),
    { id: "none", name: "Unassigned", role: "", items: queued.filter((c) => c.assignedTo === null) },
  ];
  const max = Math.max(1, ...rows.map((r) => r.items.length));
  const openRow = (r: (typeof rows)[number]) => {
    const worst = [...r.items].sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))[0];
    if (!worst) return toast(`${r.name} has nothing in queues`, "info");
    nav(`/claims?view=${queueOf(worst, now)!.key}&who=${r.id === "none" ? "unassigned" : r.id}`);
  };
  return (
    <div>
      <PanelTitle title="Team workload" subtitle="Cases currently in a queue. Tap a person to open their most urgent queue, filtered to them." />
      <TableComponent<(typeof rows)[number]>
        {...tableProps}
        tableId="home-workload"
        data={rows}
        getRowId={(r) => r.id}
        onRowClick={openRow}
        columns={[
          { id: "person", header: "Person", render: (r) => <span className="whitespace-nowrap"><span className={clsx("font-medium", r.id === "none" ? "text-amber-600" : "text-slate-900")}>{r.name}</span>{r.role && <span className="ml-2 text-slate-400">{r.role}</span>}</span> },
          { id: "load", header: "Workload", minWidth: 220, render: (r) => <div className="w-full min-w-[180px]"><Bar pct={(r.items.length / max) * 100} tone={r.id === "none" ? "#d97706" : "#1E293B"} /></div> },
          { id: "n", header: "Cases", align: "right", render: (r) => <span className="font-mono font-semibold">{r.items.length}</span> },
          { id: "overdue", header: "Overdue", render: (r) => { const b = r.items.filter((c) => slaState(c.dueAt, now) === "breached").length; return b > 0 ? <Badge tone="red">{b} overdue</Badge> : <span className="text-slate-400">—</span>; } },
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
    return { id: cl.id, name: cl.name, country: cl.country, open: mine.filter((c) => c.stage !== "closed").length, waiting: waiting.length, longest, firstPass: pct(decided.filter((c) => c.decision!.firstPass).length, decided.length), avg: paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null };
  });
  return (
    <div>
      <PanelTitle title="Clinic health" subtitle="Tap a clinic to see its claims" />
      <TableComponent<(typeof rows)[number]>
        {...tableProps}
        tableId="home-clinic-health"
        data={rows}
        getRowId={(r) => r.id}
        onRowClick={(r) => nav(`/claims?clinic=${r.id}&scope=open`)}
        columns={[
          { id: "clinic", header: "Clinic", render: (r) => <span className="whitespace-nowrap"><span className="font-medium text-slate-900">{r.name}</span> <span className="text-slate-400">{r.country}</span></span> },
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

function PayerHealth() {
  const all = useCases();
  const nav = useNavigate();
  const rows = PAYERS.map((p) => {
    const mine = all.filter((c) => c.payerId === p.id);
    const decided = mine.filter((c) => c.decision);
    const paid = decided.filter((c) => c.decision!.approved > 0);
    return { id: p.id, name: p.name, kind: p.kind, open: mine.filter((c) => c.stage !== "closed").length, rejection: pct(decided.length - paid.length, decided.length), avg: paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null, tat: p.tatDays };
  });
  return (
    <div>
      <PanelTitle title="Payer health" subtitle="Tap a payer to see its claims" />
      <TableComponent<(typeof rows)[number]>
        {...tableProps}
        tableId="home-payer-health"
        data={rows}
        getRowId={(r) => r.id}
        onRowClick={(r) => nav(`/claims?payer=${r.id}&scope=open`)}
        columns={[
          { id: "payer", header: "Payer", render: (r) => <span className="whitespace-nowrap"><span className="font-medium text-slate-900">{r.name}</span> <span className="text-slate-400">{r.kind}</span></span> },
          { id: "open", header: "Open cases", align: "right", render: (r) => <span className="font-mono">{r.open}</span> },
          { id: "rej", header: "Rejection rate", align: "right", render: (r) => <span className="font-mono">{r.rejection}</span> },
          { id: "tat", header: "Usual TAT", align: "right", render: (r) => <span className="font-mono">{r.tat}d</span> },
          { id: "avg", header: "Avg days", align: "right", render: (r) => <span className="font-mono">{r.avg === null ? "—" : r.avg.toFixed(1)}</span> },
        ]}
      />
    </div>
  );
}

function NeedsYou({ breached, atRisk, unassigned, now }: { breached: ClaimCase[]; atRisk: ClaimCase[]; unassigned: ClaimCase[]; now: number }) {
  const nav = useNavigate();
  const rows = [...breached, ...atRisk, ...unassigned.filter((c) => !breached.includes(c) && !atRisk.includes(c))].slice(0, 6);
  return (
    <Card
      title="Needs you"
      subtitle="Overdue and about-to-be-overdue claims"
      action={<Badge tone={breached.length ? "red" : "gray"}>{breached.length + atRisk.length} urgent</Badge>}
      className="h-full"
    >
      {rows.length === 0 ? (
        <EmptyState title="All clear" hint="Nothing is overdue." />
      ) : (
        <ul className="space-y-0.5">
          {rows.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => nav(`/claims/${c.id}`)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-xs hover:bg-slate-50">
                <AlertTriangle className={clsx("h-3.5 w-3.5 shrink-0", slaState(c.dueAt, now) === "breached" ? "text-red-500" : "text-amber-500")} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-mono text-slate-500">{c.id}</span> <span className="font-medium text-slate-900">{c.patient}</span>
                  <span className="text-slate-400"> · {queueOf(c, now)?.label ?? STAGE_LABEL[c.stage]}{c.assignedTo === null ? " · unassigned" : ""}</span>
                </span>
                <SlaChip dueAt={c.dueAt} now={now} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ActiveTasks({ followUps, waitingClinic, now, canWork }: { followUps: ClaimCase[]; waitingClinic: ClaimCase[]; now: number; canWork: boolean }) {
  const nav = useNavigate();
  const tasks = [
    ...followUps.map((c) => ({ c, title: `Follow up with ${payerById(c.payerId).name}`, due: c.dueAt })),
    ...waitingClinic
      .filter((c) => ageDays(c, now) >= 2 || (c.asks ?? []).some((a) => !a.resolved))
      .map((c) => ({ c, title: `Chase ${clinicById(c.clinicId).name}`, due: c.dueAt })),
  ].slice(0, 6);
  return (
    <Card title="Active tasks" subtitle="Due follow-ups and clinic chases" action={<Badge tone="gray">{tasks.length} total</Badge>} className="h-full">
      {tasks.length === 0 ? (
        <EmptyState title="No active tasks" hint={canWork ? "Follow-ups due and clinic chases show up here." : "Nothing to chase right now."} />
      ) : (
        <ul className="space-y-0.5">
          {tasks.map(({ c, title, due }) => (
            <li key={`${c.id}-${title}`}>
              <button type="button" onClick={() => nav(`/claims/${c.id}`)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-xs hover:bg-slate-50">
                <ListChecks className="h-3.5 w-3.5 shrink-0 text-[#1456f0]" />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium text-slate-900">{title}</span>
                  <span className="text-slate-400"> · {c.id} {c.patient}</span>
                </span>
                {due !== null ? <SlaChip dueAt={due} now={now} followUp /> : <span className="text-slate-400">—</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

interface FeedItem {
  id: string;
  at: number;
  actor: string;
  text: string;
  to: string;
}

function RecentActivity({ cases, sinceMs, range, showAudit }: { cases: ClaimCase[]; sinceMs: number; range: Range; showAudit: boolean }) {
  const nav = useNavigate();
  const audit = useAudit();
  const now = useNow();
  const items = useMemo(() => {
    const out: FeedItem[] = [];
    for (const c of cases) {
      for (const e of c.events) if (e.at >= sinceMs) out.push({ id: `${c.id}-${e.id}`, at: e.at, actor: e.actor, text: `${c.id} ${c.patient}: ${e.text}`, to: `/claims/${c.id}` });
      for (const a of c.activities ?? []) if (a.at >= sinceMs) out.push({ id: `${c.id}-${a.id}`, at: a.at, actor: a.author, text: `${c.id} ${c.patient}: ${a.text}`, to: `/claims/${c.id}` });
    }
    if (showAudit) for (const a of audit) if (a.at >= sinceMs && a.module !== "Claims") out.push({ id: a.id, at: a.at, actor: a.actor, text: a.summary, to: "/audit" });
    return out.sort((a, b) => b.at - a.at).slice(0, 8);
  }, [cases, audit, sinceMs, showAudit]);
  return (
    <Card title="Recent activity" subtitle={`Timeline of what happened, ${RANGE_NOUN[range]}`} pad>
      {items.length === 0 ? (
        <EmptyState title="No activity in this range" hint="Pick a longer date range." />
      ) : (
        <ul className="space-y-0.5">
          {items.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => nav(i.to)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-xs hover:bg-slate-50">
                <ActivityIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate text-slate-700">{i.text}</span>
                <span className="shrink-0 text-slate-400">{i.actor}</span>
                <span className="w-24 shrink-0 text-right font-mono text-[10px] text-slate-400">{timeAgo(i.at, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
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
  const rows = BUCKETS.map((b) => ({ ...b, items: open.filter((c) => { const a = ageDays(c, now); return a >= b.from && a <= b.to; }) }));
  const max = Math.max(1, ...rows.map((r) => r.items.length));
  // Claims filters age as <3d, 3-7d, >7d; the closest drill-down for old buckets is the oldest-first open list.
  return (
    <Card title="Aging of open claims" subtitle="Since the clinic raised them. Tap a bucket to browse claims." className="h-full">
      <div className="space-y-1">
        {rows.map((r) => (
          <button key={r.label} onClick={() => nav(r.from === 0 ? "/claims?scope=open&sort=raised" : "/claims?scope=open&age=gt7")} className="grid w-full cursor-pointer grid-cols-[80px_1fr_auto] items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors hover:bg-slate-50">
            <span className="text-slate-500">{r.label}</span>
            <Bar pct={(r.items.length / max) * 100} tone={r.tone} />
            <span className="flex items-center gap-3">
              <span className="w-5 text-right font-mono font-semibold text-slate-900">{r.items.length}</span>
              <span className="min-w-[88px] text-right font-mono text-slate-500">{sumByCurrency(r.items, (c) => c.amount).map(([cur, v]) => fmtMoney(v, cur, true)).join(" · ") || "—"}</span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}

const BALL_ORDER: Ball[] = ["team", "clinic", "payer", "patient"];
const BALL_COLOR: Record<string, string> = { team: "#1E293B", clinic: "#d97706", payer: "#8b5cf6", patient: "#94a3b8" };

function BallInCourt({ cases }: { cases: ClaimCase[] }) {
  const nav = useNavigate();
  const [hover, setHover] = useState<Ball | null>(null);
  const open = cases.filter((c) => c.ball !== "none");
  const counts = BALL_ORDER.map((b) => ({ ball: b, n: open.filter((c) => c.ball === b).length }));
  const go = (b: Ball) => nav(`/claims?ball=${b}`);
  return (
    <Card title="Ball in whose court" subtitle={`${open.length} open claims. Tap a segment to work those cases.`} className="h-full">
      <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-slate-100">
        {counts.map(({ ball, n }) => (
          <button key={ball} aria-label={`${BALL_LABEL[ball]}: ${n}`} onClick={() => go(ball)} onMouseEnter={() => setHover(ball)} onMouseLeave={() => setHover(null)} className="h-full cursor-pointer transition-opacity" style={{ width: `${ratio(n, Math.max(1, open.length))}%`, background: BALL_COLOR[ball], opacity: hover && hover !== ball ? 0.45 : 1 }} />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {counts.map(({ ball, n }) => (
          <button key={ball} onClick={() => go(ball)} onMouseEnter={() => setHover(ball)} onMouseLeave={() => setHover(null)} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs transition-colors hover:bg-slate-50">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: BALL_COLOR[ball] }} />
            <span className="text-slate-500">{BALL_LABEL[ball]}</span>
            <span className="ml-auto font-mono font-semibold text-slate-900">{n}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 text-[11px] text-slate-500">
        <BallChip ball="clinic" /> cases are the ones the clinic is holding up.
      </div>
    </Card>
  );
}
