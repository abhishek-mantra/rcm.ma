import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import clsx from "clsx";
import { ArrowRight, Play, UserPlus } from "lucide-react";
import { canSee, seesAllQueues } from "../data/permissions";
import { useApp } from "../context";
import { useCases } from "../data/store";
import { useNow } from "../lib/useNow";
import { QUEUES, queueOf, BALL_LABEL } from "../data/queues";
import { CLINICS, WORKERS, clinicById, payerById, staffById } from "../data/refdata";
import type { Ball, ClaimCase } from "../data/types";
import { ageDays, slaState, sumByCurrency, fmtMoney, currencyOf } from "../lib/format";
import { Bar, BallChip, Button, Card, Chip, CountUp, EmptyState, MoneyLines, PageHeader, Reveal, Segmented, SlaChip, Tile, toast } from "../components/ui";

const DAY = 86_400_000;
const IN_PROGRESS = new Set(["new", "to_verify", "preauth", "waiting_clinic", "ready_to_submit", "with_payer", "payer_query"]);

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);
const ratio = (n: number, d: number) => (d === 0 ? 0 : (n / d) * 100);

type Period = "7" | "30" | "90";

/** Makes any block a keyboard-friendly click target. */
function Hit({ onClick, children, className, label }: { onClick: () => void; children: React.ReactNode; className?: string; label: string }) {
  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={label}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
      className={clsx("cursor-pointer rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]", className)}
    >
      {children}
    </div>
  );
}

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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Reveal>
        <PageHeader
          title={`${greeting}, ${me.name.split(" ")[0]}`}
          subtitle={
            isWorker
              ? `${persona.label} · showing only cases assigned to you · ${mine.length} on your list, ${overdue} overdue`
              : isLead
                ? `${persona.label} · ${clinicId === "all" ? "all clinics" : clinicById(clinicId).name} · whole team · ${unassigned.length} unassigned, ${overdue} overdue`
                : `${persona.label} · ${clinicId === "all" ? "all clinics" : clinicById(clinicId).name} · all cases`
          }
          actions={
            isLead ? (
              <Button variant="primary" onClick={() => nav("/queues")}>
                <UserPlus className="h-4 w-4" /> Assign work{unassigned.length > 0 ? ` (${unassigned.length} unassigned)` : ""}
              </Button>
            ) : isWorker ? (
              <div className="flex items-center gap-3">
                {mine.length === 0 && <span className="text-xs text-[var(--muted-foreground)]">Nothing assigned to you yet. The team lead assigns cases</span>}
                <Button variant="primary" onClick={startNext} disabled={mine.length === 0} title={mine.length === 0 ? "Nothing assigned to you yet. The team lead assigns cases" : undefined}>
                  <Play className="h-4 w-4" /> Start next case
                </Button>
              </div>
            ) : undefined
          }
        />
      </Reveal>

      {/* Money and health */}
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-[var(--muted-foreground)]">Settled window</span>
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
          <Tile i={0} accent="var(--primary)" label="In progress with insurers" sub={`${inProgress.length} claims`}>
            <MoneyLines big totals={sumByCurrency(inProgress, (c) => c.amount)} />
          </Tile>
        </Hit>
        <Hit label="Settled claims" className="h-full" onClick={() => nav("/claims")}>
          <Tile i={1} accent="var(--success)" label={`Settled, last ${period} days`} sub={`${settledRecently.length} claims`}>
            <MoneyLines big totals={sumByCurrency(settledRecently, (c) => c.decision!.approved)} />
          </Tile>
        </Hit>
        <Hit label="Rejected claims queue" className="h-full" onClick={() => nav(isAm ? "/claims?stage=rejected" : "/queues?q=rejected")}>
          <Tile i={2} accent="var(--danger)" label="Rejected, to work" sub={`${rejected.length} claims`}>
            <MoneyLines big totals={sumByCurrency(rejected, (c) => c.amount)} />
          </Tile>
        </Hit>
        <Hit label="Payer performance report" className="h-full" onClick={() => nav(reportsPath)}>
          <Tile i={3} accent="var(--warning)" label="Avg days to settle" sub={`${paid.length} paid claims`}>
            <div className="text-3xl font-semibold">
              {avgDays === null ? "—" : <CountUp value={avgDays} format={(n) => n.toFixed(1)} />}
            </div>
          </Tile>
        </Hit>
        <Hit label="Rejection and first-pass report" className="h-full col-span-2 lg:col-span-1" onClick={() => nav(reportsPath)}>
          <Tile i={4} accent="var(--primary)" label="First-pass acceptance" sub={`Rejection rate ${pct(decided.filter((c) => c.stage === "rejected").length, decided.length)}`}>
            <div className="text-3xl font-semibold">
              {decided.length === 0 ? "—" : <CountUp value={ratio(firstPass, decided.length)} format={(n) => `${Math.round(n)}%`} />}
            </div>
          </Tile>
        </Hit>
      </div>

      {/* Persona-specific panel */}
      <Reveal i={5}>
        {persona.id === "lead" ? (
          <TeamWorkload cases={cases} now={now} />
        ) : persona.id === "am" ? (
          <ClinicHealth now={now} />
        ) : (
          <MyDay cases={cases} now={now} />
        )}
      </Reveal>

      {/* Queues */}
      {!isAm && (
      <Reveal i={6}>
        <Card
          title="Queues"
          subtitle="Tap a queue to start working it"
          action={
            <Button size="sm" variant="ghost" onClick={() => nav("/queues")}>
              Open queues <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          }
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {QUEUES.map((q) => {
              const items = cases.filter((c) => q.match(c, now));
              const breached = items.filter((c) => slaState(c.dueAt, now) === "breached").length;
              return (
                <button
                  key={q.key}
                  onClick={() => nav(`/queues?q=${q.key}`)}
                  className="lift cursor-pointer rounded-2xl bg-[var(--muted)] p-3.5 text-left transition-colors hover:bg-[var(--primary-soft)]"
                >
                  <div className="text-xs text-[var(--muted-foreground)]">{q.label}</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-[var(--font-display)] text-2xl font-semibold">
                      <CountUp value={items.length} />
                    </span>
                    {breached > 0 && <Chip tone="red">{breached} overdue</Chip>}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      </Reveal>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Reveal i={7}>
          <Aging cases={cases} now={now} />
        </Reveal>
        <Reveal i={8}>
          <BallInCourt cases={cases} toClaims={isAm} />
        </Reveal>
      </div>
    </div>
  );
}

/* ---------- Persona panels ---------- */

function MyDay({ cases, now }: { cases: ClaimCase[]; now: number }) {
  const nav = useNavigate();
  const shown = cases.filter((c) => queueOf(c, now)).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));

  return (
    <Card
      title="My day"
      subtitle={`${shown.length} assigned to you and waiting on a step`}
    >
      {shown.length === 0 ? (
        <EmptyState title="Nothing assigned to you yet" hint="The team lead assigns cases. They will show up here." />
      ) : (
        <div className="-mx-2">
          <div className="hidden grid-cols-[1.6fr_1.2fr_1fr_auto_auto] gap-3 px-3 pb-2 text-xs text-[var(--muted-foreground)] md:grid">
            <span>Case</span>
            <span>Queue</span>
            <span>Payer</span>
            <span className="w-24 text-right">Amount</span>
            <span className="w-28 text-right">Due</span>
          </div>
          {shown.slice(0, 7).map((c) => (
            <button
              key={c.id}
              onClick={() => nav(`/claims/${c.id}`)}
              className="grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--primary-soft)] md:grid-cols-[1.6fr_1.2fr_1fr_auto_auto]"
            >
              <span>
                <span className="font-[var(--font-mono)] text-xs text-[var(--muted-foreground)]">{c.id}</span>{" "}
                <span className="font-medium">{c.patient}</span>
              </span>
              <span className="hidden md:block">{queueOf(c, now)!.label}</span>
              <span className="hidden md:block">{payerById(c.payerId).name}</span>
              <span className="hidden w-24 text-right md:block">{fmtMoney(c.amount, currencyOf(c))}</span>
              <span className="flex w-28 justify-end">
                <SlaChip dueAt={c.dueAt} now={now} followUp={c.stage === "with_payer"} />
              </span>
            </button>
          ))}
        </div>
      )}
    </Card>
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
    nav(`/queues?q=${q.key}&who=${r.id === "none" ? "unassigned" : r.id}`);
  };

  return (
    <Card title="Team workload" subtitle="Cases currently in a queue. Tap a person to open their most urgent queue, filtered to them.">
      <div className="space-y-1">
        {rows.map((r, i) => {
          const breached = r.items.filter((c) => slaState(c.dueAt, now) === "breached").length;
          return (
            <button
              key={r.id}
              onClick={() => open(r)}
              className="grid w-full cursor-pointer grid-cols-[150px_1fr_auto] items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--primary-soft)]"
            >
              <div>
                <div className={clsx("font-medium", r.id === "none" && "text-[var(--warning)]")}>{r.name}</div>
                {r.role && <div className="text-xs text-[var(--muted-foreground)]">{r.role}</div>}
              </div>
              <Bar pct={(r.items.length / max) * 100} tone={r.id === "none" ? "var(--warning)" : "var(--primary)"} delay={i * 0.06} />
              <div className="flex items-center gap-2">
                <span className="w-6 text-right font-semibold">{r.items.length}</span>
                {breached > 0 ? <Chip tone="red">{breached} overdue</Chip> : <span className="w-[72px]" />}
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function ClinicHealth({ now }: { now: number }) {
  const all = useCases();
  const nav = useNavigate();
  return (
    <Card title="Clinic health" subtitle="Tap a clinic to see its profile">
      <div className="-mx-2">
        <div className="hidden grid-cols-[1.4fr_repeat(5,1fr)] gap-3 px-3 pb-2 text-xs text-[var(--muted-foreground)] md:grid">
          <span>Clinic</span>
          <span className="text-right">Open cases</span>
          <span className="text-right">Waiting on clinic</span>
          <span className="text-right">Longest wait</span>
          <span className="text-right">First-pass</span>
          <span className="text-right">Avg days</span>
        </div>
        {CLINICS.map((cl) => {
          const mine = all.filter((c) => c.clinicId === cl.id);
          const waiting = mine.filter((c) => c.stage === "waiting_clinic");
          const longest = waiting.length ? Math.max(...waiting.map((c) => ageDays(c, now))) : 0;
          const decided = mine.filter((c) => c.decision);
          const paid = decided.filter((c) => c.decision!.approved > 0);
          const avg = paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null;
          return (
            <button
              key={cl.id}
              onClick={() => nav("/clinics")}
              className="grid w-full cursor-pointer grid-cols-2 items-center gap-3 rounded-2xl px-3 py-3 text-left text-sm transition-colors hover:bg-[var(--primary-soft)] md:grid-cols-[1.4fr_repeat(5,1fr)]"
            >
              <div>
                <div className="font-medium">{cl.name}</div>
                <div className="text-xs text-[var(--muted-foreground)]">{cl.country}</div>
              </div>
              <span className="text-right">{mine.filter((c) => c.stage !== "closed").length}</span>
              <span className="text-right">{waiting.length}</span>
              <span className="text-right">{waiting.length ? `${longest}d` : "—"}</span>
              <span className="text-right">{pct(decided.filter((c) => c.decision!.firstPass).length, decided.length)}</span>
              <span className="text-right">{avg === null ? "—" : avg.toFixed(1)}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/* ---------- Shared panels ---------- */

const BUCKETS: { label: string; from: number; to: number; tone: string }[] = [
  { label: "0–30 days", from: 0, to: 30, tone: "var(--primary)" },
  { label: "31–60 days", from: 31, to: 60, tone: "var(--primary)" },
  { label: "61–90 days", from: 61, to: 90, tone: "var(--warning)" },
  { label: "90+ days", from: 91, to: Infinity, tone: "var(--danger)" },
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
        {rows.map((r, i) => (
          <button
            key={r.label}
            onClick={() => {
              toast(`${r.items.length} claims aged ${r.label}`, "info");
              nav("/claims");
            }}
            className="grid w-full cursor-pointer grid-cols-[80px_1fr_auto] items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--primary-soft)]"
          >
            <span className="text-[var(--muted-foreground)]">{r.label}</span>
            <Bar pct={(r.items.length / max) * 100} tone={r.tone} delay={i * 0.07} />
            <span className="flex items-center gap-3">
              <span className="w-5 text-right font-semibold">{r.items.length}</span>
              <span className="min-w-[88px] text-right text-xs text-[var(--muted-foreground)]">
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
const BALL_COLOR: Record<string, string> = {
  team: "var(--primary)",
  clinic: "var(--warning)",
  payer: "#8b5cf6",
  patient: "#94a3b8",
};
const BALL_QUEUE: Record<string, string> = { team: "/queues", clinic: "/queues?q=clinic", payer: "/queues?q=followup", patient: "/queues?q=balance" };

function BallInCourt({ cases, toClaims }: { cases: ClaimCase[]; toClaims?: boolean }) {
  const nav = useNavigate();
  const [hover, setHover] = useState<Ball | null>(null);
  const open = cases.filter((c) => c.ball !== "none");
  const counts = BALL_ORDER.map((b) => ({ ball: b, n: open.filter((c) => c.ball === b).length }));
  const go = (b: Ball) => {
    toast(`Opening ${BALL_LABEL[b]} cases`, "info");
    nav(toClaims ? `/claims?ball=${b}` : BALL_QUEUE[b]);
  };

  return (
    <Card title="Ball in whose court" subtitle={`${open.length} open claims. Tap a segment to work those cases.`} className="h-full">
      <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-[var(--muted)]">
        {counts.map(({ ball, n }) => (
          <button
            key={ball}
            aria-label={`${BALL_LABEL[ball]}: ${n}`}
            onClick={() => go(ball)}
            onMouseEnter={() => setHover(ball)}
            onMouseLeave={() => setHover(null)}
            className="h-full cursor-pointer transition-all"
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
            className="flex cursor-pointer items-center gap-2 rounded-2xl px-3 py-2 text-sm transition-colors hover:bg-[var(--primary-soft)]"
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: BALL_COLOR[ball] }} />
            <span className="text-[var(--muted-foreground)]">{BALL_LABEL[ball]}</span>
            <span className="ml-auto font-semibold">
              <CountUp value={n} />
            </span>
          </button>
        ))}
      </div>
      <div className="mt-4 text-xs text-[var(--muted-foreground)]">
        <BallChip ball="clinic" /> cases are the ones the clinic is holding up. Chase them from the Waiting on clinic queue.
      </div>
    </Card>
  );
}
