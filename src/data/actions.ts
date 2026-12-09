import type { BridgeDoc, CaseEvent, ChecklistItem, ClaimCase, Decision, DocKind, StageKey } from "./types";
import { stageBall, stageById } from "./pipeline";
import { payerById } from "./refdata";
import { DOC_KIND_LABEL, KIND_HINTS, docKindOf, itemDone, itemForKind, keyOf, kindOfLabel, labelForKind, readinessOf } from "./checklist";
import { docFor } from "./documents";
import { getSettings } from "./settings";
import { ageDays, currencyOf, fmtMoney } from "../lib/format";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type ActionKey =
  | "accept"
  | "verify"
  | "preauth"
  | "ask_clinic"
  | "build_pack"
  | "submit"
  | "log_query"
  | "reply_query"
  | "log_decision"
  | "appeal"
  | "write_off"
  | "log_payment"
  | "close_balance"
  | "simulate_clinic";

/** Form values from the action dialog. */
export type Payload = Record<string, string>;

export interface ActionDef {
  key: ActionKey;
  label: string;
  /** Stages in which the action can be taken. */
  stages: StageKey[];
  hint: string;
  /** What this manual step becomes later; shown as "Auto soon". */
  automation?: string;
}

const PRE_SUBMIT: StageKey[] = ["new", "to_verify", "preauth", "waiting_clinic", "ready_to_submit"];

export const ACTIONS: ActionDef[] = [
  { key: "accept", label: "Confirm file received", stages: ["new"], hint: "Check the file arrived complete; it then moves to the right queue", automation: "Auto readiness check" },
  { key: "verify", label: "Verify eligibility", stages: ["to_verify"], hint: "Check the policy on the payer portal or by phone and log the result", automation: "Eligibility API, nightly" },
  { key: "preauth", label: "Request pre-auth", stages: ["preauth"], hint: "Raise pre-auth with the payer and log the reference and approved amount", automation: "Pre-auth via API / NHCX" },
  { key: "ask_clinic", label: "Ask clinic", stages: [...PRE_SUBMIT, "payer_query"], hint: "Send a templated request; it appears as a task in MA", automation: "Auto-chase clinic" },
  { key: "build_pack", label: "Build claim pack", stages: ["ready_to_submit"], hint: "Compile the documents the payer's checklist asks for", automation: "Pack built automatically" },
  { key: "submit", label: "Mark submitted", stages: ["ready_to_submit"], hint: "Log how and where you submitted, with the reference", automation: "Clearinghouse / NHCX" },
  { key: "log_query", label: "Log payer query", stages: ["with_payer"], hint: "Record what the payer asked and who answers", automation: "Status lookup" },
  { key: "reply_query", label: "Reply to payer", stages: ["payer_query"], hint: "Record your answer and send the case back to the payer", automation: "AI drafts the reply" },
  { key: "log_decision", label: "Log payer decision", stages: ["with_payer", "payer_query"], hint: "Approved, part-approved or rejected, with amounts and reasons", automation: "Remittance parsing" },
  { key: "appeal", label: "Raise appeal", stages: ["rejected"], hint: "Contest the rejection with a reason and evidence", automation: "AI drafts the appeal" },
  { key: "write_off", label: "Write off", stages: ["rejected"], hint: "Close the case without payment, with a reason" },
  { key: "log_payment", label: "Log payment received", stages: ["settlement"], hint: "Record the money received from the payer", automation: "Auto-posting" },
  { key: "close_balance", label: "Mark balance collected", stages: ["patient_balance"], hint: "Record that the patient has paid their share and close", automation: "Auto statements" },
];

export const actionDef = (k: ActionKey) => ACTIONS.find((a) => a.key === k)!;

/** What to do next, and why, for a case in its current state. */
export function primaryAction(c: ClaimCase, now: number): { key: ActionKey; why: string } | null {
  switch (c.stage) {
    case "new":
      return { key: "accept", why: "The clinic raised this claim. Check the file, then it moves on." };
    case "to_verify":
      return { key: "verify", why: "Eligibility is not verified yet." };
    case "preauth":
      return { key: "preauth", why: "Cashless: the insurer should decide within 1 hour." };
    case "waiting_clinic":
      return { key: "ask_clinic", why: "Waiting on the clinic. Send a reminder if it has gone quiet." };
    case "ready_to_submit":
      return c.packBuilt
        ? { key: "submit", why: "Pack is built. Submit to the payer and log the reference." }
        : { key: "build_pack", why: "Everything is in. Build the claim pack, then submit." };
    case "with_payer": {
      const due = c.dueAt !== null && c.dueAt <= now;
      return { key: "log_decision", why: due ? "Past the payer's usual turnaround. Chase them, then log the outcome." : "With the payer. Log their decision when it arrives." };
    }
    case "payer_query":
      return { key: "reply_query", why: "The payer is waiting on our answer." };
    case "rejected":
      return { key: "appeal", why: "Worth contesting? Raise an appeal or write it off." };
    case "settlement":
      return { key: "log_payment", why: "Decision is logged. Record the payment when it lands." };
    case "patient_balance":
      return { key: "close_balance", why: "Collect the patient's share, then close." };
    default:
      return null;
  }
}

