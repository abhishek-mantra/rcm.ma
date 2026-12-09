import { useState } from "react";
import { GripVertical, Lock } from "lucide-react";
import clsx from "clsx";
import { reorderStages, type Stage, type StageCategory } from "../../data/pipeline";

const GROUPS: { id: StageCategory; label: string; tone: string }[] = [
  { id: "in_progress", label: "In Progress", tone: "text-[#1456f0]" },
  { id: "success", label: "Success", tone: "text-emerald-600" },
  { id: "lost", label: "Lost", tone: "text-red-600" },
];

/**
 * Pipeline ribbon: stages grouped In Progress / Success / Lost. Drag a stage within its group to reorder
 * (a stage cannot change group: predefined stages are fixed to their category, custom ones are in progress).
 */
export function PipelineRibbon({ stages, canEdit, activeId, onSelect }: { stages: Stage[]; canEdit: boolean; activeId?: string | null; onSelect: (s: Stage) => void }) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const drop = (targetId: string) => {
    const a = stages.find((s) => s.id === drag);
    const b = stages.find((s) => s.id === targetId);
    setDrag(null);
    setOver(null);
    if (!a || !b || a.id === b.id || a.stageCategory !== b.stageCategory) return;
    const group = stages.filter((s) => s.stageCategory === a.stageCategory);
    const from = group.findIndex((s) => s.id === a.id);
    const to = group.findIndex((s) => s.id === b.id);
    const next = group.slice();
    next.splice(from, 1);
    next.splice(to, 0, a);
    // refill the slots the group occupies in the full order
    const ids = stages.map((s) => s.id as string);
    let k = 0;
    const full = ids.map((id) => (stages.find((s) => s.id === id)!.stageCategory === a.stageCategory ? (next[k++].id as string) : id));
    reorderStages(full);
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs p-4">
      <div className="flex flex-col lg:flex-row gap-4">
        {GROUPS.map((g) => {
          const list = stages.filter((s) => s.stageCategory === g.id);
          return (
            <div key={g.id} className={clsx("min-w-0", g.id === "in_progress" ? "flex-[3]" : "flex-1")}>
              <p className={clsx("text-[11px] font-bold uppercase tracking-wider mb-2", g.tone)} style={{ fontFamily: "Outfit, sans-serif" }}>
                {g.label} <span className="text-slate-400 font-medium">({list.length})</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {list.length === 0 && <span className="text-[11px] text-slate-400">No stages</span>}
                {list.map((s) => (
                  <div
                    key={s.id}
                    draggable={canEdit}
                    onDragStart={(e) => {
                      setDrag(s.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      const a = stages.find((x) => x.id === drag);
                      if (a && a.stageCategory === s.stageCategory) {
                        e.preventDefault();
                        setOver(s.id);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      drop(s.id);
                    }}
                    onDragEnd={() => {
                      setDrag(null);
                      setOver(null);
                    }}
                    onClick={() => onSelect(s)}
                    className={clsx(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold text-[#1E293B] bg-white cursor-pointer select-none transition-colors",
                      activeId === s.id ? "border-[#1E293B] bg-slate-50" : "border-[#E2E8F0] hover:bg-slate-50",
                      over === s.id && drag !== s.id && "border-blue-500",
                      drag === s.id && "opacity-50",
                    )}
                    title={s.isPredefined ? "Predefined stage: can be renamed, recoloured and reordered, not deleted" : "Custom stage"}
                  >
                    {canEdit && <GripVertical className="w-3 h-3 text-slate-300 cursor-grab" />}
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                    {s.name}
                    {s.isPredefined && <Lock className="w-3 h-3 text-slate-300" />}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
