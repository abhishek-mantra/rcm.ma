import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Search } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { assignCases, runAction, useCases } from "../data/store";
import { useNow } from "../lib/useNow";
import { QUEUES } from "../data/queues";
import { actionBlock, seesAllQueues } from "../data/permissions";
import { ACTIONS, primaryAction, type ActionKey } from "../data/actions";
import { PAYERS, WORKERS, clinicById, payerById, staffById } from "../data/refdata";
import type { ClaimCase } from "../data/types";
import { ageDays, currencyOf, fmtMoney, slaState, sumByCurrency } from "../lib/format";
import { Avatar, Button, CountUp, EmptyState, MoneyLines, PageHeader, ReadinessBar, Reveal, SlaChip, SPRING, Tile, toast } from "../components/ui";
import ActionDialog, { actionToast } from "../components/ActionDialog";

type SortKey = "due" | "patient" | "payer" | "amount" | "ready";
type Dir = "asc" | "desc";

/** One line saying what is going on with the case, tailored to the queue it is in. */
function detailFor(c: ClaimCase): string {
  const cur = currencyOf(c);
  if (c.stage === "settlement" && c.decision) {
    return `Approved ${fmtMoney(c.decision.approved, cur)} · deductions ${fmtMoney(c.amount - c.decision.approved, cur)}`;
  }
  if (c.stage === "patient_balance" && c.decision) {
    return `Patient owes ${fmtMoney(c.decision.patientOwes ?? 0, cur)} · insurer paid ${fmtMoney(c.decision.approved, cur)}`;
  }
  if (c.stage === "waiting_clinic" && c.readiness.missing.length) return `Needs from clinic: ${c.readiness.missing.join(", ")}`;
  if (c.note) return c.note;
  if (c.readiness.missing.length) return `Missing: ${c.readiness.missing.join(", ")}`;
  return "";
}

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