/** Why an action cannot be taken right now, or null if it can. */
export function blockedReason(c: ClaimCase, a: ActionDef): string | null {
  if (!a.stages.includes(c.stage)) return "Not available at this stage";
  if (a.key === "submit" && !c.packBuilt) return "Build the claim pack first";
  return null;
}

/* ---------- Applying an action ---------- */

type ClinicAskKind = DocKind;

const num = (s?: string) => Number((s ?? "").replace(/,/g, "")) || 0;

/** Deadline for a stage. Hours come from Settings; with the payer it is the payer's usual turnaround. */
function dueFor(stage: StageKey, now: number, tatDays: number): number | null {
  if (stage === "with_payer") return now + tatDays * DAY;
  const hours = getSettings().slaHours[stage] ?? stageById(stage)?.slaHours;
  return hours === undefined ? null : now + hours * HOUR;
}

/** Put a case in a stage: sets stage, ball (from the pipeline) and the deadline (Settings SLA, or the payer TAT while with the payer). Used by actions and by store.moveStage. */
export function moveTo(c: ClaimCase, stage: StageKey, now: number, dueAt?: number | null): ClaimCase {
  return {
    ...c,
    stage,
    ball: stageBall(stage),
    dueAt: dueAt === undefined ? dueFor(stage, now, payerById(c.payerId).tatDays) : dueAt,
  };
}

/** The pre-submission stage a case belongs in, given what is still missing. */
function settleStage(c: ClaimCase): StageKey {
  // An item the case's profile does not have (e.g. pre-auth on a reimbursement claim) counts as done.
  if (!itemDone(c.checklist, "elig")) return "to_verify";
  if (!itemDone(c.checklist, "preauth")) return "preauth";
  if (c.checklist.some((i) => !i.done && !i.optional && !i.generated)) return "waiting_clinic";
  return "ready_to_submit";
}

let seq = 0;

