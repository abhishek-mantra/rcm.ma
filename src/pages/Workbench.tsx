import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, Circle, Eye, FileText, FolderSearch, Send, Zap } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { useNow } from "../lib/useNow";
import { assignCases, receiveDocument, removeDocument, runAction, useCase } from "../data/store";
import { ACTIONS, blockedReason, primaryAction, type ActionKey } from "../data/actions";
import { actionBlock, canAssign, ownsCase } from "../data/permissions";
import { STAGE_LABEL } from "../data/queues";
import { clinicById, payerById, staffById, WORKERS } from "../data/refdata";
import type { BridgeDoc, ChecklistItem, ClaimCase, StageKey } from "../data/types";
import { docKindOf, keyOf, missingDocItems } from "../data/checklist";
import type { DocKind } from "../data/types";
import { docFor, sampleDoc } from "../data/documents";
import { ageDays, currencyOf, fmtMoney } from "../lib/format";
import { Avatar, BallChip, Button, Card, Chip, CountUp, EASE, EmptyState, Reveal, Segmented, SlaChip, SPRING, toast } from "../components/ui";
import ActionDialog, { actionToast } from "../components/ActionDialog";
import DocumentsPanel, { DocViewer } from "../components/Documents";

const TABS = ["Overview", "Documents", "Codes & bill", "Payer comms", "Timeline"] as const;
type Tab = (typeof TABS)[number];

const KIND_DOT: Record<string, string> = {
  clinic: "bg-amber-500",
  team: "bg-[var(--primary)]",
  payer: "bg-violet-500",
  system: "bg-slate-300",
};

const PRE_SUBMIT: StageKey[] = ["new", "to_verify", "preauth", "waiting_clinic", "ready_to_submit"];
const STEPS = ["Intake", "Verify", "Pre-auth", "Ready", "With payer", "Settlement", "Closed"];

/** Which step of the pipeline a case is on. */
function stepOf(c: ClaimCase): number {
  switch (c.stage) {
    case "new": return 0;
    case "to_verify": return 1;
    case "preauth": return 2;
    case "waiting_clinic": return c.resumeStage === "payer_query" ? 4 : 3;
    case "ready_to_submit": return 3;
    case "with_payer":
    case "payer_query":
    case "rejected": return 4;
    case "settlement":
    case "patient_balance": return 5;
    case "closed": return 6;
  }
}

/** Checklist items that unlock a specific action instead of a simple "received". */
const CHECK_ACTION: Record<string, ActionKey> = { elig: "verify", preauth: "preauth" };

const fmtWhen = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-2 text-sm">
      <dt className="text-[var(--muted-foreground)]">{k}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

