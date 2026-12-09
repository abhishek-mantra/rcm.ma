import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronUp, Send, X, Zap } from "lucide-react";
import clsx from "clsx";
import { Badge, Button, CHEVRON_PALETTE, ChevronStageRibbon, DrawerShell, DrawerTabs, EntityAvatar, type ChevronStage } from "../../kit";
import { useApp } from "../../context";
import { useNow } from "../../lib/useNow";
import { moveStage, removeDocument, runAction, useCase } from "../../data/store";
import type { MissingField } from "../../data/claimFields";
import { stageLabel, usePipeline } from "../../data/pipeline";
import { canDo, isViewOnly } from "../../data/permissions";
import { ACTIONS, blockedReason, type ActionKey } from "../../data/actions";
import { clinicById, payerById } from "../../data/refdata";
import type { BridgeDoc, ClaimCase } from "../../data/types";
import { currencyOf, fmtMoney } from "../../lib/format";
import { BallChip, EmptyState, SlaChip, toast } from "../ui";
import ActionDialog, { actionToast } from "../ActionDialog";
import { DocViewer } from "../Documents";
import DetailsTab from "./DetailsTab";
import HistoryTab from "./HistoryTab";
import ActivityPanel from "./ActivityPanel";
import StageGateModal from "./StageGateModal";
import { ChecklistTab, CodesBillTab, CommsTab, DocumentsTab, type TabCtx } from "./Tabs";
import { actorName, canSimulateUpload, onSaved, readActivityCollapsed, simulateUpload, useCaseAccess, writeActivityCollapsed } from "./shared";

const TAB_IDS = ["overview", "history", "documents", "checklist", "codes", "comms"] as const;
type TabId = (typeof TAB_IDS)[number];

export interface ClaimDrawerProps {
  /** Claim id from the URL (/claims/:id). Drawer is closed when undefined. */
  id: string | undefined;
  onClose: () => void;
}

/**
 * The claim drawer (MA ProcessDetailDrawer): 68vw, interactive pipeline ribbon with required-field gating,
 * tabs Overview / History / Documents / Checklist / Codes & bill / Payer comms, collapsible Activity panel,
 * inline autosave, footer with next best action + All actions. Mount once on the Claims page.
 */
export default function ClaimDrawer({ id, onClose }: ClaimDrawerProps) {
  const c = useCase(id);
  if (!id) return null;
  if (!c) {
    return (
      <DrawerShell isOpen onClose={onClose} size="lg" title="Claim not found" subtitle={id}>
        <EmptyState title="We couldn't find that claim" hint={`There is no case with the id ${id}. It may have been removed or the link is out of date.`} action={<Button variant="primary" size="sm" onClick={onClose}>Back to claims</Button>} />
      </DrawerShell>
    );
  }
  return <DrawerBody key={c.id} c={c} onClose={onClose} />;
}

function SavedCue() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let t: number | undefined;
    const off = onSaved(() => {
      setOn(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setOn(false), 2000);
    });
    return () => { off(); window.clearTimeout(t); };
  }, []);
  if (!on) return null;
  return (
    <div className="animate-in pointer-events-none fixed bottom-5 right-5 z-[100001] rounded-xl border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs font-semibold text-emerald-700 shadow-lg">Saved ✓</div>
  );
}

