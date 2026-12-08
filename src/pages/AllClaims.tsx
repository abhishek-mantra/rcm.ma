import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { canAssign } from "../data/permissions";
import { assignCases, useCases } from "../data/store";
import { useNow } from "../lib/useNow";
import { BALL_LABEL, STAGE_LABEL } from "../data/queues";
import { CLINICS, PAYERS, WORKERS, clinicById, payerById, staffById } from "../data/refdata";
import type { Ball, ClaimCase, StageKey } from "../data/types";
import { ageDays, currencyOf, fmtMoney } from "../lib/format";
import { Avatar, BallChip, Button, Chip, CountUp, EmptyState, PageHeader, ReadinessBar, Reveal, Segmented, SPRING, Tile, toast } from "../components/ui";

type SortKey = "raised" | "patient" | "payer" | "amount" | "stage" | "ready";
type Dir = "asc" | "desc";
type Scope = "all" | "open" | "closed";

const STAGE_ORDER = Object.keys(STAGE_LABEL) as StageKey[];

function SortTh({ label, k, sort, dir, onSort, right }: { label: string; k: SortKey; sort: SortKey; dir: Dir; onSort: (k: SortKey) => void; right?: boolean }) {
  const on = sort === k;
  const Icon = !on ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={clsx("px-3 py-3 font-medium", right && "text-right")}>
      <button onClick={() => onSort(k)} className={clsx("inline-flex cursor-pointer items-center gap-1 hover:text-[var(--foreground)]", on && "text-[var(--foreground)]")}>
        {label}
        <Icon className={clsx("h-3 w-3", !on && "opacity-40")} />
      </button>
    </th>
  );
}