export function applyAction(c0: ClaimCase, key: ActionKey, p: Payload, now: number, actor: string): ClaimCase {
  let c: ClaimCase = { ...c0, events: [...c0.events], checklist: c0.checklist.map((i) => ({ ...i })) };
  const payer = payerById(c.payerId);
  const m = (n: number) => fmtMoney(n, currencyOf(c));
  const log = (kind: CaseEvent["kind"], text: string, payerComm = false, who = actor) =>
    c.events.push({ id: `${c.id}-${now}-${seq++}`, at: now, actor: who, kind, text, payerComm });
  const tick = (key: string) => {
    const item = c.checklist.find((i) => keyOf(i) === key);
    if (item) item.done = true;
  };

  switch (key) {
    case "accept": {
      const r = readinessOf(c.checklist);
      const next = settleStage(c);
      c = moveTo({ ...c, note: undefined }, next, now);
      log("team", `File checked and accepted (${r.done} of ${r.total} ready)`);
      if (next === "waiting_clinic") log("system", `Waiting on clinic: ${r.missing.join(", ")}`);
      break;
    }
    case "verify": {
      const notes = p.notes ? `: ${p.notes}` : "";
      if (p.result === "eligible") {
        tick("elig");
        log("team", `Eligibility verified with ${payer.name}${notes}`);
        c = moveTo({ ...c, note: undefined }, settleStage(c), now);
      } else if (p.result === "not_covered") {
        log("team", `Coverage not active${notes}`);
        c = moveTo({ ...c, note: `Coverage not active${notes}`, decision: { approved: 0, firstPass: false, daysToSettle: ageDays(c, now) } }, "rejected", now);
      } else {
        log("team", `Eligibility needs more information${notes}`);
        c = { ...c, note: p.notes || "More information needed", dueAt: now + 4 * HOUR };
      }
      break;
    }
    case "preauth": {
      tick("preauth");
      const approved = num(p.approved) || c.amount;
      c.preauth = { ref: p.ref, approved };
      log("team", `Pre-auth requested from ${payer.name}`, true);
      log("payer", `Pre-auth approved, ref ${p.ref}, ${m(approved)}`, true, "Payer");
      c = moveTo({ ...c, note: undefined }, settleStage(c), now);
      break;
    }
    case "ask_clinic": {
      const resume = c.stage === "payer_query" ? "payer_query" : c.stage === "waiting_clinic" ? c.resumeStage : undefined;
      const hours = num(p.hours) || 48;
      log("team", `${c.stage === "waiting_clinic" ? "Reminder sent to clinic" : "Asked clinic"} (${p.template}): ${p.message}`);
      const docKind = p.docKind ? (p.docKind as ClinicAskKind) : p.item ? kindOfLabel(p.item) : undefined;
      if (!c.asks?.some((x) => !x.resolved)) c.asks = [...(c.asks ?? []), { id: `${c.id}-ask-${now}-${seq++}`, title: p.template || "Request from claims team", detail: p.message, at: now, ...(docKind ? { docKind } : {}) }];
      c = moveTo({ ...c, note: p.message, resumeStage: resume }, "waiting_clinic", now, now + hours * HOUR);
      break;
    }
    case "simulate_clinic": {
      // Also used when the clinic answers in MA: p.requestId and p.file say what they sent.
      const hintsOf = (i: ChecklistItem) => (keyOf(i) === "codes" ? ["diagnos", "codes", "icd"] : KIND_HINTS[docKindOf(i) ?? "other"]);
      const ask = c.asks?.find((x) => x.id === p.requestId);
      const hint = `${p.file ?? ""} ${ask?.title ?? ""} ${ask?.detail ?? ""}`.toLowerCase();
      const pending = c.checklist.filter((i) => !i.done && !i.optional && !i.generated && keyOf(i) !== "elig" && keyOf(i) !== "preauth");
      let targets = p.requestId || p.file ? pending.filter((i) => hintsOf(i).some((h) => hint.includes(h))) : pending;
      if (targets.length === 0) targets = pending;
      targets.forEach((i) => (i.done = true));
      const got = targets.map((i) => i.label);
      c.asks = (c.asks ?? []).map((x) => (!p.requestId || x.id === p.requestId ? { ...x, resolved: true, response: p.file || p.text || "Replied" } : x));
      log("clinic", got.length ? `Clinic provided: ${got.join(", ")}${p.file ? ` (${p.file})` : ""}` : "Clinic replied", false, "Clinic");
      if (!c.asks.some((x) => !x.resolved)) {
        const back = c.resumeStage;
        c = moveTo({ ...c, note: undefined, resumeStage: undefined }, back ?? settleStage(c), now);
      }
      break;
    }
    case "build_pack": {
      const done = c.checklist.filter((i) => i.kind === "doc" && i.done);
      const files = done.map((i) => docFor(c, i)?.name).filter(Boolean);
      c.packBuilt = true;
      log("team", `Claim pack built for ${payer.name} (${done.length} documents${files.length ? `: ${files.join(", ")}` : ""})`);
      break;
    }
    case "submit": {
      c.submission = { channel: p.channel, ref: p.ref, at: now };
      log("team", `Submitted to ${payer.name} via ${p.channel}, ref ${p.ref}`, true);
      if (p.ack === "yes") log("system", "Acknowledgement attached");
      c = moveTo({ ...c, note: undefined }, "with_payer", now);
      break;
    }
    case "log_query": {
      log("payer", `Query: ${p.text}`, true, "Payer");
      if (p.owner === "clinic") {
        log("team", "Passed the query to the clinic");
        c.asks = [...(c.asks ?? []), { id: `${c.id}-ask-${now}-${seq++}`, title: "Payer query", detail: p.text, at: now }];
        c = moveTo({ ...c, note: p.text, hadQuery: true, resumeStage: "payer_query" }, "waiting_clinic", now, now + DAY);
      } else {
        c = moveTo({ ...c, note: p.text, hadQuery: true }, "payer_query", now);
      }
      break;
    }
    case "reply_query": {
      log("team", `Replied to payer: ${p.response}`, true);
      c = moveTo({ ...c, note: undefined }, "with_payer", now, now + Math.max(2, Math.round(payer.tatDays / 2)) * DAY);
      break;
    }
    case "log_decision": {
      if (p.result === "rejected") {
        log("payer", `Rejected: ${p.reason}`, true, "Payer");
        c = moveTo({ ...c, note: p.reason, decision: { approved: 0, firstPass: false, daysToSettle: ageDays(c, now) } }, "rejected", now);
      } else {
        const approved = p.result === "approved" ? c.amount : num(p.approved);
        const owes = num(p.patientOwes);
        log("payer", `${p.result === "approved" ? "Approved in full" : "Part-approved"}: ${m(approved)} of ${m(c.amount)}${p.reason ? ` (${p.reason})` : ""}`, true, "Payer");
        c = moveTo(
          { ...c, note: undefined, decision: { approved, firstPass: !c.hadQuery, daysToSettle: ageDays(c, now), patientOwes: owes || undefined } },
          "settlement",
          now,
        );
      }
      break;
    }
    case "appeal": {
      log("team", `Appeal raised: ${p.reason}`, true);
      c = moveTo({ ...c, note: `Appeal under review: ${p.reason}`, decision: undefined, hadQuery: true }, "with_payer", now);
      break;
    }
    case "write_off": {
      log("team", `Written off: ${p.reason}`);
      c = moveTo({ ...c, note: undefined, decision: { approved: 0, firstPass: false, daysToSettle: ageDays(c, now) } }, "closed", now);
      break;
    }
    case "log_payment": {
      const received = num(p.amount) || c.decision?.approved || 0;
      log("team", `Insurer payment of ${m(received)} logged${p.ref ? `, ref ${p.ref}` : ""}`, true);
      const base: Decision = c.decision ?? { approved: 0, firstPass: true, daysToSettle: ageDays(c, now) };
      const decision: Decision = { ...base, approved: received };
      const owes = decision.patientOwes ?? 0;
      c = moveTo({ ...c, decision, settledAt: now }, owes > 0 ? "patient_balance" : "closed", now);
      if (owes === 0) log("team", "Case closed, fully reconciled");
      break;
    }
    case "close_balance": {
      log("team", "Patient balance collected. Case closed, fully reconciled");
      c = moveTo({ ...c, decision: c.decision ? { ...c.decision, patientOwes: 0 } : c.decision }, "closed", now);
      break;
    }
  }

  c.readiness = readinessOf(c.checklist);
  return c;
}