function DrawerBody({ c, onClose }: { c: ClaimCase; onClose: () => void }) {
  const { persona } = useApp();
  const now = useNow();
  const actor = actorName(persona);
  const access = useCaseAccess(c, persona, now);
  const stages = usePipeline();
  const [tab, setTab] = useState<TabId>("overview");
  const [dlg, setDlg] = useState<{ key: ActionKey | null; nonce: number; preset?: Record<string, string> } | null>(null);
  const [preview, setPreview] = useState<BridgeDoc | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [gate, setGate] = useState<{ target: string; missing: MissingField[] } | null>(null);
  const [actCollapsed, setActCollapsed] = useState(readActivityCollapsed);
  const menuRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef(false);
  const onOverlay = useCallback((o: boolean) => { overlayRef.current = o; }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const h = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [menuOpen]);

  const cur = currencyOf(c);
  const payer = payerById(c.payerId);
  const clinic = clinicById(c.clinicId);
  const closed = c.stage === "closed";
  const { next, nextWhy } = access;
  const nextDef = next ? ACTIONS.find((a) => a.key === next.key) : undefined;
  const viewOnly = isViewOnly(persona);
  const canMove = !viewOnly && canDo(persona, "claims", "update") && access.canEditCase;
  const moveWhy = viewOnly ? "View only access" : !canDo(persona, "claims", "update") ? "Your role cannot move claims" : !access.canEditCase ? (access.ownerName ? `Assigned to ${access.ownerName}` : "Not assigned yet. The team lead assigns cases") : null;

  const openAction = (key: ActionKey, preset?: Record<string, string>) => {
    setMenuOpen(false);
    setDlg({ key, nonce: Date.now(), preset });
  };
  const confirm = (payload: Record<string, string>) => {
    if (!dlg?.key) return;
    const t = actionToast(c, dlg.key, payload);
    runAction(c.id, dlg.key, payload, actor);
    toast(t.text, t.kind);
    setDlg({ ...dlg, key: null });
  };

  /** Ribbon click: the one stage-move path, with required-field interception. */
  const tryMove = (target: string) => {
    if (target === c.stage) return;
    if (!canMove) return void toast(moveWhy ?? "You cannot move this claim", "info");
    const r = moveStage(c.id, target, { actor, cause: "manual" });
    if (r.ok) toast(`Stage moved to ${stageLabel(target)} ✓`);
    else if (r.error === "missing_required" && r.missing) setGate({ target, missing: r.missing });
    else toast(r.message, "error");
  };
  const saveAndMove = (values: Record<string, unknown>): string | null => {
    if (!gate) return null;
    const r = moveStage(c.id, gate.target, { actor, cause: "manual", values });
    if (r.ok) {
      toast(`Stage moved to ${stageLabel(gate.target)} with required fields saved ✓`);
      setGate(null);
      return null;
    }
    if (r.error === "missing_required" && r.missing) setGate({ target: gate.target, missing: r.missing });
    return r.message;
  };

  const guardedClose = useCallback(() => {
    if (dlg?.key || preview || gate || overlayRef.current) return;
    if (document.querySelectorAll('[role="dialog"]').length > 1) return;
    onClose();
  }, [dlg, preview, gate, onClose]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && guardedClose();
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener("keydown", onKey); };
  }, [guardedClose]);

  const ribbon = useMemo<ChevronStage[]>(
    () => stages.map((s, i) => ({ id: s.id, name: s.name, color: s.color || CHEVRON_PALETTE[i % CHEVRON_PALETTE.length], stageCategory: s.stageCategory, systemCategory: s.systemCategory ?? undefined })),
    [stages],
  );

  const ctx: TabCtx = {
    c, openAction, roleWhy: access.roleWhy, askWhy: access.askWhy, receiveWhy: access.receiveWhy, setPreview,
    onRemoveDoc: (d, reason) => {
      removeDocument(c.id, d.id, reason, actor);
      toast(`${d.name} removed`, "info");
    },
  };

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "history", label: "History" },
    { id: "documents", label: "Documents", count: c.documents.length },
    { id: "checklist", label: "Checklist" },
    { id: "codes", label: "Codes & bill" },
    { id: "comms", label: "Payer comms", count: c.events.filter((e) => e.payerComm).length },
  ];

  const toggleActivity = () => {
    const v = !actCollapsed;
    setActCollapsed(v);
    writeActivityCollapsed(v);
  };

  const content = (
    <div className="fixed inset-0 flex justify-end overflow-hidden" style={{ zIndex: 600 }}>
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={guardedClose} />
      <div
        role="dialog"
        aria-label={`Claim ${c.id}`}
        className="relative z-50 flex h-full flex-col overflow-visible border-l border-slate-200/80 bg-[#F8FAFC] shadow-2xl"
        style={{ width: "68vw", minWidth: 780, maxWidth: 1150, fontFamily: "DM Sans, sans-serif", animation: "slide-in-right 280ms cubic-bezier(.16,1,.3,1)" }}
      >
        <button type="button" onClick={onClose} title="Close (Esc)" aria-label="Close drawer" className="absolute -left-10 top-4 z-50 flex h-10 w-10 cursor-pointer items-center justify-center rounded-l-full bg-[#1E293B] text-white shadow-lg hover:bg-slate-900">
          <X className="h-4 w-4" />
        </button>

        <div className="flex shrink-0 items-center justify-between gap-3 bg-[#FCFCFD] px-6 pb-3 pt-5">
          <div className="flex min-w-0 items-center gap-3">
            <EntityAvatar label={c.patient} />
            <div className="min-w-0">
              <h2 className="flex items-baseline gap-2 truncate text-base font-bold text-slate-900" style={{ fontFamily: "Outfit, sans-serif" }}>
                {c.patient}
                <span className="font-mono text-[11px] font-medium text-slate-400">CLM · {c.id}</span>
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>{c.service} · {clinic.name} · {payer.name}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Badge tone={closed ? "green" : c.stage === "rejected" ? "red" : "navy"}>{stageLabel(c.stage)}</Badge>
              <BallChip ball={c.ball} />
              {!closed && <SlaChip dueAt={c.dueAt} now={now} followUp={c.stage === "with_payer"} />}
              {c.hadQuery && <Badge tone="amber">Had a query</Badge>}
            </div>
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>Claimed</div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1E293B]">{fmtMoney(c.amount, cur)}</div>
            </div>
          </div>
        </div>

        <div className="shrink-0 bg-[#FCFCFD] px-6 py-2" title={moveWhy ?? "Click a stage to move this claim"}>
          <ChevronStageRibbon mode="progress" stages={ribbon} activeStageId={c.stage} onStageClick={(s) => tryMove(String(s.id))} />
        </div>

        <div className="shrink-0 border-b border-slate-100 bg-[#FCFCFD] px-6">
          <DrawerTabs tabs={tabs} active={tab} onChange={(t) => setTab(t as TabId)} />
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="scrollbar-thin-clean min-w-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden p-5">
            {access.viewOnly && (
              <div className="rounded-xl border border-[#E2E8F0] bg-slate-100 px-4 py-2.5 text-xs text-slate-600">
                You're viewing this case. {access.ownerName ? `It is assigned to ${access.ownerName}.` : "It is not assigned yet. The team lead assigns cases."}
              </div>
            )}
            {c.note && <div className="rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800">{c.note}</div>}

            {tab === "overview" && <DetailsTab c={c} persona={persona} canEditCase={access.canEditCase} lead={access.lead} onOverlay={onOverlay} cols={2} />}
            {tab === "history" && <HistoryTab c={c} canUndo={canMove} why={moveWhy} />}
            {tab === "documents" && <DocumentsTab {...ctx} />}
            {tab === "checklist" && <ChecklistTab {...ctx} />}
            {tab === "codes" && <CodesBillTab c={c} />}
            {tab === "comms" && <CommsTab c={c} />}
          </div>
          {tab === "overview" && (
            <ActivityPanel caseId={c.id} author={actor} collapsed={actCollapsed} onToggle={toggleActivity} canPost={!viewOnly} why="View only access" now={now} />
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-gray-200 bg-gray-50 p-4">
          <div className="min-w-0 pr-4 text-xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#1456f0]" style={{ fontFamily: "Outfit, sans-serif" }}>Next best action</div>
            <div className="truncate text-slate-700" title={next?.why}>{next ? next.why : "This case is closed. Nothing left to do."}</div>
            {nextWhy && <div className="truncate text-amber-700" title={nextWhy}>{nextWhy}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="relative" ref={menuRef}>
              <Button variant="outline" size="md" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
                All actions <ChevronUp className={clsx("h-3.5 w-3.5 transition-transform", !menuOpen && "rotate-180")} />
              </Button>
              {menuOpen && (
                <div className="animate-in absolute bottom-full right-0 z-50 mb-2 max-h-[62vh] w-[340px] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl">
                  <p className="px-2.5 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>Only steps valid at this stage are enabled</p>
                  {ACTIONS.map((a) => {
                    const why = blockedReason(c, a) ?? access.roleWhy(a.key);
                    return (
                      <button key={a.key} type="button" disabled={!!why} title={why ?? a.hint} onClick={() => openAction(a.key)}
                        className="flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-[#1E293B]">{a.label}</span>
                          <span className="block truncate text-[11px] text-slate-400">{why ?? a.hint}</span>
                        </span>
                        {a.automation && !why && (
                          <span title={a.automation} className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-[#1456f0]"><Zap className="h-3 w-3" /> Auto soon</span>
                        )}
                      </button>
                    );
                  })}
                  <div className="my-1 border-t border-slate-100" />
                  <button type="button" disabled={!canSimulateUpload(c) || !!access.receiveWhy} title={access.receiveWhy ?? "Demo stand-in for the clinic uploading in MA"}
                    onClick={() => { setMenuOpen(false); simulateUpload(c); }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
                    <Send className="h-3.5 w-3.5" /> Simulate clinic upload (demo)
                  </button>
                </div>
              )}
            </div>
            {next && nextDef && (
              <Button variant="primary" size="md" disabled={!!nextWhy} title={nextWhy ?? next.why} onClick={() => openAction(next.key)}>{nextDef.label}</Button>
            )}
          </div>
        </div>

        <DocViewer doc={preview} onClose={() => setPreview(null)} />
        {dlg && <ActionDialog key={dlg.nonce} c={c} preset={dlg.preset} action={dlg.key} onClose={() => setDlg({ ...dlg, key: null })} onConfirm={confirm} />}
        {gate && <StageGateModal target={gate.target} missing={gate.missing} onClose={() => setGate(null)} onSave={saveAndMove} />}
      </div>
      <SavedCue />
    </div>
  );
  return createPortal(content, document.body);
}
