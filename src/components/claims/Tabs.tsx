import clsx from "clsx";
import { Check, Circle, Eye, FileText, Send } from "lucide-react";
import { Badge, Button, SectionCard } from "../../kit";
import type { BridgeDoc, ChecklistItem, ClaimCase } from "../../data/types";
import { ACTIONS, blockedReason, type ActionKey } from "../../data/actions";
import { keyOf } from "../../data/checklist";
import { docFor } from "../../data/documents";
import { payerById } from "../../data/refdata";
import { currencyOf, fmtMoney } from "../../lib/format";
import DocumentsPanel from "../Documents";
import { CHECK_ACTION, KIND_DOT, canSimulateUpload, fmtWhen, pendingUpload, simulateUpload } from "./shared";

/** Small blue pill used for inline row actions ("Ask clinic", "Verify"). */
const PILL = "cursor-pointer rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#1456f0] hover:bg-[#1E293B] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-blue-50 disabled:hover:text-[#1456f0]";

export interface TabCtx {
  c: ClaimCase;
  openAction: (key: ActionKey, preset?: Record<string, string>) => void;
  roleWhy: (key: ActionKey) => string | null;
  askWhy: string | null;
  receiveWhy: string | null;
  setPreview: (d: BridgeDoc) => void;
  onRemoveDoc: (d: BridgeDoc, reason: string) => void;
}

/* ---------- Documents ---------- */

export function DocumentsTab({ c, openAction, roleWhy, askWhy, receiveWhy, setPreview, onRemoveDoc }: TabCtx) {
  const pending = pendingUpload(c);
  return (
    <div className="space-y-5">
      <SectionCard title="Documents">
        <DocumentsPanel
          c={c}
          askWhy={askWhy}
          removeWhy={roleWhy("ask_clinic")}
          onPreview={setPreview}
          onAsk={(item, message) => openAction("ask_clinic", message ? { item, message } : { item })}
          onRemove={onRemoveDoc}
          packRow={
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#1456f0]">
                  <FileText className="h-4 w-4" />
                </span>
                <span className="font-semibold text-[#1E293B]">
                  Claim pack
                  <span className="block text-[11px] font-normal text-slate-500">{c.checklist.filter((i) => i.kind === "doc" && i.done).length} documents go in the pack</span>
                </span>
              </span>
              <span className="flex items-center gap-2">
                {c.packBuilt ? <Badge tone="green">Built</Badge> : <Badge>Not built</Badge>}
                {!c.packBuilt && c.stage === "ready_to_submit" && (
                  <Button size="sm" variant="primary" disabled={!!roleWhy("build_pack")} title={roleWhy("build_pack") ?? undefined} onClick={() => openAction("build_pack")}>
                    Build pack
                  </Button>
                )}
              </span>
            </div>
          }
        />
      </SectionCard>

      <SectionCard title="Demo controls">
        <p className="mb-3 text-xs text-slate-500">Stand-in for the clinic uploading in MA. In the real product the clinic does this.</p>
        <Button variant="outline" size="sm" className="border-dashed" disabled={!canSimulateUpload(c) || !!receiveWhy} title={receiveWhy ?? undefined} onClick={() => simulateUpload(c)}>
          <Send className="h-3.5 w-3.5" /> Simulate clinic upload
        </Button>
        {pending && <p className="mt-2 text-[11px] text-slate-400">Sends a sample {pending.label.toLowerCase()}.</p>}
      </SectionCard>
    </div>
  );
}

/* ---------- Checklist ---------- */

