import { useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { Download, ExternalLink, UserPlus, UserCheck, Zap } from "lucide-react";
import clsx from "clsx";
import {
  Badge,
  Button,
  ChevronStageRibbon,
  FIELD_LABEL,
  INPUT_BOX,
  INPUT_TEXT,
  Modal,
  PageHeader,
  PageTopBar,
  SegmentedStageBar,
  TableComponent,
  type FilterTag,
  type TableBulkAction,
  type TableColumn,
  type TableRowAction,
} from "../kit";
import { useApp } from "../context";
import { useNow } from "../lib/useNow";
import { assignCases, runAction, useCases } from "../data/store";
import { QUEUES, BALL_LABEL, STAGE_LABEL } from "../data/queues";
import { ACTIONS, primaryAction, type ActionKey } from "../data/actions";
import { actionBlock, canAssign } from "../data/permissions";
import { CLINICS, PAYERS, WORKERS, clinicById, payerById, staffById } from "../data/refdata";
import type { Ball, ClaimCase, StageKey } from "../data/types";
import { ageDays, currencyOf, fmtMoney, slaState } from "../lib/format";
import { BallChip, SlaChip, toast } from "../components/ui";
import ActionDialog, { actionToast } from "../components/ActionDialog";
import ClaimDrawer from "../components/claims/ClaimDrawer";
import { STEPS, actorName, ribbonStages, scopeCases, seesOnlyOwn, stepIdOf } from "../components/claims/shared";

/**
 * Claims pipeline (MA Process-page layout): stage ribbon (filter), queue chips, search + filter panel, table, claim drawer.
 * Routes: /claims and /claims/:id (same page; the drawer opens for :id). Filters live in the URL query so links and back/forward work:
 *   view=<queue key>  who=<staff id|unassigned>  clinic  payer  stage=<StageKey>  step=<ribbon step>  ball  age  scope=open|closed  sort
 */

const STAGE_KEYS = Object.keys(STAGE_LABEL) as StageKey[];
const BALLS = Object.keys(BALL_LABEL) as Ball[];
const STEP_IDS: string[] = STEPS.map((s) => s.id);
const AGE_OPTIONS = [
  { label: "Any age", value: "" },
  { label: "Under 3 days", value: "lt3" },
  { label: "3 to 7 days", value: "d3_7" },
  { label: "Over 7 days", value: "gt7" },
];
const SORT_OPTIONS = [
  { label: "Default for this view", value: "" },
  { label: "Raised, newest first", value: "raised" },
  { label: "Due soonest", value: "due" },
  { label: "Amount, high to low", value: "amount" },
  { label: "Patient A to Z", value: "patient" },
  { label: "Least ready first", value: "ready" },
];
type SortKey = "raised" | "due" | "amount" | "patient" | "ready";

const COMPARE: Record<SortKey, (a: ClaimCase, b: ClaimCase) => number> = {
  raised: (a, b) => b.raisedAt - a.raisedAt,
  due: (a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity),
  amount: (a, b) => b.amount - a.amount,
  patient: (a, b) => a.patient.localeCompare(b.patient),
  ready: (a, b) => a.readiness.done / (a.readiness.total || 1) - b.readiness.done / (b.readiness.total || 1),
};

const STRIP_STAGES = ribbonStages();
const shortDate = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export default function Claims() {
  const { id } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const { clinicId, persona } = useApp();
  const all = useCases();
  const now = useNow();
  const nowRef = useRef(now);
  nowRef.current = now;

  const lead = canAssign(persona);
  const onlyOwn = seesOnlyOwn(persona);
  const actor = actorName(persona);
  const me = persona.userId;

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assign, setAssign] = useState<{ ids: string[]; to: string } | null>(null);
  const [rowDlg, setRowDlg] = useState<{ id: string; key: ActionKey | null; nonce: number } | null>(null);

  /* ---------- Filters (URL is the source of truth) ---------- */
  const oneOf = (k: string, valid: string[]) => {
    const v = params.get(k) ?? "";
    return valid.includes(v) ? v : "";
  };
  const f = {
    view: oneOf("view", QUEUES.map((q) => q.key)),
    who: onlyOwn ? "" : params.get("who") ?? "",
    clinic: oneOf("clinic", CLINICS.map((c) => c.id)),
    payer: oneOf("payer", PAYERS.map((p) => p.id)),
    stage: oneOf("stage", STAGE_KEYS),
    step: oneOf("step", STEP_IDS),
    ball: oneOf("ball", BALLS),
    age: oneOf("age", ["lt3", "d3_7", "gt7"]),
    scope: oneOf("scope", ["open", "closed"]),
    sort: oneOf("sort", Object.keys(COMPARE)) as SortKey | "",
  };
  const setP = (patch: Record<string, string>) => {
    setParams((prev) => {
      const n = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) (v ? n.set(k, v) : n.delete(k));
      return n;
    });
    setSelected(new Set());
  };
  const clearAll = () => {
    setParams(new URLSearchParams());
    setSearch("");
    setSelected(new Set());
  };

  /* ---------- Data ---------- */
  const scoped = useMemo(() => scopeCases(all, clinicId, persona), [all, clinicId, persona]);

  const matches = (c: ClaimCase, skipStep: boolean) => {
    if (f.view && !QUEUES.find((q) => q.key === f.view)!.match(c, now)) return false;
    if (f.scope === "open" && c.stage === "closed") return false;
    if (f.scope === "closed" && c.stage !== "closed") return false;
    if (f.clinic && c.clinicId !== f.clinic) return false;
    if (f.payer && c.payerId !== f.payer) return false;
    if (f.stage && c.stage !== f.stage) return false;
    if (!skipStep && f.step && stepIdOf(c) !== f.step) return false;
    if (f.ball && c.ball !== f.ball) return false;
    if (f.who && (f.who === "unassigned" ? c.assignedTo !== null : c.assignedTo !== f.who)) return false;
    if (f.age) {
      const d = ageDays(c, now);
      if (f.age === "lt3" ? d >= 3 : f.age === "d3_7" ? d < 3 || d > 7 : d <= 7) return false;
    }
    const needle = search.trim().toLowerCase();
    if (needle) {
      const hay = `${c.patient} ${c.id} ${c.externalId ?? ""} ${c.policyNo} ${c.service} ${payerById(c.payerId).name}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  };

  const base = scoped.filter((c) => matches(c, true));
  const stepCounts = useMemo(() => {
    const n: Record<string, number> = Object.fromEntries(STEP_IDS.map((s) => [s, 0]));
    for (const c of base) n[stepIdOf(c)]++;
    return n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const sortKey: SortKey = f.sort || (f.view ? "due" : "raised");
  const items = base.filter((c) => !f.step || stepIdOf(c) === f.step).sort(COMPARE[sortKey]);

  const openScoped = scoped.filter((c) => c.stage !== "closed");
  const chipCount = (n: (c: ClaimCase) => boolean) => scoped.filter(n).length;
  const filtered = !!(search || f.view || f.who || f.clinic || f.payer || f.stage || f.step || f.ball || f.age || f.scope);

  /* ---------- Navigation (keeps filters when the drawer opens/closes) ---------- */
  const openClaim = (c: ClaimCase) => nav({ pathname: `/claims/${c.id}`, search: location.search });
  const closeDrawer = () => nav({ pathname: "/claims", search: location.search });

  /* ---------- Actions ---------- */
  const doAssign = (ids: string[], staffId: string | null) => {
    assignCases(ids, staffId);
    const who = staffById(staffId)?.name;
    toast(who ? `${ids.length === 1 ? "1 case" : `${ids.length} cases`} assigned to ${who}` : `${ids.length === 1 ? "Case" : "Cases"} unassigned`);
    setSelected(new Set());
  };
  const rowDlgCase = rowDlg ? all.find((c) => c.id === rowDlg.id) : undefined;
  const confirmRow = (payload: Record<string, string>) => {
    if (!rowDlg?.key || !rowDlgCase) return;
    const t = actionToast(rowDlgCase, rowDlg.key, payload);
    runAction(rowDlg.id, rowDlg.key, payload, actor);
    toast(t.text, t.kind);
    setRowDlg({ ...rowDlg, key: null });
  };

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ["Claim ID", "Patient", "Clinic", "Payer", "Service", "Amount", "Currency", "Stage", "Ready", "Ball in court", "Assigned to", "Raised"];
    const rows = items.map((c) => [
      c.id, c.patient, clinicById(c.clinicId).name, payerById(c.payerId).name, c.service, c.amount, currencyOf(c), STAGE_LABEL[c.stage],
      `${c.readiness.done}/${c.readiness.total}`, BALL_LABEL[c.ball], staffById(c.assignedTo)?.name ?? "Unassigned", new Date(c.raisedAt).toISOString().slice(0, 10),
    ]);
    const csv = [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "claims.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${items.length} claims`);
  };

  /* ---------- Table ---------- */
  // Stable column definitions so the column customizer keeps its state; `now` is read through a ref.
  const columns = useMemo<TableColumn<ClaimCase>[]>(
    () => [
      { id: "id", header: "Claim ID", minWidth: 110, render: (c) => <span className="font-mono text-xs text-[#1E293B]">{c.id}</span> },
      { id: "patient", header: "Patient", minWidth: 150, render: (c) => <span className="text-xs font-semibold text-[#1E293B] truncate block max-w-[200px]">{c.patient}</span> },
      { id: "clinic", header: "Clinic", minWidth: 120, render: (c) => <span className="text-xs text-slate-600 whitespace-nowrap">{clinicById(c.clinicId).name}</span> },
      { id: "payer", header: "Payer", minWidth: 120, render: (c) => <span className="text-xs text-slate-600 whitespace-nowrap">{payerById(c.payerId).name}</span> },
      { id: "service", header: "Service", minWidth: 150, render: (c) => <span className="text-xs text-slate-600 truncate block max-w-[220px]" title={c.service}>{c.service}</span> },
      { id: "amount", header: "Amount", align: "right", minWidth: 100, render: (c) => <span className="font-mono text-xs text-[#1E293B] whitespace-nowrap">{fmtMoney(c.amount, currencyOf(c))}</span> },
      {
        id: "stage",
        header: "Stage",
        minWidth: 190,
        render: (c) => (
          <div className="flex items-center gap-2">
            <SegmentedStageBar stages={STRIP_STAGES} currentStageId={stepIdOf(c)} interactive={false} />
            {c.stage === "rejected" ? <Badge tone="red">Rejected</Badge> : <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">{STAGE_LABEL[c.stage]}</span>}
          </div>
        ),
      },
      {
        id: "ready",
        header: "Ready",
        minWidth: 70,
        render: (c) => <Badge tone={c.readiness.done === c.readiness.total ? "green" : "amber"} className="font-mono">{c.readiness.done}/{c.readiness.total}</Badge>,
      },
      { id: "ball", header: "Ball", minWidth: 110, render: (c) => <BallChip ball={c.ball} /> },
      {
        id: "sla",
        header: "SLA",
        minWidth: 120,
        render: (c) => (c.stage === "closed" ? <span className="text-xs text-slate-400">—</span> : <SlaChip dueAt={c.dueAt} now={nowRef.current} followUp={c.stage === "with_payer"} />),
      },
      {
        id: "assigned",
        header: "Assigned to",
        minWidth: 120,
        render: (c) => {
          const n = staffById(c.assignedTo)?.name;
          return n ? <span className="text-xs text-slate-700 whitespace-nowrap">{n}</span> : <span className="text-xs font-semibold text-amber-600">Unassigned</span>;
        },
      },
      { id: "raised", header: "Raised", minWidth: 80, render: (c) => <span className="text-xs text-slate-500 whitespace-nowrap" title={new Date(c.raisedAt).toLocaleString("en-GB")}>{shortDate(c.raisedAt)}</span> },
    ],
    [],
  );

  const rowActions = (c: ClaimCase): TableRowAction<ClaimCase>[] => {
    const acts: TableRowAction<ClaimCase>[] = [{ label: "Open claim", icon: <ExternalLink className="w-3.5 h-3.5" />, onClick: openClaim }];
    if (lead) acts.push({ label: "Assign…", icon: <UserPlus className="w-3.5 h-3.5" />, onClick: (r) => setAssign({ ids: [r.id], to: r.assignedTo ?? WORKERS[0].id }) });
    const next = primaryAction(c, now);
    const def = next ? ACTIONS.find((a) => a.key === next.key) : undefined;
    if (next && def) {
      acts.push({
        label: def.label,
        icon: <Zap className="w-3.5 h-3.5" />,
        disabled: !!actionBlock(persona, c, next.key),
        onClick: (r) => setRowDlg({ id: r.id, key: next.key, nonce: Date.now() }),
      });
    }
    return acts;
  };

  const bulkActions: TableBulkAction[] = lead
    ? [
        {
          label: "Assign to...",
          icon: <UserCheck className="w-3.5 h-3.5" />,
          onClick: (ids) => {
            const visible = items.filter((c) => ids.has(c.id)).map((c) => c.id);
            if (visible.length) setAssign({ ids: visible, to: WORKERS[0].id });
          },
        },
      ]
    : [];

  /* ---------- Top bar ---------- */
  const tags: (FilterTag & { key: string })[] = [];
  if (f.view) tags.push({ key: "view", field: "view", label: "Queue", values: [QUEUES.find((q) => q.key === f.view)!.label] });
  if (f.step) tags.push({ key: "step", field: "step", label: "Step", values: [STEPS.find((s) => s.id === f.step)!.name] });
  if (f.stage) tags.push({ key: "stage", field: "stage", label: "Stage", values: [STAGE_LABEL[f.stage as StageKey]] });
  if (f.clinic) tags.push({ key: "clinic", field: "clinic", label: "Clinic", values: [clinicById(f.clinic).name] });
  if (f.payer) tags.push({ key: "payer", field: "payer", label: "Payer", values: [payerById(f.payer).name] });
  if (f.ball) tags.push({ key: "ball", field: "ball", label: "Ball", values: [BALL_LABEL[f.ball as Ball]] });
  if (f.who) tags.push({ key: "who", field: "who", label: "Assignee", values: [f.who === "unassigned" ? "Unassigned" : f.who === me ? "Me" : staffById(f.who)?.name ?? f.who] });
  if (f.age) tags.push({ key: "age", field: "age", label: "Age", values: [AGE_OPTIONS.find((o) => o.value === f.age)!.label] });

  const allOpt = (label: string) => ({ label, value: "" });
  const filterFields = [
    ...(clinicId === "all" ? [{ id: "clinic", label: "Clinic", type: "select" as const, value: f.clinic, onChange: (v: string) => setP({ clinic: v }), options: [allOpt("All clinics"), ...CLINICS.map((c) => ({ label: c.name, value: c.id }))] }] : []),
    { id: "payer", label: "Payer / TPA", type: "select" as const, value: f.payer, onChange: (v: string) => setP({ payer: v }), options: [allOpt("All payers"), ...PAYERS.map((p) => ({ label: `${p.name} (${p.kind})`, value: p.id }))] },
    { id: "stage", label: "Stage", type: "select" as const, value: f.stage, onChange: (v: string) => setP({ stage: v, step: "" }), options: [allOpt("All stages"), ...STAGE_KEYS.map((s) => ({ label: STAGE_LABEL[s], value: s }))] },
    { id: "ball", label: "Ball in court", type: "select" as const, value: f.ball, onChange: (v: string) => setP({ ball: v }), options: [allOpt("Anyone's court"), ...BALLS.map((b) => ({ label: BALL_LABEL[b], value: b }))] },
    ...(onlyOwn
      ? []
      : [{ id: "who", label: "Assignee", type: "select" as const, value: f.who, onChange: (v: string) => setP({ who: v }), options: [allOpt("Anyone"), { label: "Assigned to me", value: me }, { label: "Unassigned", value: "unassigned" }, ...WORKERS.filter((w) => w.id !== me).map((w) => ({ label: w.name, value: w.id }))] }]),
    { id: "age", label: "Age", type: "select" as const, value: f.age, onChange: (v: string) => setP({ age: v }), options: AGE_OPTIONS },
    { id: "sort", label: "Sort by", type: "select" as const, value: f.sort, onChange: (v: string) => setP({ sort: v }), options: SORT_OPTIONS },
  ];

  const queueChips = [
    { id: "all", label: "All claims", count: scoped.length, active: !f.view, onClick: () => setP({ view: "" }), breached: 0 },
    ...QUEUES.map((q) => {
      const list = scoped.filter((c) => q.match(c, now));
      return { id: q.key, label: q.label, count: list.length, active: f.view === q.key, onClick: () => setP({ view: f.view === q.key ? "" : q.key }), breached: list.filter((c) => slaState(c.dueAt, now) === "breached").length };
    }),
    { id: "mine", label: "Mine", count: chipCount((c) => c.assignedTo === me && c.stage !== "closed"), active: f.who === me, onClick: () => setP({ who: f.who === me ? "" : me }), breached: 0 },
    ...(onlyOwn ? [] : [{ id: "unassigned", label: "Unassigned", count: openScoped.filter((c) => c.assignedTo === null).length, active: f.who === "unassigned", onClick: () => setP({ who: f.who === "unassigned" ? "" : "unassigned" }), breached: 0 }]),
  ];
  const queueHint = f.view ? QUEUES.find((q) => q.key === f.view) : undefined;

  const emptyMessage =
    scoped.length === 0
      ? onlyOwn
        ? "Nothing assigned to you yet. The team lead assigns cases."
        : "No claims yet. New claims appear here when a clinic raises them in MA."
      : filtered
        ? "No claims match these filters. Try a different search or clear the filters."
        : "No claims to show.";

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title="Claims"
          subtitle={`Every claim across ${clinicId === "all" ? "your clinics" : clinicById(clinicId).name}, from intake to closed. Click a stage or queue to filter, click a row to open the claim.${onlyOwn ? " Showing only cases assigned to you." : ""}`}
          actions={
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="w-3.5 h-3.5" /> Export
            </Button>
          }
        />

        <ChevronStageRibbon
          mode="filter"
          stages={ribbonStages(stepCounts)}
          activeStageId={f.step || undefined}
          onStageClick={(s) => setP({ step: f.step === s.id ? "" : String(s.id), stage: "" })}
        />

        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2" role="tablist" aria-label="Work queues">
            {queueChips.map((ch) => (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={ch.active}
                onClick={ch.onClick}
                title={ch.id === "all" || ch.id === "mine" || ch.id === "unassigned" ? undefined : QUEUES.find((q) => q.key === ch.id)?.action}
                className={clsx(
                  "inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors",
                  ch.active ? "border-[#1E293B] bg-[#1E293B] text-white" : "border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50",
                )}
                style={{ fontFamily: "Outfit, sans-serif" }}
              >
                {ch.label}
                <span className={clsx("min-w-[1.25rem] rounded-full px-1.5 text-center text-[10px] font-bold", ch.active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>{ch.count}</span>
                {ch.breached > 0 && <span className="h-1.5 w-1.5 rounded-full bg-red-500" title={`${ch.breached} overdue`} />}
              </button>
            ))}
          </div>
          {queueHint && (
            <p className="mb-3 text-xs text-slate-500">
              <span className="font-semibold text-[#1E293B]">{queueHint.label}:</span> {queueHint.action}. SLA {queueHint.sla}.
            </p>
          )}

          <PageTopBar
            isBottomPanelAttached
            modes={[
              { id: "all", label: "All", badge: scoped.length },
              { id: "open", label: "Open", badge: openScoped.length },
              { id: "closed", label: "Closed", badge: scoped.length - openScoped.length },
            ]}
            activeMode={f.scope || "all"}
            onModeChange={(m) => setP({ scope: m === "all" ? "" : m })}
            searchQuery={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient, claim #, policy..."
            activeFilters={tags}
            onRemoveFilter={(i) => setP({ [tags[i].key]: "" })}
            onClearAllFilters={clearAll}
            resultsCount={items.length}
            presetsTitle="Work queues"
            filterPresets={queueChips.map((ch) => ({ id: ch.id, label: ch.label, count: ch.count, isActive: ch.active, onClick: ch.onClick }))}
            filterFields={filterFields}
            onRestoreDefaultFields={clearAll}
          />
          <TableComponent<ClaimCase>
            className="border-t-0"
            data={items}
            columns={columns}
            getRowId={(c) => c.id}
            onRowClick={openClaim}
            rowClassName={(c) => (c.id === id ? "bg-[#E8F0FE]" : "")}
            rowActions={rowActions}
            enableSelection={lead}
            selectedIds={selected}
            onSelectionChange={(s) => setSelected(new Set(Array.from(s).map(String)))}
            bulkActions={bulkActions}
            emptyMessage={emptyMessage}
          />
          {items.length === 0 && filtered && scoped.length > 0 && (
            <div className="flex justify-center border border-t-0 border-gray-200 bg-white pb-4">
              <Button variant="outline" size="sm" onClick={clearAll}>Clear filters</Button>
            </div>
          )}
        </div>

        <ClaimDrawer id={id} onClose={closeDrawer} />

        <Modal
          isOpen={!!assign}
          onClose={() => setAssign(null)}
          title={assign ? `Assign ${assign.ids.length === 1 ? "claim" : `${assign.ids.length} claims`}` : "Assign"}
          maxWidth="md"
          footer={
            <>
              <Button variant="outline" onClick={() => setAssign(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  if (!assign) return;
                  doAssign(assign.ids, assign.to || null);
                  setAssign(null);
                }}
              >
                {assign?.to ? "Assign" : "Unassign"}
              </Button>
            </>
          }
        >
          <label className="block">
            <span className={FIELD_LABEL}>Assign to</span>
            <div className={INPUT_BOX}>
              <select className={`${INPUT_TEXT} cursor-pointer`} value={assign?.to ?? ""} onChange={(e) => assign && setAssign({ ...assign, to: e.target.value })} aria-label="Assign to">
                {WORKERS.map((w) => (
                  <option key={w.id} value={w.id}>{w.name} ({w.role})</option>
                ))}
                <option value="">Unassigned</option>
              </select>
            </div>
          </label>
        </Modal>

        {rowDlg && rowDlgCase && <ActionDialog key={rowDlg.nonce} c={rowDlgCase} action={rowDlg.key} onClose={() => setRowDlg({ ...rowDlg, key: null })} onConfirm={confirmRow} />}
      </div>
    </div>
  );
}