/**
 * A document arrived from the clinic (already added to the case). Resolves the ask it answers:
 * the one named by requestId, else an open ask for that kind of document. When nothing is left open
 * and the case was waiting on the clinic, it goes back to where it belongs.
 */
export function resolveAskForDoc(c0: ClaimCase, doc: BridgeDoc, requestId: string | undefined, text: string | undefined, now: number): ClaimCase {
  const open = (c0.asks ?? []).filter((x) => !x.resolved);
  const hit = requestId ? open.find((x) => x.id === requestId) : open.find((x) => x.docKind === doc.kind);
  if (!hit) return c0;
  const c: ClaimCase = { ...c0, asks: (c0.asks ?? []).map((x) => (x.id === hit.id ? { ...x, resolved: true, response: text ? `${doc.name}: ${text}` : doc.name } : x)) };
  if (c.asks!.some((x) => !x.resolved) || c.stage !== "waiting_clinic") return { ...c, readiness: readinessOf(c.checklist) };
  const back = c.resumeStage;
  return { ...moveTo({ ...c, note: undefined, resumeStage: undefined }, back ?? settleStage(c), now), readiness: readinessOf(c.checklist) };
}

/** The team removed a document (illegible, wrong file). Re-opens its checklist item unless another file covers it. */
export function removeDoc(c0: ClaimCase, docId: string, reason: string, actor: string, now: number): ClaimCase {
  const doc = c0.documents.find((d) => d.id === docId);
  if (!doc) return c0;
  const documents = c0.documents.filter((d) => d.id !== docId);
  const target = itemForKind(c0.checklist, doc.kind);
  const label = labelForKind(c0, doc.kind);
  const stillCovered = documents.some((d) => d.kind === doc.kind || (target && itemForKind(c0.checklist, d.kind) === target));
  const checklist = c0.checklist.map((i) => (i === target && !stillCovered ? { ...i, done: false } : { ...i }));
  const ev: CaseEvent = { id: `${c0.id}-${now}-rm${seq++}`, at: now, actor, kind: "team", text: `Removed ${doc.name} (${DOC_KIND_LABEL[doc.kind]}): ${reason}` };
  let c: ClaimCase = { ...c0, documents, removedDocs: [...(c0.removedDocs ?? []), docId], checklist, readiness: readinessOf(checklist), events: [...c0.events, ev], packBuilt: c0.stage === "ready_to_submit" ? false : c0.packBuilt };
  if (c.stage === "ready_to_submit" && !stillCovered && target && !target.optional) c = { ...moveTo(c, "waiting_clinic", now), note: `${label} needs to be sent again`, resumeStage: undefined };
  return c;
}