function Stepper({ c }: { c: ClaimCase }) {
  const at = stepOf(c);
  const rejected = c.stage === "rejected";
  const pct = (at / (STEPS.length - 1)) * 100;
  return (
    <div className="glass rounded-3xl px-6 py-5">
      <div className="relative">
        <div className="absolute left-[calc(100%/14)] right-[calc(100%/14)] top-[15px] h-1 rounded-full bg-[var(--muted)]">
          <motion.div
            className={clsx("h-full rounded-full", rejected ? "bg-red-500" : "bg-[var(--primary)]")}
            initial={{ width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 1, ease: EASE }}
          />
        </div>
        <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${STEPS.length}, minmax(0, 1fr))` }}>
          {STEPS.map((s, i) => {
            const done = i < at || c.stage === "closed";
            const here = i === at && c.stage !== "closed";
            return (
              <li key={s} className="flex flex-col items-center gap-2 text-center">
                <motion.span
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ ...SPRING, delay: 0.1 + i * 0.06 }}
                  className={clsx(
                    "relative flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold",
                    done ? "bg-[var(--primary)] text-white" : here ? (rejected ? "bg-red-500 text-white" : "bg-white text-[var(--primary)] ring-2 ring-[var(--primary)]") : "bg-white text-[var(--muted-foreground)] ring-1 ring-[var(--border)]",
                  )}
                >
                  {here && !rejected && <span className="absolute inset-0 animate-ping rounded-full bg-[var(--primary)] opacity-20" />}
                  {done ? <Check className="h-4 w-4" /> : i + 1}
                </motion.span>
                <span className={clsx("text-xs", here ? "font-semibold text-[var(--foreground)]" : "text-[var(--muted-foreground)]")}>{s}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="mt-3 text-center text-xs text-[var(--muted-foreground)]">
        Now: <b className="text-[var(--foreground)]">{STAGE_LABEL[c.stage]}</b>
      </p>
    </div>
  );
}

export default function Workbench() {
  const { id } = useParams();
  const c = useCase(id);
  const now = useNow();
  const { persona } = useApp();
  const actor = staffById(persona.userId)?.name ?? persona.label;
  const [tab, setTab] = useState<Tab>("Overview");
  const [dlg, setDlg] = useState<{ key: ActionKey | null; nonce: number; preset?: Record<string, string> } | null>(null);
  const [preview, setPreview] = useState<BridgeDoc | null>(null);

  if (!c) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Link to="/claims" className="inline-flex items-center gap-1 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
          <ArrowLeft className="h-3.5 w-3.5" /> All claims
        </Link>
        <Reveal>
          <div className="glass rounded-3xl">
            <EmptyState
              title="We couldn't find that claim"
              hint={id ? `There is no case with the id ${id}. It may have been removed or the link is out of date.` : "No claim was selected."}
              action={
                <Link to="/claims">
                  <Button variant="primary">
                    <FolderSearch className="h-4 w-4" /> Browse all claims
                  </Button>
                </Link>
              }
            />
          </div>
        </Reveal>
      </div>
    );
  }

  const cur = currencyOf(c);
  const payer = payerById(c.payerId);
  const clinic = clinicById(c.clinicId);
  const next = primaryAction(c, now);
  const nextDef = next ? ACTIONS.find((a) => a.key === next.key) : undefined;
  const comms = c.events.filter((e) => e.payerComm);
  const timeline = [...c.events].sort((a, b) => b.at - a.at);
  const closed = c.stage === "closed";
  const pct = c.readiness.total ? Math.round((c.readiness.done / c.readiness.total) * 100) : 100;
  const billTotal = c.billLines.reduce((s, b) => s + b.amount, 0);

  const openAction = (key: ActionKey, preset?: Record<string, string>) => setDlg({ key, nonce: Date.now(), preset });

  const confirm = (payload: Record<string, string>) => {
    if (!dlg?.key) return;
    const t = actionToast(c, dlg.key, payload);
    runAction(c.id, dlg.key, payload, actor);
    toast(t.text, t.kind);
    setDlg({ ...dlg, key: null });
  };

  /** Demo stand-in for the clinic uploading in MA: one sample document for the next thing missing. */
  const pendingUpload = (): { label: string; kind: DocKind } | null => {
    if (!PRE_SUBMIT.includes(c.stage)) return null;
    const missing = missingDocItems(c.checklist);
    const asked = (c.asks ?? []).find((a) => !a.resolved && a.docKind && missing.some((i) => docKindOf(i) === a.docKind));
    const item = (asked && missing.find((i) => docKindOf(i) === asked.docKind)) || missing[0];
    return item ? { label: item.label, kind: docKindOf(item) ?? "other" } : null;
  };
  const simulateUpload = () => {
    const p = pendingUpload();
    if (p) {
      const at = Date.now();
      const doc = sampleDoc(c, p.kind, at, `${c.id}-sim-${p.kind}-${at}`);
      const ask = (c.asks ?? []).find((a) => !a.resolved && a.docKind === p.kind);
      receiveDocument(c.id, doc, ask?.id);
      toast(`Clinic uploaded ${doc.name}`);
    } else {
      runAction(c.id, "simulate_clinic", {}, "Clinic");
      toast("Clinic responded in MA. Documents received");
    }
  };
  const canSimulate = PRE_SUBMIT.includes(c.stage) && (!!pendingUpload() || c.ball === "clinic");

  const assign = (staffId: string | null) => {
    assignCases([c.id], staffId);
    const who = staffById(staffId)?.name;
    toast(who ? `Assigned to ${who}` : "Case unassigned");
  };

  const itemAction = (i: ChecklistItem) => {
    const a = CHECK_ACTION[keyOf(i)];
    return a && !blockedReason(c, ACTIONS.find((x) => x.key === a)!) ? a : null;
  };

  const ownerName = c.assignedTo ? staffById(c.assignedTo)?.name ?? "someone else" : null;
  const lead = canAssign(persona);
  /** Why the current viewer cannot do this, with a clear sentence for the sticky bar. */
  const roleWhy = (key: ActionKey) => actionBlock(persona, c, key);
  const stickyWhy = (key: ActionKey): string | null => {
    if (!roleWhy(key)) return null;
    if (!c.assignedTo && (persona.id === "exec" || persona.id === "tpa")) return "Not assigned yet. The team lead needs to assign this case.";
    if (c.assignedTo && !ownsCase(persona, c) && persona.id !== "am") return `Assigned to ${ownerName}. Only the team lead can reassign.`;
    return roleWhy(key);
  };
  const cantAct = ACTIONS.every((a) => a.key === "simulate_clinic" || roleWhy(a.key));
  const askAction = ACTIONS.find((a) => a.key === "ask_clinic")!;
  /** Why the viewer cannot ask the clinic (role, ownership or stage), or null. */
  const askWhy: string | null = roleWhy("ask_clinic") ?? blockedReason(c, askAction);
  const askable = (i: ChecklistItem) => i.kind === "doc" && !i.done && !askWhy;
  /** The demo upload follows case ownership for exec/tpa. */
  const receiveWhy: string | null =
    lead || persona.id === "am" ? null : !c.assignedTo ? "Not assigned yet. The team lead assigns cases" : !ownsCase(persona, c) ? `Assigned to ${ownerName}` : null;
  const nextWhy = next ? stickyWhy(next.key) : null;
  const canActOnCase =!cantAct || lead;
  const viewOnly = !canActOnCase;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <Link to="/queues" className="inline-flex items-center gap-1 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to queues
      </Link>

      {/* Header */}
      <Reveal>
        <div className="glass flex flex-wrap items-start justify-between gap-5 rounded-3xl p-6">
          <div className="flex gap-4">
            <Avatar name={c.patient} size={56} />
            <div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="text-2xl font-semibold">{c.patient}</h1>
                <span className="font-[var(--font-mono)] text-sm text-[var(--muted-foreground)]">{c.id}</span>
              </div>
              <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">
                {c.service} · {c.doctor} · {clinic.name} · {payer.name}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Chip tone={closed ? "green" : c.stage === "rejected" ? "red" : "navy"}>{STAGE_LABEL[c.stage]}</Chip>
                <BallChip ball={c.ball} />
                {!closed && <SlaChip dueAt={c.dueAt} now={now} followUp={c.stage === "with_payer"} />}
                {c.hadQuery && <Chip tone="amber">Had a query</Chip>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="text-xs text-[var(--muted-foreground)]">Claimed</div>
              <div className="font-[var(--font-display)] text-3xl font-semibold">
                <CountUp value={c.amount} format={(n) => fmtMoney(Math.round(n), cur)} />
              </div>
            </div>
            {lead ? (
              <label className="text-xs text-[var(--muted-foreground)]">
                Assigned to
                <select className="field mt-1 !w-44" value={c.assignedTo ?? ""} onChange={(e) => assign(e.target.value || null)}>
                  <option value="">Unassigned</option>
                  {WORKERS.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="text-xs text-[var(--muted-foreground)]">
                Assigned to
                <div className="mt-1.5">
                  {ownerName ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-[var(--muted)] py-1 pl-1 pr-3 text-sm font-medium text-[var(--foreground)]">
                      <Avatar name={ownerName} size={24} />
                      {ownerName}
                    </span>
                  ) : (
                    <span className="text-sm">Unassigned</span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </Reveal>

      {viewOnly && (
        <div className="rounded-2xl bg-[var(--muted)] px-5 py-3 text-sm text-[var(--muted-foreground)]">
          You're viewing this case. {ownerName ? `It is assigned to ${ownerName}.` : "It is not assigned yet. The team lead assigns cases."}
        </div>
      )}

      <Reveal i={1}>
        <Stepper c={c} />
      </Reveal>

      <AnimatePresence>
        {c.note && (
          <motion.div
            key={c.note}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-2xl bg-[var(--warning-bg)] px-5 py-3 text-sm text-[var(--warning)]">{c.note}</div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)_290px]">
        {/* Summary and readiness */}
        <div className="space-y-5">
          <Reveal i={2}>
            <Card title="Summary">
              <dl className="divide-y divide-[var(--border)]">
                <Row k="Policy no.">{c.policyNo}</Row>
                <Row k="Payer">
                  {payer.name} <span className="text-xs font-normal text-[var(--muted-foreground)]">({payer.kind})</span>
                </Row>
                <Row k="Submission">{payer.channel}</Row>
                <Row k="Usual turnaround">{payer.tatDays} days</Row>
                <Row k="Raised">{ageDays(c, now)}d ago</Row>
                {c.preauth && <Row k="Pre-auth">{c.preauth.ref}</Row>}
                {c.submission && <Row k="Submitted">{c.submission.ref}</Row>}
                {c.decision && <Row k="Approved">{fmtMoney(c.decision.approved, cur)}</Row>}
                {c.decision?.patientOwes ? <Row k="Patient owes">{fmtMoney(c.decision.patientOwes, cur)}</Row> : null}
              </dl>
            </Card>
          </Reveal>
          <Reveal i={3}>
            <Card title="Readiness" subtitle="Tick items off as they arrive">
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span>
                  <b>
                    <CountUp value={c.readiness.done} />
                  </b>{" "}
                  of {c.readiness.total} ready
                </span>
                <span className="text-xs text-[var(--muted-foreground)]">{pct}%</span>
              </div>
              <div className="mb-4 h-2 overflow-hidden rounded-full bg-[var(--muted)]">
                <motion.div
                  className={clsx("h-full rounded-full", pct === 100 ? "bg-emerald-500" : "bg-[var(--primary)]")}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.8, ease: EASE }}
                />
              </div>
              <ul className="space-y-1">
                {c.checklist.map((i) => {
                  const a = !i.done ? itemAction(i) : null;
                  const file = i.done && i.kind === "doc" ? docFor(c, i) : undefined;
                  return (
                    <li key={i.label} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm hover:bg-[var(--muted)]">
                      <motion.span key={String(i.done)} initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={SPRING} className="flex">
                        {i.done ? <Check className="h-4 w-4 rounded-full bg-emerald-500 p-0.5 text-white" /> : <Circle className="h-4 w-4 text-[var(--muted-foreground)]" />}
                      </motion.span>
                      {file ? (
                        <button onClick={() => setPreview(file)} title={`Preview ${file.name}`} className="group flex flex-1 cursor-pointer items-center gap-1.5 text-left hover:text-[var(--primary)]">
                          <span className="group-hover:underline">{i.label}</span>
                          <Eye className="h-3.5 w-3.5 text-[var(--muted-foreground)] group-hover:text-[var(--primary)]" />
                        </button>
                      ) : (
                        <span className={clsx("flex-1", !i.done && !i.optional && "text-[var(--warning)]", !i.done && i.optional && "text-[var(--muted-foreground)]")}>{i.label}</span>
                      )}
                      {i.optional && <span className="rounded-full bg-[var(--muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">Optional</span>}
                      {i.generated && <span className="rounded-full bg-[var(--muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">Generated</span>}
                      {askable(i) && (
                        <button
                          onClick={() => openAction("ask_clinic", { item: i.label })}
                          title={`Ask the clinic for ${i.label}`}
                          className="cursor-pointer rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-white"
                        >
                          Ask clinic
                        </button>
                      )}
                      {a && (
                        <button
                          disabled={!!roleWhy(a)}
                          title={roleWhy(a) ?? undefined}
                          onClick={() => openAction(a)}
                          className="cursor-pointer rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[var(--primary-soft)] disabled:hover:text-[var(--primary)]"
                        >
                          {a === "verify" ? "Verify" : "Request"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          </Reveal>
        </div>

        {/* Tabs */}
        <Reveal i={4} className="min-w-0">
          <Card className="min-w-0">
            <div className="mb-5 overflow-x-auto">
              <Segmented id="wb-tabs" value={tab} onChange={setTab} options={TABS.map((t) => ({ value: t, label: t, count: t === "Payer comms" ? comms.length : t === "Timeline" ? c.events.length : undefined }))} />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                {tab === "Overview" && (
                  <div className="space-y-5 text-sm">
                    <div>
                      <div className="text-xs font-medium text-[var(--muted-foreground)]">Where this stands</div>
                      <p className="mt-1">
                        {STAGE_LABEL[c.stage]}. The ball is with{" "}
                        <b>{c.ball === "none" ? "no one (closed)" : c.ball === "payer" ? "the payer" : c.ball === "team" ? "the claims team" : `the ${c.ball}`}</b>.
                      </p>
                    </div>
                    <div>
                      <div className="text-xs font-medium text-[var(--muted-foreground)]">Latest activity</div>
                      <ul className="mt-1.5 space-y-2">
                        {timeline.slice(0, 4).map((e) => (
                          <li key={e.id} className="flex gap-2.5">
                            <span className={clsx("mt-1.5 h-2 w-2 shrink-0 rounded-full", KIND_DOT[e.kind])} />
                            <span>
                              {e.text} <span className="text-xs text-[var(--muted-foreground)]">· {e.actor}, {fmtWhen(e.at)}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    {c.readiness.missing.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-[var(--muted-foreground)]">Still missing</div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {c.readiness.missing.map((m) => (
                            <Chip key={m} tone="amber">{m}</Chip>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="rounded-2xl bg-[var(--muted)] p-4">
                      <div className="text-xs font-medium text-[var(--muted-foreground)]">Playbook: {payer.name}</div>
                      <p className="mt-1">
                        Submit by {payer.channel.toLowerCase()}. Usual turnaround {payer.tatDays} days; chase when it passes.
                        {payer.country === "India" ? " Cashless pre-auth is expected within 1 hour." : " Check eligibility on the payer portal before the visit."}
                      </p>
                    </div>
                  </div>
                )}

                {tab === "Documents" && (
                  <DocumentsPanel
                    c={c}
                    askWhy={askWhy}
                    removeWhy={roleWhy("ask_clinic")}
                    onPreview={setPreview}
                    onAsk={(item, message) => openAction("ask_clinic", message ? { item, message } : { item })}
                    onRemove={(d, reason) => {
                      removeDocument(c.id, d.id, reason, actor);
                      toast(`${d.name} removed`, "info");
                    }}
                    packRow={
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                            <FileText className="h-4 w-4" />
                          </span>
                          <span>
                            Claim pack
                            <span className="block text-xs text-[var(--muted-foreground)]">
                              {c.checklist.filter((i) => i.kind === "doc" && i.done).length} documents go in the pack
                            </span>
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          {c.packBuilt ? <Chip tone="green">Built</Chip> : <Chip>Not built</Chip>}
                          {!c.packBuilt && c.stage === "ready_to_submit" && (
                            <Button size="sm" variant="primary" disabled={!!roleWhy("build_pack")} title={roleWhy("build_pack") ?? undefined} onClick={() => openAction("build_pack")}>
                              Build pack
                            </Button>
                          )}
                        </span>
                      </div>
                    }
                  />
                )}

                {tab === "Codes & bill" && (
                  <div className="space-y-6 text-sm">
                    <div>
                      <div className="mb-1 text-xs font-medium text-[var(--muted-foreground)]">Codes</div>
                      <table className="w-full">
                        <tbody className="divide-y divide-[var(--border)]">
                          {c.codes.map((k) => (
                            <tr key={k.type + k.code}>
                              <td className="py-2.5 pr-3 text-[var(--muted-foreground)]">{k.type}</td>
                              <td className="py-2.5 pr-3">
                                <span className="rounded-lg bg-[var(--muted)] px-2 py-0.5 font-[var(--font-mono)] text-xs">{k.code}</span>
                              </td>
                              <td className="py-2.5">{k.label}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-medium text-[var(--muted-foreground)]">Itemized bill</div>
                      <table className="w-full">
                        <tbody className="divide-y divide-[var(--border)]">
                          {c.billLines.map((b) => (
                            <tr key={b.label}>
                              <td className="py-2.5">{b.label}</td>
                              <td className="py-2.5 text-right">{fmtMoney(b.amount, cur)}</td>
                            </tr>
                          ))}
                          <tr className="font-semibold">
                            <td className="py-2.5">Total</td>
                            <td className="py-2.5 text-right">{fmtMoney(billTotal, cur)}</td>
                          </tr>
                        </tbody>
                      </table>
                      {billTotal !== c.amount && <p className="mt-2 text-xs text-[var(--warning)]">The bill total differs from the claimed amount of {fmtMoney(c.amount, cur)}.</p>}
                    </div>
                  </div>
                )}

                {tab === "Payer comms" &&
                  (comms.length === 0 ? (
                    <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">Nothing exchanged with {payer.name} yet.</p>
                  ) : (
                    <ul className="space-y-3 text-sm">
                      {[...comms].sort((a, b) => b.at - a.at).map((e) => (
                        <li key={e.id} className={clsx("flex", e.kind === "payer" ? "justify-start" : "justify-end")}>
                          <div className={clsx("max-w-[85%] rounded-2xl px-4 py-2.5", e.kind === "payer" ? "rounded-bl-md bg-[var(--muted)]" : "rounded-br-md bg-[var(--primary-soft)]")}>
                            <div className="text-xs text-[var(--muted-foreground)]">
                              {e.kind === "payer" ? payer.name : "Claims team"} · {fmtWhen(e.at)}
                            </div>
                            <div className="mt-0.5">{e.text}</div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ))}

                {tab === "Timeline" && (
                  <ol className="relative space-y-4 text-sm before:absolute before:bottom-2 before:left-[3.5px] before:top-2 before:w-px before:bg-[var(--border)]">
                    <AnimatePresence initial={false}>
                      {timeline.map((e) => (
                        <motion.li
                          key={e.id}
                          layout
                          initial={{ opacity: 0, x: -16, scale: 0.97 }}
                          animate={{ opacity: 1, x: 0, scale: 1 }}
                          transition={SPRING}
                          className="relative flex gap-3"
                        >
                          <span className={clsx("relative mt-1.5 h-2 w-2 shrink-0 rounded-full ring-4 ring-white", KIND_DOT[e.kind])} />
                          <div>
                            <div>{e.text}</div>
                            <div className="text-xs text-[var(--muted-foreground)]">
                              {e.actor} · {fmtWhen(e.at)}
                            </div>
                          </div>
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ol>
                )}
              </motion.div>
            </AnimatePresence>
          </Card>
        </Reveal>

        {/* Actions */}
        <div className="space-y-5">
          <Reveal i={5}>
            <Card title="All actions" subtitle="Only steps valid at this stage are enabled">
              <ul className="space-y-1.5">
                {ACTIONS.map((a) => {
                  const why = blockedReason(c, a) ?? roleWhy(a.key);
                  return (
                    <li key={a.key}>
                      <button
                        disabled={!!why}
                        title={why ?? a.hint}
                        onClick={() => openAction(a.key)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-white/50 px-3 py-2 text-left text-sm transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white/50"
                      >
                        <span>{a.label}</span>
                        {a.automation && (
                          <span title={a.automation} className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[var(--primary)]">
                            <Zap className="h-3 w-3" /> Auto soon
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </Reveal>

          <Reveal i={6}>
            <Card title="Demo controls">
              <p className="mb-3 text-xs text-[var(--muted-foreground)]">Stand-in for the clinic uploading in MA. In the real product the clinic does this.</p>
              <Button className="w-full border-dashed" disabled={!canSimulate || !!receiveWhy} title={receiveWhy ?? undefined} onClick={simulateUpload}>
                <Send className="h-3.5 w-3.5" /> Simulate clinic upload
              </Button>
              {pendingUpload() && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Sends a sample {pendingUpload()!.label.toLowerCase()}.</p>}
            </Card>
          </Reveal>
        </div>
      </div>

      {/* Sticky primary action bar */}
      <div className="sticky bottom-4 z-20">
        <div className="glass-strong flex flex-wrap items-center justify-between gap-4 rounded-full py-3 pl-6 pr-3">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={c.stage + (c.packBuilt ? "p" : "")} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="min-w-0 text-sm">
              <span className="mr-2 text-xs font-medium uppercase tracking-wide text-[var(--primary)]">Next best action</span>
              {next ? next.why : "This case is closed. Nothing left to do."}
            </motion.div>
          </AnimatePresence>
          {next && nextDef && (
            <div className="flex items-center gap-3">
              {nextWhy && <span className="max-w-xs text-xs text-[var(--muted-foreground)]">{nextWhy}</span>}
              <Button variant="primary" disabled={!!nextWhy} title={nextWhy ?? undefined} onClick={() => openAction(next.key)}>
                {nextDef.label}
              </Button>
            </div>
          )}
        </div>
      </div>

      <DocViewer doc={preview} onClose={() => setPreview(null)} />

      {dlg && <ActionDialog key={dlg.nonce} c={c} preset={dlg.preset} action={dlg.key} onClose={() => setDlg({ ...dlg, key: null })} onConfirm={confirm} />}
    </div>
  );
}
