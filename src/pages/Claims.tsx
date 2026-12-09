import { useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { AlertTriangle, ArrowRightLeft, Copy, Download, Eye, Send, StickyNote, UserCheck, UserPlus, Zap } from "lucide-react";
import clsx from "clsx";
import {
  Button,
  ChevronStageRibbon,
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
import { getCase, moveStage, setFieldValues as setClaimValues, useCases } from "../data/store";
import { QUEUES, BALL_LABEL } from "../data/queues";
import { usePipeline, stageLabel } from "../data/pipeline";
import { ACTIONS, primaryAction, type ActionKey } from "../data/actions";
import { actionBlock, canAssign, canDo, canExport, isViewOnly } from "../data/permissions";
import { clinicById, payerById, staffById } from "../data/refdata";
import { getMissingRequired } from "../data/claimFields";
import { getFieldValue } from "../data/claimFields";
import { formatFieldValue, getFieldByKey, setFieldValues as setRegistryValues, useFields } from "../data/registry";
import type { ClaimCase, StageKey } from "../data/types";
import { currencyOf, fmtMoney, slaState } from "../lib/format";
import { BallChip, SlaChip, toast } from "../components/ui";
import ActionDialog, { actionToast } from "../components/ActionDialog";
import ClaimDrawer from "../components/claims/ClaimDrawer";
import { STEPS, actorName, scopeCases, seesOnlyOwn } from "../components/claims/shared";
import { Badge } from "../kit";
import { runAction } from "../data/store";
import RequiredFieldsModal from "../components/claims/RequiredFieldsModal";
import NewClaimDrawer from "../components/claims/NewClaimDrawer";
import ClaimBoard from "../components/claims/ClaimBoard";
import FilterPanel, { type PresetDef } from "../components/claims/FilterPanel";
import { AddNoteModal, AskClinicModal, AssignModal, MoveResultModal, MoveStageModal, type MoveSummary } from "../components/claims/BulkModals";
import {
  AGE_OPTIONS,
  CREATED_PRESETS,
  EMPTY_FILTERS,
  claimsToCsv,
  columnFields,
  downloadCsv,
  editBlock,
  filterableFields,
  hasAnyFilter,
  loadViews,
  matchesFilters,
  parseFilters,
  saveViews,
  sortClaims,
  alertCount,
  type Filters,
  type SavedView,
} from "../components/claims/claimsLib";

/**
 * Claims pipeline (MA Process-page behaviour): stage in the row (click a segment to move, required-fields interception),
 * Alert column, pipeline ribbon (live counts), queue chips, working filter panel + saved views, List | Board toggle,
 * sortable / customizable table, bulk actions, "+ New claim". Routes: /claims and /claims/:id (drawer opens for :id).
 * Filters live in the URL query (shareable): view who clinic payer stage step ball age scope sort dir type country created from to min max q cf_<key>.
 */

const VIEW_MODE_KEY = "rcm_ma_claims_view_v1";
const shortDate = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Serialise filters to a URL query (only non-empty values). */
function writeParams(f: Filters): URLSearchParams {
  const n = new URLSearchParams();
  const set = (k: string, v: string) => v && n.set(k, v);
  set("view", f.view);
  set("who", f.who.join(","));
  set("clinic", f.clinic.join(","));
  set("payer", f.payer.join(","));
  set("stage", f.stage.join(","));
  set("ball", f.ball.join(","));
  set("step", f.step);
  set("age", f.age);
  set("scope", f.scope);
  set("type", f.type);
  set("country", f.country);
  set("created", f.created);
  if (f.created === "custom") {
    set("from", f.from);
    set("to", f.to);
  }
  set("min", f.min);
  set("max", f.max);
  set("sort", f.sort);
  set("dir", f.sort ? f.dir : "");
  set("q", f.q);
  for (const [k, v] of Object.entries(f.cf)) if (v.length) n.set(`cf_${k}`, v.join("|"));
  return n;
}
const canon = (p: URLSearchParams) => [...p.entries()].filter(([k]) => k !== "sort" && k !== "dir" && k !== "q").sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");

interface ReqState {
  claimId: string;
  stage: StageKey;
  mode: "move" | "update";
  source: "list" | "board";
  missing: { key: string; label: string }[];
}

export default function Claims() {
  const { id } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const { clinicId, persona } = useApp();
  const all = useCases();
  const stages = usePipeline();
  const registryFields = useFields();
  const now = useNow();
  const nowRef = useRef(now);
  nowRef.current = now;

  const lead = canAssign(persona);
  const onlyOwn = seesOnlyOwn(persona);
  const actor = actorName(persona);
  const me = persona.userId;
  const viewOnly = isViewOnly(persona);
  const mayAdd = canDo(persona, "claims", "add") && !viewOnly;
  const mayExport = canExport(persona, "claims");

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<"list" | "board">(() => (sessionStorage.getItem(VIEW_MODE_KEY) === "board" ? "board" : "list"));
  const [filterOpen, setFilterOpen] = useState(false);
  const [views, setViews] = useState<SavedView[]>(() => loadViews());
  const [rowDlg, setRowDlg] = useState<{ id: string; key: ActionKey | null; nonce: number } | null>(null);
  const [req, setReq] = useState<ReqState | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [assignIds, setAssignIds] = useState<string[]>([]);
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const [askIds, setAskIds] = useState<string[]>([]);
  const [noteIds, setNoteIds] = useState<string[]>([]);
  const [moveResult, setMoveResult] = useState<MoveSummary | null>(null);
  const clearedRef = useRef(false);

  /* ---------- Filters (URL is the source of truth) ---------- */
  const f = useMemo(() => parseFilters(params, { onlyOwn }), [params, onlyOwn]);
  const patch = (p: Partial<Filters>, opts: { replace?: boolean } = {}) => {
    setParams(writeParams({ ...f, ...p }), { replace: opts.replace });
    setSelected(new Set());
  };
  const clearAll = () => {
    clearedRef.current = true;
    setTimeout(() => (clearedRef.current = false), 0);
    setParams(new URLSearchParams());
    setSelected(new Set());
  };
  const setSearch = (q: string) => {
    if (q === "" && clearedRef.current) return;
    if (q !== f.q) patch({ q }, { replace: true });
  };

  /* ---------- Data ---------- */
  const scoped = useMemo(() => scopeCases(all, clinicId, persona), [all, clinicId, persona]);
  const base = useMemo(() => scoped.filter((c) => matchesFilters(c, { ...f, stage: [] }, now, true)), [scoped, f, now]);
  const items = useMemo(() => sortClaims(scoped.filter((c) => matchesFilters(c, f, now)), f), [scoped, f, now]);
  const stageCounts = useMemo(() => {
    const n: Record<string, number> = Object.fromEntries(stages.map((s) => [s.id, 0]));
    for (const c of base) n[c.stage] = (n[c.stage] ?? 0) + 1;
    return n;
  }, [base, stages]);

  const openScoped = scoped.filter((c) => c.stage !== "closed");
  const filtered = hasAnyFilter(f);

  /* ---------- Presets (queue chips + panel rail) ---------- */
  const presetDefs = useMemo(() => {
    const defs: { id: string; label: string; patch: Partial<Filters>; hint?: string; queue?: boolean }[] = [
      { id: "all", label: "All claims", patch: {} },
      { id: "needs", label: "Needs you", patch: { ...(onlyOwn ? {} : { who: [me] }), ball: ["team"], scope: "open" }, hint: "Open claims assigned to you where the team holds the ball" },
      ...QUEUES.map((q) => ({ id: q.key, label: q.label, patch: { view: q.key } as Partial<Filters>, hint: q.action, queue: true })),
      { id: "mine", label: "Mine", patch: { who: [me], scope: "open" } },
      ...(onlyOwn ? [] : [{ id: "unassigned", label: "Unassigned", patch: { who: ["unassigned"], scope: "open" } as Partial<Filters> }]),
    ];
    return defs;
  }, [onlyOwn, me]);
  const sig = (x: Filters) => JSON.stringify([x.view, x.who, x.clinic, x.payer, x.stage, x.ball, x.step, x.age, x.scope, x.type, x.country, x.created, x.min, x.max, x.cf]);
  const sigOf = (p: Partial<Filters>) => sig({ ...EMPTY_FILTERS, ...p, who: onlyOwn ? [] : p.who ?? [] });
  const presetInfo = presetDefs.map((d) => {
    const pf = { ...EMPTY_FILTERS, ...d.patch };
    const list = scoped.filter((c) => matchesFilters(c, pf, now));
    return { ...d, count: list.length, breached: d.queue ? list.filter((c) => slaState(c.dueAt, now) === "breached").length : 0, active: sig(f) === sigOf(d.patch) };
  });
  const applyPreset = (p: Partial<Filters>) => patch({ ...EMPTY_FILTERS, ...p, q: f.q });
  const panelPresets: PresetDef[] = presetInfo.map((p) => ({ id: p.id, label: p.label, count: p.count, active: p.active, onClick: () => applyPreset(p.patch) }));
  const queueHint = f.view ? QUEUES.find((q) => q.key === f.view) : undefined;

  /* ---------- Saved views ---------- */
  const currentQuery = canon(writeParams(f));
  const activeViewId = views.find((v) => canon(new URLSearchParams(v.query)) === currentQuery && currentQuery !== "")?.id;
  const persistViews = (v: SavedView[]) => {
    setViews(v);
    saveViews(v);
  };

  /* ---------- Navigation (keeps filters when the drawer opens/closes) ---------- */
  const openClaim = (c: ClaimCase) => nav({ pathname: `/claims/${c.id}`, search: location.search });
  const openById = (cid: string) => nav({ pathname: `/claims/${cid}`, search: location.search });
  const closeDrawer = () => nav({ pathname: "/claims", search: location.search });

  /* ---------- Moving stages (list segments, board drops) ---------- */
  const mirrorValues = (cid: string, values: Record<string, unknown>) => {
    // Non-bound registry fields live in the registry values store; mirror them so the drawer shows what was typed here.
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(values)) {
      const d = getFieldByKey(k);
      if (d && !d.systemBinding) out[k] = v;
    }
    if (Object.keys(out).length) setRegistryValues(cid, out);
  };

  const attemptMove = (c: ClaimCase, stageId: string, source: "list" | "board") => {
    const live = getCase(c.id) ?? c;
    const block = editBlock(persona, live);
    if (block) {
      toast(block, "error");
      return;
    }
    const r = moveStage(live.id, stageId as StageKey, { actor, cause: "manual" });
    if (r.ok) {
      if (r.moved) toast(`${source === "board" ? "Claim" : "Stage"} moved to ${stageLabel(stageId)} ✓`);
    } else if (r.error === "missing_required") {
      setReq({ claimId: live.id, stage: stageId as StageKey, mode: "move", source, missing: r.missing ?? [] });
    } else toast(r.message, "error");
  };

  const openAlert = (c: ClaimCase) => {
    const block = editBlock(persona, c);
    if (block) return toast(block, "error");
    const missing = getMissingRequired(c, c.stage);
    if (missing.length) setReq({ claimId: c.id, stage: c.stage, mode: "update", source: "list", missing });
  };

  const reqClaim = req ? all.find((c) => c.id === req.claimId) ?? null : null;
  const confirmReq = (values: Record<string, unknown>) => {
    if (!req || !reqClaim) return;
    if (req.mode === "update") {
      setClaimValues(req.claimId, values, actor);
      mirrorValues(req.claimId, values);
      toast("Required fields updated successfully ✓");
      setReq(null);
      return;
    }
    const r = moveStage(req.claimId, req.stage, { actor, cause: "manual", values });
    if (r.ok) {
      mirrorValues(req.claimId, values);
      toast(`${req.source === "board" ? "Claim" : "Stage"} moved to ${stageLabel(req.stage)} with required fields saved ✓`);
      setReq(null);
    } else if (r.error === "missing_required") {
      setReq({ ...req, missing: r.missing ?? [] });
    } else {
      toast(r.message, "error");
      setReq(null);
    }
  };

  /* ---------- Row dialog (workflow action) ---------- */
  const rowDlgCase = rowDlg ? all.find((c) => c.id === rowDlg.id) : undefined;
  const confirmRow = (payload: Record<string, string>) => {
    if (!rowDlg?.key || !rowDlgCase) return;
    const t = actionToast(rowDlgCase, rowDlg.key, payload);
    runAction(rowDlg.id, rowDlg.key, payload, actor);
    toast(t.text, t.kind);
    setRowDlg({ ...rowDlg, key: null });
  };

  const exportCsv = (list: ClaimCase[], label: string) => {
    downloadCsv(claimsToCsv(list));
    toast(`Exported ${list.length} ${label}`);
  };

  /* ---------- Table ---------- */
  const H = useRef({ attemptMove, openAlert, openClaim, blockOf: (c: ClaimCase) => editBlock(persona, c) });
  H.current = { attemptMove, openAlert, openClaim, blockOf: (c: ClaimCase) => editBlock(persona, c) };

  const barStages = useMemo(() => stages.map((s) => ({ id: s.id as string, name: s.name, color: s.color, stageCategory: s.stageCategory, systemCategory: s.systemCategory ?? undefined })), [stages]);
  const cfDefs = useMemo(() => columnFields(), [registryFields]);
  const columns = useMemo<TableColumn<ClaimCase>[]>(
    () => [
      { id: "id", header: "Claim ID", sortable: true, minWidth: 110, render: (c) => <span className="font-mono text-xs font-semibold text-[#1456f0]">{c.id}</span> },
      { id: "patient", header: "Patient", sortable: true, minWidth: 150, render: (c) => <span className="block max-w-[200px] truncate text-xs font-semibold text-[#1E293B]">{c.patient}</span> },
      {
        id: "stage",
        header: "Stage",
        sortable: true,
        minWidth: 230,
        render: (c) => {
          const block = H.current.blockOf(c);
          return (
            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()} title={block ?? "Click a segment to move this claim"}>
              <SegmentedStageBar stages={barStages} currentStageId={c.stage} interactive={!block} onStageSelect={(s) => H.current.attemptMove(c, String(s.id), "list")} />
              <span className="whitespace-nowrap text-[11px] font-medium text-slate-600">{stageLabel(c.stage)}</span>
            </div>
          );
        },
      },
      {
        id: "alert",
        header: "Alert",
        sortable: true,
        minWidth: 70,
        align: "center",
        render: (c) => {
          const n = alertCount(c);
          return n === 0 ? (
            <span className="text-xs text-slate-400">—</span>
          ) : (
            <button
              type="button"
              title={`Click to fill ${n} missing required field${n === 1 ? "" : "s"}`}
              onClick={(e) => {
                e.stopPropagation();
                H.current.openAlert(c);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600 hover:bg-red-100"
            >
              <AlertTriangle className="h-3 w-3" /> {n}
            </button>
          );
        },
      },
      { id: "clinic", header: "Clinic", sortable: true, minWidth: 120, render: (c) => <span className="whitespace-nowrap text-xs text-slate-600">{clinicById(c.clinicId).name}</span> },
      { id: "payer", header: "Payer", sortable: true, minWidth: 120, render: (c) => <span className="whitespace-nowrap text-xs text-slate-600">{payerById(c.payerId).name}</span> },
      { id: "service", header: "Service", sortable: true, minWidth: 150, render: (c) => <span className="block max-w-[220px] truncate text-xs text-slate-600" title={c.service}>{c.service}</span> },
      { id: "amount", header: "Amount", sortable: true, align: "right", minWidth: 100, render: (c) => <span className="whitespace-nowrap font-mono text-xs text-[#1E293B]">{fmtMoney(c.amount, currencyOf(c))}</span> },
      { id: "ready", header: "Ready", sortable: true, minWidth: 70, render: (c) => <Badge tone={c.readiness.done === c.readiness.total ? "green" : "amber"} className="font-mono">{c.readiness.done}/{c.readiness.total}</Badge> },
      { id: "ball", header: "Ball", sortable: true, minWidth: 110, render: (c) => <BallChip ball={c.ball} /> },
      { id: "sla", header: "SLA", sortable: true, minWidth: 120, render: (c) => (c.stage === "closed" ? <span className="text-xs text-slate-400">—</span> : <SlaChip dueAt={c.dueAt} now={nowRef.current} followUp={c.stage === "with_payer"} />) },
      {
        id: "assigned",
        header: "Assigned to",
        sortable: true,
        minWidth: 120,
        render: (c) => {
          const n = staffById(c.assignedTo)?.name;
          return n ? <span className="whitespace-nowrap text-xs text-slate-700">{n}</span> : <span className="text-xs font-semibold text-amber-600">Unassigned</span>;
        },
      },
      { id: "raised", header: "Raised", sortable: true, minWidth: 80, render: (c) => <span className="whitespace-nowrap text-xs text-slate-500" title={new Date(c.raisedAt).toLocaleString("en-GB")}>{shortDate(c.raisedAt)}</span> },
      ...cfDefs.map<TableColumn<ClaimCase>>((d) => ({
        id: `cf:${d.key}`,
        header: d.label,
        sortable: true,
        defaultVisible: false,
        minWidth: 120,
        render: (c) => <span className="block max-w-[200px] truncate text-xs text-slate-600">{formatFieldValue(d, getFieldValue(c, d.key), currencyOf(c))}</span>,
      })),
    ],
    [stages, barStages, cfDefs],
  );

  const effSort = { id: f.sort || (f.view ? "sla" : "raised"), dir: (f.sort ? f.dir || "asc" : f.view ? "asc" : "desc") as "asc" | "desc" };
  const onSort = (colId: string) => patch({ sort: colId, dir: effSort.id === colId ? (effSort.dir === "asc" ? "desc" : "asc") : "asc" }, { replace: true });

  const askDef = ACTIONS.find((a) => a.key === "ask_clinic")!;
  const rowActions = (c: ClaimCase): TableRowAction<ClaimCase>[] => {
    const block = editBlock(persona, c);
    const acts: TableRowAction<ClaimCase>[] = [{ label: "View", icon: <Eye className="h-3.5 w-3.5" />, onClick: openClaim }];
    if (lead) acts.push({ label: "Reassign", icon: <UserPlus className="h-3.5 w-3.5" />, onClick: (r) => setAssignIds([r.id]) });
    const next = primaryAction(c, now);
    const def = next ? ACTIONS.find((a) => a.key === next.key) : undefined;
    if (next && def && next.key !== "ask_clinic") {
      const b = actionBlock(persona, c, next.key);
      acts.push({ label: def.label, icon: <Zap className="h-3.5 w-3.5" />, disabled: !!b, disabledReason: b ?? undefined, onClick: (r) => setRowDlg({ id: r.id, key: next.key, nonce: Date.now() }) });
    }
    acts.push({ label: "Add note", icon: <StickyNote className="h-3.5 w-3.5" />, disabled: !!block, disabledReason: block ?? undefined, onClick: (r) => setNoteIds([r.id]) });
    const askBlock = actionBlock(persona, c, "ask_clinic") ?? (askDef.stages.includes(c.stage) ? null : "The clinic cannot be asked at this stage");
    acts.push({ label: "Ask clinic", icon: <Send className="h-3.5 w-3.5" />, disabled: !!askBlock, disabledReason: askBlock ?? undefined, onClick: (r) => setRowDlg({ id: r.id, key: "ask_clinic", nonce: Date.now() }) });
    acts.push({
      label: "Move to stage",
      icon: <ArrowRightLeft className="h-3.5 w-3.5" />,
      disabled: !!block,
      disabledReason: block ?? undefined,
      onClick: () => undefined,
      children: stages.map((s) => ({ label: s.name, disabled: s.id === c.stage, hint: s.id === c.stage ? "Current stage" : undefined, onClick: () => attemptMove(c, s.id, "list") })),
    });
    acts.push({
      label: "Copy claim ID",
      icon: <Copy className="h-3.5 w-3.5" />,
      onClick: (r) => {
        navigator.clipboard?.writeText(r.id);
        toast("Claim ID copied to clipboard");
      },
    });
    return acts;
  };

  const selIds = () => [...selected].filter((x) => scoped.some((c) => c.id === x));
  const bulkActions: TableBulkAction[] = [
    ...(lead ? [{ label: "Assign", icon: <UserCheck className="h-3.5 w-3.5" />, onClick: () => setAssignIds(selIds()) }] : []),
    ...(!viewOnly ? [
      { label: "Move to stage", icon: <ArrowRightLeft className="h-3.5 w-3.5" />, onClick: () => setMoveIds(selIds()) },
      { label: "Ask clinic", icon: <Send className="h-3.5 w-3.5" />, onClick: () => setAskIds(selIds()) },
      { label: "Add note", icon: <StickyNote className="h-3.5 w-3.5" />, onClick: () => setNoteIds(selIds()) },
    ] : []),
    ...(mayExport ? [{ label: "Export selected CSV", icon: <Download className="h-3.5 w-3.5" />, onClick: () => exportCsv(scoped.filter((c) => selected.has(c.id)), "selected claims") }] : []),
  ];

  /* ---------- Top bar ---------- */
  const tags: (FilterTag & { clear: Partial<Filters> })[] = [];
  const names = (ids: string[], f2: (x: string) => string) => ids.map(f2);
  if (f.view) tags.push({ field: "view", label: "Queue", values: [QUEUES.find((q) => q.key === f.view)!.label], clear: { view: "" } });
  if (f.step) tags.push({ field: "step", label: "Step", values: [STEPS.find((s) => s.id === f.step)!.name], clear: { step: "" } });
  if (f.stage.length) tags.push({ field: "stage", label: "Stage", values: names(f.stage, stageLabel), clear: { stage: [] } });
  if (f.clinic.length) tags.push({ field: "clinic", label: "Clinic", values: names(f.clinic, (x) => clinicById(x).name), clear: { clinic: [] } });
  if (f.payer.length) tags.push({ field: "payer", label: "Payer", values: names(f.payer, (x) => payerById(x).name), clear: { payer: [] } });
  if (f.ball.length) tags.push({ field: "ball", label: "Ball", values: names(f.ball, (x) => BALL_LABEL[x as keyof typeof BALL_LABEL]), clear: { ball: [] } });
  if (f.who.length) tags.push({ field: "who", label: "Assignee", values: names(f.who, (x) => (x === "unassigned" ? "Unassigned" : x === me ? "Me" : staffById(x)?.name ?? x)), clear: { who: [] } });
  if (f.age) tags.push({ field: "age", label: "Age", values: [AGE_OPTIONS.find((o) => o.value === f.age)!.label], clear: { age: "" } });
  if (f.type) tags.push({ field: "type", label: "Type", values: [f.type], clear: { type: "" } });
  if (f.country) tags.push({ field: "country", label: "Country", values: [f.country], clear: { country: "" } });
  if (f.created) tags.push({ field: "created", label: "Created", values: [f.created === "custom" ? `${f.from || "…"} to ${f.to || "…"}` : CREATED_PRESETS.find((o) => o.value === f.created)!.label], clear: { created: "", from: "", to: "" } });
  if (f.min || f.max) tags.push({ field: "amount", label: "Amount", values: [`${f.min || "0"} – ${f.max || "any"}`], clear: { min: "", max: "" } });
  for (const [k, v] of Object.entries(f.cf)) if (v.length) tags.push({ field: `cf_${k}`, label: getFieldByKey(k)?.label ?? k, values: v, clear: { cf: Object.fromEntries(Object.entries(f.cf).filter(([x]) => x !== k)) } });

  const emptyMessage =
    scoped.length === 0
      ? onlyOwn
        ? "Nothing assigned to you yet. The team lead assigns cases."
        : "No claims yet. New claims appear here when a clinic raises them in MA."
      : "No claims found matching your filters.";

  const modeToggle = (
    <div className="inline-flex shrink-0 items-center rounded-lg border border-gray-200 bg-gray-100 p-0.5" role="group" aria-label="View mode">
      {(["list", "board"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => {
            setMode(m);
            sessionStorage.setItem(VIEW_MODE_KEY, m);
          }}
          className={clsx("cursor-pointer rounded-md px-3 py-1 text-xs transition-all", mode === m ? "bg-white font-semibold text-blue-600 shadow-2xs" : "font-medium text-gray-500 hover:text-gray-800")}
          aria-pressed={mode === m}
        >
          {m === "list" ? "List" : "Board"}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="w-full space-y-7 px-10 py-8 sm:px-12">
        <PageHeader
          title="Claims"
          subtitle={`Every claim across ${clinicId === "all" ? "your clinics" : clinicById(clinicId).name}, from intake to closed. Click a stage or queue to filter, click a segment in the Stage column to move a claim, click a row to open it.${onlyOwn ? " Showing only cases assigned to you." : ""}`}
          actions={
            mayExport ? (
              <Button variant="outline" size="sm" onClick={() => exportCsv(items, "claims")}>
                <Download className="h-3.5 w-3.5" /> Export
              </Button>
            ) : undefined
          }
        />

        <ChevronStageRibbon
          mode="filter"
          stages={barStages.map((s) => ({ ...s, count: stageCounts[s.id] ?? 0 }))}
          activeStageId={f.stage.length === 1 ? f.stage[0] : undefined}
          onStageClick={(s) => patch({ stage: f.stage.length === 1 && f.stage[0] === s.id ? [] : [String(s.id)], step: "" })}
        />

        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2" role="tablist" aria-label="Work queues">
            {presetInfo.map((ch) => (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={ch.active}
                onClick={() => (ch.active ? patch({ ...EMPTY_FILTERS, q: f.q }) : applyPreset(ch.patch))}
                title={ch.hint}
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
            onModeChange={(m) => patch({ scope: m === "all" ? "" : m })}
            searchQuery={f.q}
            onSearchChange={setSearch}
            searchPlaceholder="Search patient, claim #, policy, payer, ICD-10 or CPT code..."
            activeFilters={tags}
            onRemoveFilter={(i) => patch(tags[i].clear)}
            onClearAllFilters={clearAll}
            resultsCount={items.length}
            showSearchModal={filterOpen}
            onSearchModalToggle={setFilterOpen}
            customFilterModalContent={
              <FilterPanel
                filters={f}
                patch={(p) => patch(p)}
                onClear={clearAll}
                onClose={() => setFilterOpen(false)}
                presets={panelPresets}
                views={views}
                activeViewId={activeViewId}
                onApplyView={(v) => {
                  setParams(new URLSearchParams(v.query));
                  setSelected(new Set());
                }}
                onSaveView={(name) => {
                  persistViews([...views, { id: `v_${Date.now().toString(36)}`, name, query: writeParams(f).toString() }]);
                  toast(`View "${name}" saved ✓`);
                }}
                onRenameView={(vid, name) => {
                  persistViews(views.map((v) => (v.id === vid ? { ...v, name } : v)));
                  toast("View renamed ✓");
                }}
                onDeleteView={(vid) => {
                  persistViews(views.filter((v) => v.id !== vid));
                  toast("View deleted");
                }}
                resultsCount={items.length}
                showClinic={clinicId === "all"}
                onlyOwn={onlyOwn}
                me={me}
                customFields={filterableFields()}
              />
            }
            secondaryActions={modeToggle}
            primaryAction={mayAdd ? { label: "New claim", onClick: () => setNewOpen(true) } : undefined}
          />

          {mode === "list" ? (
            <TableComponent<ClaimCase>
              className="border-t-0"
              data={items}
              columns={columns}
              getRowId={(c) => c.id}
              onRowClick={openClaim}
              rowClassName={(c) => (c.id === id ? "bg-[#E8F0FE]" : "")}
              rowActions={rowActions}
              enableSelection={bulkActions.length > 0}
              selectedIds={selected}
              onSelectionChange={(s) => setSelected(new Set(Array.from(s).map(String)))}
              bulkActions={bulkActions}
              emptyMessage={emptyMessage}
              sort={effSort}
              onSortChange={onSort}
              columnStorageKey="rcm_ma_cols_v1"
            />
          ) : items.length === 0 ? (
            <div className="border border-t-0 border-gray-200 bg-white py-12 text-center text-xs text-gray-500">{emptyMessage}</div>
          ) : (
            <ClaimBoard items={items} now={now} openId={id} blockOf={(c) => editBlock(persona, c)} onOpen={openClaim} onMove={(c, s) => attemptMove(c, s, "board")} />
          )}
          {items.length === 0 && filtered && scoped.length > 0 && (
            <div className="flex justify-center border border-t-0 border-gray-200 bg-white pb-4">
              <Button variant="outline" size="sm" onClick={clearAll}>Clear filters</Button>
            </div>
          )}
        </div>

        <ClaimDrawer id={id} onClose={closeDrawer} />

        <NewClaimDrawer
          isOpen={newOpen}
          onClose={() => setNewOpen(false)}
          clinicId={clinicId}
          actor={actor}
          onCreated={(c) => {
            setNewOpen(false);
            openClaim(c);
          }}
        />

        <RequiredFieldsModal
          isOpen={!!req}
          claim={reqClaim}
          stageName={req ? stageLabel(req.stage) : ""}
          missing={req?.missing ?? []}
          mode={req?.mode}
          onClose={() => setReq(null)}
          onConfirm={confirmReq}
        />

        <AssignModal key={assignIds.join(",")} ids={assignIds} actor={actor} onClose={() => setAssignIds([])} onDone={() => (setAssignIds([]), setSelected(new Set()))} />
        <MoveStageModal key={`m${moveIds.join(",")}`} ids={moveIds} persona={persona} actor={actor} onClose={() => setMoveIds([])} onResult={(s) => (setMoveIds([]), setSelected(new Set()), setMoveResult(s))} />
        <MoveResultModal summary={moveResult} onClose={() => setMoveResult(null)} onOpen={(cid) => (setMoveResult(null), openById(cid))} />
        <AskClinicModal key={`a${askIds.join(",")}`} ids={askIds} persona={persona} actor={actor} onClose={() => setAskIds([])} onDone={() => (setAskIds([]), setSelected(new Set()))} />
        <AddNoteModal key={`n${noteIds.join(",")}`} ids={noteIds} persona={persona} actor={actor} onClose={() => setNoteIds([])} onDone={() => (setNoteIds([]), setSelected(new Set()))} />

        {rowDlg && rowDlgCase && <ActionDialog key={rowDlg.nonce} c={rowDlgCase} action={rowDlg.key} onClose={() => setRowDlg({ ...rowDlg, key: null })} onConfirm={confirmRow} />}
      </div>
    </div>
  );
}