export default function AllClaims() {
  const { clinicId, persona } = useApp();
  const all = useCases();
  const now = useNow();
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [params] = useSearchParams();
  const [clinic, setClinic] = useState(params.get("clinic") ?? "");
  const [stage, setStage] = useState<StageKey | "">((params.get("stage") as StageKey | null) ?? "");
  const [ball, setBall] = useState<Ball | "">((params.get("ball") as Ball | null) ?? "");
  const [payer, setPayer] = useState(params.get("payer") ?? "");
  // Keep the filters in step when a link changes the URL (e.g. from Clinics or Home).
  useEffect(() => {
    setClinic(params.get("clinic") ?? "");
    setStage((params.get("stage") as StageKey | null) ?? "");
    setBall((params.get("ball") as Ball | null) ?? "");
    setPayer(params.get("payer") ?? "");
  }, [params]);
  const lead = canAssign(persona);
  const [assignee, setAssignee] = useState("all");
  const [sort, setSort] = useState<SortKey>("raised");
  const [dir, setDir] = useState<Dir>("desc");

  const scoped = useMemo(() => all.filter((c) => clinicId === "all" || c.clinicId === clinicId), [all, clinicId]);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const m = dir === "asc" ? 1 : -1;
    const cmp: Record<SortKey, (a: ClaimCase, b: ClaimCase) => number> = {
      raised: (a, b) => a.raisedAt - b.raisedAt,
      patient: (a, b) => a.patient.localeCompare(b.patient),
      payer: (a, b) => payerById(a.payerId).name.localeCompare(payerById(b.payerId).name),
      amount: (a, b) => a.amount - b.amount,
      stage: (a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage),
      ready: (a, b) => a.readiness.done / a.readiness.total - b.readiness.done / b.readiness.total,
    };
    return scoped
      .filter((c) => (scope === "open" ? c.stage !== "closed" : scope === "closed" ? c.stage === "closed" : true))
      .filter((c) => !clinic || c.clinicId === clinic)
      .filter((c) => !stage || c.stage === stage)
      .filter((c) => !ball || c.ball === ball)
      .filter((c) => !payer || c.payerId === payer)
      .filter((c) => (assignee === "mine" ? c.assignedTo === persona.userId : assignee === "unassigned" ? c.assignedTo === null : assignee === "all" ? true : c.assignedTo === assignee))
      .filter((c) => !needle || c.patient.toLowerCase().includes(needle) || c.id.toLowerCase().includes(needle) || c.policyNo.toLowerCase().includes(needle) || c.service.toLowerCase().includes(needle))
      .sort((a, b) => m * cmp[sort](a, b));
  }, [scoped, scope, clinic, q, stage, ball, payer, assignee, sort, dir, persona.userId]);

  const filtered = !!(q || clinic || stage || ball || payer || assignee !== "all");
  const clear = () => {
    setQ("");
    setClinic("");
    setStage("");
    setBall("");
    setPayer("");
    setAssignee("all");
  };
  const onSort = (k: SortKey) => {
    if (k === sort) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(k);
      setDir(k === "patient" || k === "payer" || k === "stage" ? "asc" : "desc");
    }
  };

  const openCount = scoped.filter((c) => c.stage !== "closed").length;
  const closedCount = scoped.length - openCount;
  const unassigned = scoped.filter((c) => c.stage !== "closed" && c.assignedTo === null).length;
  const withClinic = scoped.filter((c) => c.ball === "clinic").length;

  const assign = (c: ClaimCase, staffId: string | null) => {
    assignCases([c.id], staffId);
    const who = staffById(staffId)?.name;
    toast(who ? `${c.patient} assigned to ${who}` : `${c.patient} unassigned`);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Reveal>
        <PageHeader title="All claims" subtitle="Every case across the clinics you are viewing. Search, filter and sort to find anything." />
      </Reveal>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Open claims" i={1} accent="#1456f0">
          <CountUp value={openCount} className="text-3xl font-semibold" />
        </Tile>
        <Tile label="Closed" i={2} accent="#10b981">
          <CountUp value={closedCount} className="text-3xl font-semibold" />
        </Tile>
        <Tile label="Unassigned" i={3} accent="#f59e0b" sub="Open cases with no owner">
          <CountUp value={unassigned} className="text-3xl font-semibold" />
        </Tile>
        <Tile label="With the clinic" i={4} accent="#8b5cf6" sub="Waiting on their reply">
          <CountUp value={withClinic} className="text-3xl font-semibold" />
        </Tile>
      </div>

      <Reveal i={5}>
        <div className="space-y-3">
          <Segmented
            id="claims-scope"
            value={scope}
            onChange={setScope}
            options={[
              { value: "all", label: "All", count: scoped.length },
              { value: "open", label: "Open", count: openCount },
              { value: "closed", label: "Closed", count: closedCount },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input className="field w-72 !pl-10" placeholder="Search patient, case, policy or service" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {clinicId === "all" && (
              <select className="field !w-auto" value={clinic} onChange={(e) => setClinic(e.target.value)} aria-label="Clinic">
                <option value="">All clinics</option>
                {CLINICS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <select className="field !w-auto" value={stage} onChange={(e) => setStage(e.target.value as StageKey | "")} aria-label="Stage">
              <option value="">All stages</option>
              {STAGE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABEL[s]}
                </option>
              ))}
            </select>
            <select className="field !w-auto" value={ball} onChange={(e) => setBall(e.target.value as Ball | "")} aria-label="Who has it">
              <option value="">Anyone's court</option>
              {(Object.keys(BALL_LABEL) as Ball[]).map((b) => (
                <option key={b} value={b}>
                  {BALL_LABEL[b]}
                </option>
              ))}
            </select>
            <select className="field !w-auto" value={payer} onChange={(e) => setPayer(e.target.value)} aria-label="Payer">
              <option value="">All payers</option>
              {PAYERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select className="field !w-auto" value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Assignee">
              <option value="all">Anyone</option>
              <option value="mine">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
              {WORKERS.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            {filtered && (
              <Button size="sm" onClick={clear}>
                Clear filters
              </Button>
            )}
            <span className="ml-auto text-sm text-[var(--muted-foreground)]">
              <b className="text-[var(--foreground)]">{items.length}</b> {items.length === 1 ? "claim" : "claims"}
            </span>
          </div>
        </div>
      </Reveal>

      <Reveal i={6}>
        <div className="glass overflow-hidden rounded-3xl">
          {items.length === 0 ? (
            <EmptyState title="No claims match" hint="Nothing fits this combination of search and filters." action={<Button onClick={() => { clear(); setScope("all"); }}>Reset everything</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-[var(--border)] text-left text-xs text-[var(--muted-foreground)]">
                  <tr>
                    <SortTh label="Patient" k="patient" sort={sort} dir={dir} onSort={onSort} />
                    <SortTh label="Payer / TPA" k="payer" sort={sort} dir={dir} onSort={onSort} />
                    <SortTh label="Amount" k="amount" sort={sort} dir={dir} onSort={onSort} right />
                    <SortTh label="Stage" k="stage" sort={sort} dir={dir} onSort={onSort} />
                    <th className="px-3 py-3 font-medium">With</th>
                    <SortTh label="Ready" k="ready" sort={sort} dir={dir} onSort={onSort} />
                    <SortTh label="Raised" k="raised" sort={sort} dir={dir} onSort={onSort} />
                    <th className="px-3 py-3 pr-5 font-medium">Assigned</th>
                  </tr>
                </thead>
                <tbody>
                  <AnimatePresence initial={false}>
                    {items.map((c) => (
                      <motion.tr
                        key={c.id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={SPRING}
                        className="border-t border-[var(--border)] align-middle transition-colors hover:bg-white/70"
                      >
                        <td className="min-w-[210px] py-3 pl-5 pr-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={c.patient} size={36} />
                            <div className="min-w-0">
                              <Link to={`/claims/${c.id}`} className="font-semibold hover:text-[var(--primary)]">
                                {c.patient}
                              </Link>
                              <div className="text-xs text-[var(--muted-foreground)]">
                                <span className="font-[var(--font-mono)]">{c.id}</span> · {clinicById(c.clinicId).name}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {payerById(c.payerId).name}
                          <div className="text-xs text-[var(--muted-foreground)]">{payerById(c.payerId).kind}</div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-medium">{fmtMoney(c.amount, currencyOf(c))}</td>
                        <td className="px-3 py-3">
                          <Chip tone={c.stage === "closed" ? "green" : c.stage === "rejected" ? "red" : "gray"}>{STAGE_LABEL[c.stage]}</Chip>
                        </td>
                        <td className="px-3 py-3">
                          <BallChip ball={c.ball} />
                        </td>
                        <td className="px-3 py-3">
                          <ReadinessBar c={c} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-[var(--muted-foreground)]">{ageDays(c, now)}d ago</td>
                        <td className="py-3 pl-3 pr-5">
                          {lead ? (
                          <select
                            value={c.assignedTo ?? ""}
                            onChange={(e) => assign(c, e.target.value || null)}
                            aria-label={`Assign ${c.id}`}
                            className={clsx("field !h-8 !w-[130px] !py-0 text-xs", c.assignedTo === null && c.stage !== "closed" && "!text-[var(--warning)]")}
                          >
                            <option value="">Unassigned</option>
                            {WORKERS.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                          ) : c.assignedTo ? (
                            <span className="text-xs">{staffById(c.assignedTo)?.name}</span>
                          ) : (
                            <Chip tone="gray">Unassigned</Chip>
                          )}
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Reveal>
    </div>
  );
}
