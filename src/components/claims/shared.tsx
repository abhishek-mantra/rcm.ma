import { useMemo } from "react";
import { CHEVRON_PALETTE, type ChevronStage } from "../../kit";
import type { Persona } from "../../data/refdata";
import { staffById } from "../../data/refdata";
import type { BridgeDoc, ChecklistItem, ClaimCase, DocKind } from "../../data/types";
import { ACTIONS, blockedReason, primaryAction, type ActionKey } from "../../data/actions";
import { actionBlock, canAssign, ownsCase } from "../../data/permissions";
import { docKindOf, missingDocItems } from "../../data/checklist";
import { sampleDoc } from "../../data/documents";
import { receiveDocument, runAction } from "../../data/store";
import { toast } from "../ui";

/** The seven pipeline steps shown on the ribbon (filter) and in each claim's own ribbon (progress). */
export const STEPS = [
  { id: "intake", name: "Intake" },
  { id: "verify", name: "Verify" },
  { id: "preauth", name: "Pre-auth" },
  { id: "ready", name: "Ready" },
  { id: "payer", name: "With payer" },
  { id: "settlement", name: "Settlement" },
  { id: "closed", name: "Closed" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

/** Which ribbon step a case is on. */
export function stepOf(c: ClaimCase): number {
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
    default: return 3; // custom pipeline stage: shown with the pre-submission step
  }
}
export const stepIdOf = (c: ClaimCase): StepId => STEPS[stepOf(c)].id;

/** Ribbon stages, optionally with counts per step id. */
export const ribbonStages = (counts?: Record<string, number>): ChevronStage[] =>
  STEPS.map((s, i) => ({ id: s.id, name: s.name, color: CHEVRON_PALETTE[i % CHEVRON_PALETTE.length], ...(counts ? { count: counts[s.id] ?? 0 } : {}) }));

export const fmtWhen = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const fmtDay = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Roles that only see cases assigned to them (executives, TPA coordinators). */
export const seesOnlyOwn = (p: Persona) => p.id === "exec" || p.id === "tpa";

/** Cases the viewer may see on the Claims page: the clinic in the switcher, and for exec / TPA only their assigned cases. */
export const scopeCases = (all: ClaimCase[], clinicId: string, p: Persona) =>
  all.filter((c) => (clinicId === "all" || c.clinicId === clinicId) && (!seesOnlyOwn(p) || c.assignedTo === p.userId));

export const actorName = (p: Persona) => staffById(p.userId)?.name ?? p.label;

/** Checklist items that unlock a specific action instead of a simple "received". */
export const CHECK_ACTION: Record<string, ActionKey> = { elig: "verify", preauth: "preauth" };

export const PRE_SUBMIT = ["new", "to_verify", "preauth", "waiting_clinic", "ready_to_submit"];

/** What the viewer may do on one case (the rules the old Workbench applied). */
export function useCaseAccess(c: ClaimCase, persona: Persona, now: number) {
  return useMemo(() => {
    const lead = canAssign(persona);
    const ownerName = c.assignedTo ? staffById(c.assignedTo)?.name ?? "someone else" : null;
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
    /** The demo upload follows case ownership for exec/tpa. */
    const receiveWhy: string | null =
      lead || persona.id === "am" ? null : !c.assignedTo ? "Not assigned yet. The team lead assigns cases" : !ownsCase(persona, c) ? `Assigned to ${ownerName}` : null;
    const next = primaryAction(c, now);
    const viewOnly = cantAct && !lead;
    return { lead, ownerName, roleWhy, stickyWhy, askWhy, receiveWhy, next, nextWhy: next ? stickyWhy(next.key) : null, viewOnly, canEditCase: lead || ownsCase(persona, c) };
  }, [c, persona, now]);
}

/** Demo stand-in for the clinic uploading in MA: the next thing missing. */
export function pendingUpload(c: ClaimCase): { label: string; kind: DocKind } | null {
  if (!PRE_SUBMIT.includes(c.stage)) return null;
  const missing = missingDocItems(c.checklist);
  const asked = (c.asks ?? []).find((a) => !a.resolved && a.docKind && missing.some((i) => docKindOf(i) === a.docKind));
  const item: ChecklistItem | undefined = (asked && missing.find((i) => docKindOf(i) === asked.docKind)) || missing[0];
  return item ? { label: item.label, kind: docKindOf(item) ?? "other" } : null;
}
export const canSimulateUpload = (c: ClaimCase) => PRE_SUBMIT.includes(c.stage) && (!!pendingUpload(c) || c.ball === "clinic");

export function simulateUpload(c: ClaimCase) {
  const p = pendingUpload(c);
  if (p) {
    const at = Date.now();
    const doc: BridgeDoc = sampleDoc(c, p.kind, at, `${c.id}-sim-${p.kind}-${at}`);
    const ask = (c.asks ?? []).find((a) => !a.resolved && a.docKind === p.kind);
    receiveDocument(c.id, doc, ask?.id);
    toast(`Clinic uploaded ${doc.name}`);
  } else {
    runAction(c.id, "simulate_clinic", {}, "Clinic");
    toast("Clinic responded in MA. Documents received");
  }
}

export const KIND_DOT: Record<string, string> = {
  clinic: "bg-amber-500",
  team: "bg-[#1456f0]",
  payer: "bg-violet-500",
  system: "bg-slate-300",
};

/* ---------- Drawer helpers (autosave cue, relative time, pipeline ribbon) ---------- */

/** Tiny pub/sub behind the "Saved ✓" cue (2 s), so any field can flash it without prop drilling. */
const savedSubs = new Set<() => void>();
export const flashSaved = () => savedSubs.forEach((f) => f());
export const onSaved = (f: () => void) => {
  savedSubs.add(f);
  return () => {
    savedSubs.delete(f);
  };
};

export function relTime(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return fmtDay(at);
}

/** Collapsible-activity preference, persisted per browser. */
export const ACTIVITY_KEY = "rcm_ma_activity_collapsed_v1";
export const readActivityCollapsed = () => {
  try {
    return localStorage.getItem(ACTIVITY_KEY) === "1";
  } catch {
    return false;
  }
};
export const writeActivityCollapsed = (v: boolean) => {
  try {
    localStorage.setItem(ACTIVITY_KEY, v ? "1" : "0");
  } catch {
    /* ignore */
  }
};
