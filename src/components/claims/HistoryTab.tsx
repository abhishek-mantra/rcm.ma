import { useMemo, useState } from "react";
import { Badge, Button } from "../../kit";
import { undoMove, useMoveLog } from "../../data/store";
import { useAudit } from "../../data/audit";
import { stageLabel } from "../../data/pipeline";
import type { ClaimCase } from "../../data/types";
import { toast } from "../ui";
import { fmtWhen } from "./shared";

interface Row { id: string; at: number; user: string; type: string; text: string; moveId?: string }

/** History tab: Date & Time / User / Event Type / Description (stage moves, timeline, audit), Undo on the latest move. */
export default function HistoryTab({ c, canUndo, why }: { c: ClaimCase; canUndo: boolean; why?: string | null }) {
  const moves = useMoveLog(c.id);
  const audit = useAudit();
  const [filter, setFilter] = useState("all");

  const latest = moves.find((m) => !m.revertedAt && !m.undoOf && m.to === c.stage);
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = moves.map((m) => ({
      id: m.id, at: m.at, user: m.actor, type: m.undoOf ? "Stage undone" : "Stage move", moveId: m.id,
      text: `${stageLabel(m.from)} → ${stageLabel(m.to)} (${m.cause}${m.ruleName ? `: ${m.ruleName}` : ""})${m.revertedAt ? " · undone" : ""}`,
    }));
    for (const e of c.events) if (!/^Stage moved to /.test(e.text)) out.push({ id: e.id, at: e.at, user: e.actor, type: e.payerComm ? "Payer comms" : e.kind === "clinic" ? "Clinic" : "Timeline", text: e.text });
    for (const a of audit) {
      if (a.target !== c.id || ["stage_moved", "reverted", "assigned", "unassigned"].includes(a.action)) continue;
      out.push({ id: a.id, at: a.at, user: a.actor, type: "Audit", text: a.summary });
    }
    return out.sort((a, b) => b.at - a.at);
  }, [moves, audit, c.events, c.id]);

  const types = Array.from(new Set(rows.map((r) => r.type)));
  const shown = filter === "all" ? rows : rows.filter((r) => r.type === filter);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">History</h3>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="cursor-pointer rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-slate-600">
          <option value="all">All events</option>
          {types.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-white" style={{ background: "linear-gradient(90deg,#181e25,#2c3e50)", fontFamily: "Outfit, sans-serif" }}>
            {["Date & Time", "User", "Event Type", "Description"].map((h) => <th key={h} className="px-4 py-2 font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.id} className="h-[32px] border-b border-slate-100 hover:bg-[#F1F5F9]">
              <td className="whitespace-nowrap px-4 font-mono text-[11px] text-slate-500">{fmtWhen(r.at)}</td>
              <td className="whitespace-nowrap px-4 text-slate-700">{r.user}</td>
              <td className="px-4"><Badge tone={r.type.startsWith("Stage") ? "navy" : r.type === "Audit" ? "gray" : "blue"}>{r.type}</Badge></td>
              <td className="max-w-[320px] px-4">
                <div className="flex items-center gap-2">
                  <span className="truncate text-slate-700" title={r.text}>{r.text}</span>
                  {latest && r.moveId === latest.id && (
                    <Button size="sm" variant="outline" className="!h-6 !px-2.5" disabled={!canUndo} title={canUndo ? "Move the claim back" : why ?? undefined}
                      onClick={() => { const res = undoMove(latest.id); toast(res.message, res.ok ? "ok" : "error"); }}>Undo</Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-slate-400">No history yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
