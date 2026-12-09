import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronUp, Send, Zap } from "lucide-react";
import clsx from "clsx";
import { Badge, Button, ChevronStageRibbon, DrawerShell, DrawerTabs, EntityAvatar } from "../../kit";
import { useApp } from "../../context";
import { useNow } from "../../lib/useNow";
import { removeDocument, runAction, useCase } from "../../data/store";
import { ACTIONS, blockedReason, type ActionKey } from "../../data/actions";
import { STAGE_LABEL } from "../../data/queues";
import { clinicById, payerById } from "../../data/refdata";
import type { BridgeDoc, ClaimCase } from "../../data/types";
import { useCustomValues } from "../../data/customFields";
import { currencyOf, fmtMoney } from "../../lib/format";
import { BallChip, EmptyState, SlaChip, toast } from "../ui";
import ActionDialog, { actionToast } from "../ActionDialog";
import { DocViewer } from "../Documents";
import DetailsTab from "./DetailsTab";
import { ChecklistTab, CodesBillTab, CommsTab, DocumentsTab, TimelineTab, type TabCtx } from "./Tabs";
import { actorName, canSimulateUpload, ribbonStages, simulateUpload, stepIdOf, useCaseAccess } from "./shared";

const TAB_IDS = ["details", "documents", "checklist", "codes", "comms", "timeline"] as const;
type TabId = (typeof TAB_IDS)[number];

export interface ClaimDrawerProps {
  /** Claim id from the URL (/claims/:id). Drawer is closed when undefined. */
  id: string | undefined;
  onClose: () => void;
}

/**
 * The claim drawer (MA ProcessDetailDrawer look): header, the claim's own stage ribbon, tabs
 * (Details, Documents, Checklist, Codes & bill, Payer comms, Timeline) and a footer with the next best action
 * plus an "All actions" menu. Mount once on the Claims page; it opens when `id` is set.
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

function DrawerBody({ c, onClose }: { c: ClaimCase; onClose: () => void }) {
  const { persona } = useApp();
  const now = useNow();
  const actor = actorName(persona);
  const access = useCaseAccess(c, persona, now);
  const values = useCustomValues(c.id);
  const [tab, setTab] = useState<TabId>("details");
  const [dlg, setDlg] = useState<{ key: ActionKey | null; nonce: number; preset?: Record<string, string> } | null>(null);
  const [preview, setPreview] = useState<BridgeDoc | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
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
  const amount = c.amount;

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

  // Esc / overlay closes the drawer, but not while a dialog on top of it is open (the dialog handles Esc itself).
  const guardedClose = () => {
    if (dlg?.key || preview || overlayRef.current) return;
    onClose();
  };

  const ctx: TabCtx = {
    c,
    openAction,
    roleWhy: access.roleWhy,
    askWhy: access.askWhy,
    receiveWhy: access.receiveWhy,
    setPreview,
    onRemoveDoc: (d, reason) => {
      removeDocument(c.id, d.id, reason, actor);
      toast(`${d.name} removed`, "info");
    },
  };

  const tabs = [
    { id: "details", label: "Details" },
    { id: "documents", label: "Documents", count: c.documents.length },
    { id: "checklist", label: "Checklist" },
    { id: "codes", label: "Codes & bill" },
    { id: "comms", label: "Payer comms", count: c.events.filter((e) => e.payerComm).length },
    { id: "timeline", label: "Timeline", count: c.events.length },
  ];

  return (
    <DrawerShell
      isOpen
      onClose={guardedClose}
      size="xl"
      avatar={<EntityAvatar label={c.patient} />}
      title={
        <span className="flex items-baseline gap-2">
          {c.patient}
          <span className="font-mono text-[11px] font-medium text-slate-400">{c.id}</span>
        </span>
      }
      subtitle={`${c.service} · ${clinic.name} · ${payer.name}`}
      headerRight={
        <div className="text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>Claimed</div>
          <div className="font-mono text-sm font-bold text-[#1E293B] tabular-nums">{fmtMoney(amount, cur)}</div>
        </div>
      }
      ribbon={
        <div className="space-y-2 pb-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={closed ? "green" : c.stage === "rejected" ? "red" : "navy"}>{STAGE_LABEL[c.stage]}</Badge>
            <BallChip ball={c.ball} />
            {!closed && <SlaChip dueAt={c.dueAt} now={now} followUp={c.stage === "with_payer"} />}
            {c.hadQuery && <Badge tone="amber">Had a query</Badge>}
          </div>
          <ChevronStageRibbon mode="progress" stages={ribbonStages()} activeStageId={stepIdOf(c)} />
        </div>
      }
      tabs={<DrawerTabs tabs={tabs} active={tab} onChange={(t) => setTab(t as TabId)} />}
      footer={
        <>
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
                <div className="absolute bottom-full right-0 z-50 mb-2 max-h-[62vh] w-[340px] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl animate-in">
                  <p className="px-2.5 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400" style={{ fontFamily: "Outfit, sans-serif" }}>Only steps valid at this stage are enabled</p>
                  {ACTIONS.map((a) => {
                    const why = blockedReason(c, a) ?? access.roleWhy(a.key);
                    return (
                      <button
                        key={a.key}
                        type="button"
                        disabled={!!why}
                        title={why ?? a.hint}
                        onClick={() => openAction(a.key)}
                        className="flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-[#1E293B]">{a.label}</span>
                          <span className="block truncate text-[11px] text-slate-400">{why ?? a.hint}</span>
                        </span>
                        {a.automation && !why && (
                          <span title={a.automation} className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-[#1456f0]">
                            <Zap className="h-3 w-3" /> Auto soon
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    disabled={!canSimulateUpload(c) || !!access.receiveWhy}
                    title={access.receiveWhy ?? "Demo stand-in for the clinic uploading in MA"}
                    onClick={() => {
                      setMenuOpen(false);
                      simulateUpload(c);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                  >
                    <Send className="h-3.5 w-3.5" /> Simulate clinic upload (demo)
                  </button>
                </div>
              )}
            </div>
            {next && nextDef && (
              <Button variant="primary" size="md" disabled={!!nextWhy} title={nextWhy ?? next.why} onClick={() => openAction(next.key)}>
                {nextDef.label}
              </Button>
            )}
          </div>
        </>
      }
    >
      {access.viewOnly && (
        <div className="rounded-xl border border-[#E2E8F0] bg-slate-100 px-4 py-2.5 text-xs text-slate-600">
          You're viewing this case. {access.ownerName ? `It is assigned to ${access.ownerName}.` : "It is not assigned yet. The team lead assigns cases."}
        </div>
      )}
      {c.note && <div className="rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800">{c.note}</div>}

      {tab === "details" && <DetailsTab c={c} persona={persona} canEditCase={access.canEditCase} lead={access.lead} onOverlay={onOverlay} />}
      {tab === "documents" && <DocumentsTab {...ctx} />}
      {tab === "checklist" && <ChecklistTab {...ctx} />}
      {tab === "codes" && <CodesBillTab c={c} />}
      {tab === "comms" && <CommsTab c={c} />}
      {tab === "timeline" && <TimelineTab c={c} />}

      <DocViewer doc={preview} onClose={() => setPreview(null)} />
      {dlg && <ActionDialog key={dlg.nonce} c={c} preset={dlg.preset} action={dlg.key} onClose={() => setDlg({ ...dlg, key: null })} onConfirm={confirm} />}
    </DrawerShell>
  );
}