export default function Queues() {
  const { clinicId, persona } = useApp();
  const all = useCases();
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const [assignee, setAssignee] = useState("all");
  const [payer, setPayer] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("due");
  const [dir, setDir] = useState<Dir>("asc");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTo, setBulkTo] = useState<string>(WORKERS[0].id);
  const [dlg, setDlg] = useState<{ id: string; key: ActionKey | null; nonce: number } | null>(null);

  const isLead = seesAllQueues(persona);
  const whoParam = params.get("who");
  useEffect(() => {
    if (isLead) setAssignee(whoParam ?? "all");
  }, [whoParam, isLead]);

  const queue = QUEUES.find((x) => x.key === params.get("q")) ?? QUEUES[0];
  const actor = staffById(persona.userId)?.name ?? persona.label;

  const scoped = useMemo(
    () => all.filter((c) => (clinicId === "all" || c.clinicId === clinicId) && (isLead || c.assignedTo === persona.userId)),
    [all, clinicId, isLead, persona.userId],
  );

  const inQueue = useMemo(() => scoped.filter((c) => queue.match(c, now)), [scoped, queue, now]);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const m = dir === "asc" ? 1 : -1;
    const cmp: Record<SortKey, (a: ClaimCase, b: ClaimCase) => number> = {
      due: (a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity),
      patient: (a, b) => a.patient.localeCompare(b.patient),
      payer: (a, b) => payerById(a.payerId).name.localeCompare(payerById(b.payerId).name),
      amount: (a, b) => a.amount - b.amount,
      ready: (a, b) => a.readiness.done / a.readiness.total - b.readiness.done / b.readiness.total,
    };
    return inQueue
      .filter((c) => (!isLead ? true : assignee === "mine" ? c.assignedTo === persona.userId : assignee === "unassigned" ? c.assignedTo === null : assignee === "all" ? true : c.assignedTo === assignee))
      .filter((c) => !payer || c.payerId === payer)
      .filter((c) => !needle || c.patient.toLowerCase().includes(needle) || c.id.toLowerCase().includes(needle) || c.service.toLowerCase().includes(needle))
      .sort((a, b) => m * cmp[sort](a, b));
  }, [inQueue, assignee, payer, q, sort, dir, persona.userId, isLead]);

  const showClinic = clinicId === "all";
  const visibleSelected = items.filter((c) => selected.has(c.id));
  const allSelected = items.length > 0 && visibleSelected.length === items.length;
  const overdue = inQueue.filter((c) => slaState(c.dueAt, now) === "breached").length;
  const filtered = (isLead && assignee !== "all") || !!payer || !!q;
  const dlgCase = dlg ? all.find((c) => c.id === dlg.id) : undefined;

  const pick = (key: string) => {
    setParams({ q: key });
    setSelected(new Set());
  };
  const onSort = (k: SortKey) => {
    if (k === sort) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(k);
      setDir(k === "amount" ? "desc" : "asc");
    }
  };
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const assign = (ids: string[], staffId: string | null) => {
    assignCases(ids, staffId);
    const who = staffById(staffId)?.name;
    toast(who ? `${ids.length === 1 ? "1 case" : `${ids.length} cases`} assigned to ${who}` : `${ids.length === 1 ? "Case" : "Cases"} unassigned`);
  };

  const confirm = (payload: Record<string, string>) => {
    if (!dlg || !dlg.key || !dlgCase) return;
    const t = actionToast(dlgCase, dlg.key, payload);
    runAction(dlg.id, dlg.key, payload, actor);
    toast(t.text, t.kind);
    setSelected((s) => {
      const n = new Set(s);
      n.delete(dlg.id);
      return n;
    });
    setDlg({ ...dlg, key: null });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Reveal>
        <PageHeader title="Work queues" subtitle={`${queue.label}: ${queue.action}. SLA ${queue.sla}.${isLead ? "" : " Showing only cases assigned to you."}`} />
      </Reveal>

      {/* Queue tabs */}
      <Reveal i={1}>
        <div role="tablist" className="flex flex-wrap gap-2">
          {QUEUES.map((x) => {
            const list = scoped.filter((c) => x.match(c, now));
            const breached = list.filter((c) => slaState(c.dueAt, now) === "breached").length;
            const on = x.key === queue.key;
            return (
              <button
                key={x.key}
                role="tab"
                aria-selected={on}
                onClick={() => pick(x.key)}
                className={"relative inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors " + (on ? "text-white" : "glass text-[var(--muted-foreground)] hover:text-[var(--foreground)]")}
              >
                {on && (
                  <motion.span layoutId="queue-pill" transition={SPRING} className="absolute inset-0 rounded-full bg-gradient-to-b from-[#2f6bff] to-[#1456f0] shadow-[0_8px_18px_-6px_rgba(20,86,240,0.6)]" />
                )}
                <span className="relative">{x.label}</span>
                <span className={"relative inline-flex min-w-[1.4rem] items-center justify-center rounded-full px-1.5 text-xs font-semibold " + (on ? "bg-white/25 text-white" : "bg-[var(--muted)]")}>{list.length}</span>
                {breached > 0 && <span className="relative h-1.5 w-1.5 rounded-full bg-red-500" title={`${breached} overdue`} />}
              </button>
            );
          })}
        </div>
      </Reveal>

      {/* Headline figures */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="In this queue" i={2} accent="#1456f0" sub={filtered ? `${items.length} match your filters` : "Open cases"}>
          <CountUp value={inQueue.length} className="text-3xl font-semibold" />
        </Tile>
        <Tile label="Past SLA" i={3} accent={overdue ? "#ef4444" : "#10b981"} sub={overdue ? "Needs attention first" : "All within SLA"}>
          <CountUp value={overdue} className={clsx("text-3xl font-semibold", overdue > 0 && "text-[var(--danger)]")} />
        </Tile>
        <Tile label="Claimed value" i={4} accent="#8b5cf6" sub="Per currency, never mixed">
          <MoneyLines totals={sumByCurrency(inQueue, (c) => c.amount)} big />
        </Tile>
      </div>

      {/* Filters */}
      <Reveal i={5}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input className="field w-64 !pl-10" placeholder="Search patient, case or service" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="field !w-auto" value={payer} onChange={(e) => setPayer(e.target.value)} aria-label="Payer">
            <option value="">All payers</option>
            {PAYERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {isLead && (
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
          )}
          {filtered && (
            <Button size="sm" onClick={() => { setQ(""); setPayer(""); setAssignee("all"); }}>
              Clear filters
            </Button>
          )}
        </div>
      </Reveal>

      {/* Bulk bar */}
      <AnimatePresence>
        {isLead && visibleSelected.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, y: -10, height: 0 }}
            transition={SPRING}
            className="overflow-hidden"
          >
            <div className="glass-strong flex flex-wrap items-center gap-3 rounded-full px-5 py-2.5 text-sm">
              <span className="font-medium">{visibleSelected.length} selected</span>
              <select value={bulkTo} onChange={(e) => setBulkTo(e.target.value)} className="field !h-8 !w-auto !py-0 text-sm" aria-label="Assign to">
                {WORKERS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  assign(visibleSelected.map((c) => c.id), bulkTo);
                  setSelected(new Set());
                }}
              >
                Assign
              </Button>
              <button onClick={() => setSelected(new Set())} className="ml-auto cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                Clear
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Work list */}
      <Reveal i={6}>
        <div className="glass overflow-hidden rounded-3xl">
          {items.length === 0 ? (
            <EmptyState
              title={inQueue.length === 0 ? (isLead ? "This queue is clear" : "Nothing assigned to you yet") : "No cases match these filters"}
              hint={inQueue.length === 0 ? (!isLead ? "Nothing assigned to you in this queue yet. The team lead assigns cases." : `Nothing waiting under "${queue.label}". New work lands here as cases move along.`) : "Try a different search or clear the filters."}
              action={filtered ? <Button onClick={() => { setQ(""); setPayer(""); setAssignee("all"); }}>Clear filters</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-[var(--border)] text-left text-xs text-[var(--muted-foreground)]">
                  <tr>
                    {isLead ? (
                    <th className="w-10 py-3 pl-5 pr-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 cursor-pointer accent-[var(--primary)]"
                        checked={allSelected}
                        onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((c) => c.id)))}
                        aria-label="Select all"
                      />
                    </th>
                    ) : <th className="w-3 py-3 pl-2" />}
                    <SortTh label="Patient" k="patient" sort={sort} dir={dir} onSort={onSort} />
                    <SortTh label="Payer / TPA" k="payer" sort={sort} dir={dir} onSort={onSort} />
                    <SortTh label="Amount" k="amount" sort={sort} dir={dir} onSort={onSort} right />
                    <SortTh label="Ready" k="ready" sort={sort} dir={dir} onSort={onSort} />
                    <th className="px-3 py-3 font-medium">Detail</th>
                    <SortTh label={queue.key === "followup" ? "Follow-up" : "SLA"} k="due" sort={sort} dir={dir} onSort={onSort} />
                    <th className="px-3 py-3 font-medium">Assigned</th>
                    <th className="py-3 pl-3 pr-5" />
                  </tr>
                </thead>
                <tbody key={queue.key}>
                  <AnimatePresence initial>
                    {items.map((c, i) => {
                      const p = payerById(c.payerId);
                      const next = primaryAction(c, now);
                      const nextDef = next ? ACTIONS.find((a) => a.key === next.key) : undefined;
                      const block = next ? actionBlock(persona, c, next.key) : null;
                      return (
                        <motion.tr
                          key={c.id}
                          layout
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 10) * 0.04, duration: 0.4 } }}
                          exit={{ opacity: 0, x: 40, transition: { duration: 0.25 } }}
                          transition={SPRING}
                          className={clsx("border-t border-[var(--border)] align-middle transition-colors hover:bg-white/70", selected.has(c.id) && "bg-[var(--primary-soft)]")}
                        >
                          {isLead ? (
                          <td className="py-3 pl-5 pr-2">
                            <input type="checkbox" className="h-4 w-4 cursor-pointer accent-[var(--primary)]" checked={selected.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.id}`} />
                          </td>
                          ) : <td className="w-3 pl-2" />}
                          <td className="min-w-[210px] px-3 py-3">
                            <div className="flex items-center gap-3">
                              <Avatar name={c.patient} size={36} />
                              <div className="min-w-0">
                                <Link to={`/claims/${c.id}`} className="font-semibold hover:text-[var(--primary)]">
                                  {c.patient}
                                </Link>
                                <div className="text-xs text-[var(--muted-foreground)]">
                                  <span className="font-[var(--font-mono)]">{c.id}</span> · {ageDays(c, now)}d old{showClinic ? ` · ${clinicById(c.clinicId).name}` : ""}
                                </div>
                                <div className="truncate text-xs text-[var(--muted-foreground)]">{c.service}</div>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div>{p.name}</div>
                            <div className="text-xs text-[var(--muted-foreground)]">{p.kind}</div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-medium">{fmtMoney(c.amount, currencyOf(c))}</td>
                          <td className="px-3 py-3">
                            <ReadinessBar c={c} />
                          </td>
                          <td className="min-w-[150px] max-w-[230px] px-3 py-3 text-xs text-[var(--muted-foreground)]">{detailFor(c)}</td>
                          <td className="px-3 py-3">
                            <SlaChip dueAt={c.dueAt} now={now} followUp={c.stage === "with_payer"} />
                          </td>
                          <td className="px-3 py-3">
                            {isLead ? (
                            <select
                              value={c.assignedTo ?? ""}
                              onChange={(e) => assign([c.id], e.target.value || null)}
                              aria-label={`Assign ${c.id}`}
                              className={clsx("field !h-8 !w-[130px] !py-0 text-xs", c.assignedTo === null && "!text-[var(--warning)]")}
                            >
                              <option value="">Unassigned</option>
                              {WORKERS.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.name}
                                </option>
                              ))}
                            </select>
                            ) : (
                              <span className="text-xs">{staffById(c.assignedTo)?.name ?? "Unassigned"}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-3 pl-3 pr-5 text-right">
                            {next && nextDef && block ? (
                              <span className="inline-flex items-center gap-2">
                                <span className="max-w-[170px] whitespace-normal text-left text-xs text-[var(--muted-foreground)]" title={block}>{block}</span>
                                <Link to={`/claims/${c.id}`} className="inline-flex items-center text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                                  Open <ChevronRight className="h-3.5 w-3.5" />
                                </Link>
                              </span>
                            ) : next && nextDef ? (
                              <Button size="sm" variant="primary" title={next.why} onClick={() => setDlg({ id: c.id, key: next.key, nonce: Date.now() })}>
                                {nextDef.label}
                              </Button>
                            ) : (
                              <Link to={`/claims/${c.id}`} className="inline-flex items-center text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                                Open <ChevronRight className="h-3.5 w-3.5" />
                              </Link>
                            )}
                          </td>
                        </motion.tr>
                      );
                    })}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Reveal>
      <p className="text-xs text-[var(--muted-foreground)]">Click a column heading to sort; the default is what is due first. Run the next step from the row, or open a patient for the full workbench.</p>

      {dlg && dlgCase && <ActionDialog key={dlg.nonce} c={dlgCase} action={dlg.key} onClose={() => setDlg({ ...dlg, key: null })} onConfirm={confirm} />}
    </div>
  );
}
