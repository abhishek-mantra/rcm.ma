import { useState } from "react";
import clsx from "clsx";
import { usePipeline } from "../../data/pipeline";
import { payerById, staffById } from "../../data/refdata";
import { currencyOf, fmtMoney } from "../../lib/format";
import { SlaChip } from "../ui";
import type { ClaimCase } from "../../data/types";

/**
 * Board (MA Kanban): one 245px column per pipeline stage (custom stages included), HTML5 drag and drop.
 * Dropping calls onMove(claim, stageId); the page runs moveStage + the required-fields interception.
 * Clicking a card opens the drawer (an MA gap we fix).
 */
export default function ClaimBoard({
  items,
  now,
  blockOf,
  onOpen,
  onMove,
  openId,
}: {
  items: ClaimCase[];
  now: number;
  /** Reason this claim cannot be moved by the viewer, or null. */
  blockOf: (c: ClaimCase) => string | null;
  onOpen: (c: ClaimCase) => void;
  onMove: (c: ClaimCase, stageId: string) => void;
  openId?: string;
}) {
  const stages = usePipeline();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);

  const drop = (stageId: string) => {
    const c = items.find((x) => x.id === dragId);
    setDragId(null);
    setOverStage(null);
    if (c && c.stage !== stageId) onMove(c, stageId);
  };

  return (
    <div className="relative rounded-b-xl border border-t-0 border-gray-200 bg-card p-4 shadow-sm">
      <div className="flex gap-4 overflow-x-auto pb-2">
        {stages.map((s) => {
          const list = items.filter((c) => c.stage === s.id);
          const over = overStage === s.id && dragId !== null;
          return (
            <div
              key={s.id}
              className="shrink-0 rounded-lg"
              style={{ width: 245, border: over ? "1px dashed #1A73E8" : "1px solid transparent" }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                if (overStage !== s.id) setOverStage(s.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverStage(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(s.id);
              }}
            >
              <div className="flex items-center gap-2 rounded-t-lg px-3 py-2.5" style={{ background: "#1C2B4A", borderTop: `3px solid ${s.color}` }}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-white" style={{ fontFamily: "Outfit, sans-serif" }}>{s.name}</span>
                <span className="min-w-[20px] rounded-full px-1.5 text-center text-[11px] font-bold text-white" style={{ background: s.color }}>{list.length}</span>
              </div>
              <div className="max-h-[560px] space-y-3 overflow-y-auto rounded-b-lg p-3" style={{ background: "#F8FAFC" }}>
                {list.length === 0 && <p className="py-4 text-center text-[11px] text-slate-400">No claims</p>}
                {list.map((c) => {
                  const block = blockOf(c);
                  const dragging = dragId === c.id;
                  return (
                    <div
                      key={c.id}
                      draggable={!block}
                      title={block ?? undefined}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", c.id);
                        setDragId(c.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverStage(null);
                      }}
                      onClick={() => onOpen(c)}
                      className={clsx("rounded-lg border bg-white p-3 transition-shadow hover:shadow-md", block ? "cursor-pointer" : "cursor-move", c.id === openId ? "border-[#1456f0]" : "border-[#E2E8F0]")}
                      style={dragging ? { boxShadow: "0 8px 24px rgba(0,0,0,.15)", transform: "rotate(2deg)", opacity: 0.9 } : undefined}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#1456f0]">{c.id}</span>
                        <span className="font-mono text-xs text-[#1E293B]">{fmtMoney(c.amount, currencyOf(c))}</span>
                      </div>
                      <p className="mt-1 truncate text-[13px] font-bold text-[#1E293B]">{c.patient}</p>
                      <p className="truncate text-[11px] text-slate-500">{payerById(c.payerId)?.name} · {c.service}</p>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                        {c.stage === "closed" ? <span className="text-[11px] text-slate-400">Closed</span> : <SlaChip dueAt={c.dueAt} now={now} followUp={c.stage === "with_payer"} />}
                        <span className="truncate text-[11px] text-slate-500">{staffById(c.assignedTo)?.name.split(" ")[0] ?? <span className="font-semibold text-amber-600">Unassigned</span>}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