export function ChecklistTab({ c, openAction, roleWhy, askWhy, setPreview }: TabCtx) {
  const pct = c.readiness.total ? Math.round((c.readiness.done / c.readiness.total) * 100) : 100;
  const itemAction = (i: ChecklistItem) => {
    const a = CHECK_ACTION[keyOf(i)];
    return a && !blockedReason(c, ACTIONS.find((x) => x.key === a)!) ? a : null;
  };
  const askable = (i: ChecklistItem) => i.kind === "doc" && !i.done && !askWhy;
  return (
    <SectionCard title="Readiness">
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span>
          <b className="text-[#1E293B]">{c.readiness.done}</b> of {c.readiness.total} ready
        </span>
        <span className="text-slate-400 tabular-nums">{pct}%</span>
      </div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={clsx("h-full rounded-full", pct === 100 ? "bg-emerald-500" : "bg-[#1456f0]")} style={{ width: `${pct}%` }} />
      </div>
      <ul className="space-y-0.5">
        {c.checklist.map((i) => {
          const a = !i.done ? itemAction(i) : null;
          const file = i.done && i.kind === "doc" ? docFor(c, i) : undefined;
          return (
            <li key={i.label} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50">
              {i.done ? <Check className="h-4 w-4 shrink-0 rounded-full bg-emerald-500 p-0.5 text-white" /> : <Circle className="h-4 w-4 shrink-0 text-slate-300" />}
              {file ? (
                <button onClick={() => setPreview(file)} title={`Preview ${file.name}`} className="group flex flex-1 cursor-pointer items-center gap-1.5 text-left font-medium text-[#1E293B] hover:text-[#1456f0]">
                  <span className="group-hover:underline">{i.label}</span>
                  <Eye className="h-3.5 w-3.5 text-slate-400 group-hover:text-[#1456f0]" />
                </button>
              ) : (
                <span className={clsx("flex-1 font-medium", !i.done && !i.optional ? "text-amber-700" : i.done ? "text-[#1E293B]" : "text-slate-500")}>{i.label}</span>
              )}
              {i.optional && <Badge>Optional</Badge>}
              {i.generated && <Badge>Generated</Badge>}
              {askable(i) && (
                <button onClick={() => openAction("ask_clinic", { item: i.label })} title={`Ask the clinic for ${i.label}`} className={PILL}>
                  Ask clinic
                </button>
              )}
              {a && (
                <button disabled={!!roleWhy(a)} title={roleWhy(a) ?? undefined} onClick={() => openAction(a)} className={PILL}>
                  {a === "verify" ? "Verify" : "Request"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

/* ---------- Codes & bill ---------- */

export function CodesBillTab({ c }: { c: ClaimCase }) {
  const cur = currencyOf(c);
  const billTotal = c.billLines.reduce((s, b) => s + b.amount, 0);
  return (
    <div className="space-y-5">
      <SectionCard title="Codes">
        {c.codes.length === 0 ? (
          <p className="text-xs text-slate-400">No codes recorded yet.</p>
        ) : (
          <table className="w-full text-xs">
            <tbody className="divide-y divide-slate-100">
              {c.codes.map((k) => (
                <tr key={k.type + k.code}>
                  <td className="py-2 pr-3 text-slate-500">{k.type}</td>
                  <td className="py-2 pr-3">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-[#1E293B]">{k.code}</span>
                  </td>
                  <td className="py-2 text-slate-700">{k.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
      <SectionCard title="Itemized bill">
        <table className="w-full text-xs">
          <tbody className="divide-y divide-slate-100">
            {c.billLines.map((b) => (
              <tr key={b.label}>
                <td className="py-2 text-slate-700">{b.label}</td>
                <td className="py-2 text-right font-mono tabular-nums">{fmtMoney(b.amount, cur)}</td>
              </tr>
            ))}
            <tr className="font-bold text-[#1E293B]">
              <td className="py-2">Total</td>
              <td className="py-2 text-right font-mono tabular-nums">{fmtMoney(billTotal, cur)}</td>
            </tr>
          </tbody>
        </table>
        {billTotal !== c.amount && <p className="mt-2 text-[11px] text-amber-700">The bill total differs from the claimed amount of {fmtMoney(c.amount, cur)}.</p>}
      </SectionCard>
    </div>
  );
}

/* ---------- Payer comms ---------- */

export function CommsTab({ c }: { c: ClaimCase }) {
  const payer = payerById(c.payerId);
  const comms = c.events.filter((e) => e.payerComm).sort((a, b) => b.at - a.at);
  return (
    <SectionCard title={`Payer comms · ${payer.name}`}>
      {comms.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">Nothing exchanged with {payer.name} yet.</p>
      ) : (
        <ul className="space-y-3 text-xs">
          {comms.map((e) => (
            <li key={e.id} className={clsx("flex", e.kind === "payer" ? "justify-start" : "justify-end")}>
              <div className={clsx("max-w-[85%] rounded-2xl px-3.5 py-2.5", e.kind === "payer" ? "rounded-bl-md bg-slate-100" : "rounded-br-md bg-blue-50")}>
                <div className="text-[11px] text-slate-500">
                  {e.kind === "payer" ? payer.name : "Claims team"} · {fmtWhen(e.at)}
                </div>
                <div className="mt-0.5 text-slate-800">{e.text}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

/* ---------- Timeline ---------- */

export function TimelineTab({ c }: { c: ClaimCase }) {
  const timeline = [...c.events].sort((a, b) => b.at - a.at);
  return (
    <SectionCard title="Timeline">
      <ol className="relative space-y-4 text-xs before:absolute before:bottom-2 before:left-[3.5px] before:top-2 before:w-px before:bg-slate-200">
        {timeline.map((e) => (
          <li key={e.id} className="relative flex gap-3">
            <span className={clsx("relative mt-1.5 h-2 w-2 shrink-0 rounded-full ring-4 ring-white", KIND_DOT[e.kind])} />
            <div>
              <div className="text-slate-800">{e.text}</div>
              <div className="text-[11px] text-slate-400">
                {e.actor} · {fmtWhen(e.at)}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}
