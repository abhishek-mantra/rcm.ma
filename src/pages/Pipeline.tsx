import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Lock, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "../context";
import { canEditPipeline } from "../data/permissions";
import { moveStageBy, useRequiredByStage, usePipeline, type Stage } from "../data/pipeline";
import { useRules } from "../data/automations";
import { useSettings } from "../data/settings";
import { BALL_LABEL } from "../data/queues";
import { Badge, Button, PageHeader, TableComponent } from "../kit";
import type { TableColumn } from "../kit";
import { PipelineRibbon } from "../components/settings/PipelineRibbon";
import { PipelineStageDrawer } from "../components/settings/PipelineStageDrawer";
import { PipelineAddStageModal, PipelineDeleteStageModal, PipelineResetModal } from "../components/settings/PipelineStageModals";

const CATEGORY: Record<Stage["stageCategory"], { label: string; tone: "blue" | "green" | "red" }> = {
  in_progress: { label: "In Progress", tone: "blue" },
  success: { label: "Success", tone: "green" },
  lost: { label: "Lost", tone: "red" },
};

const fmtHours = (h?: number) => (!h ? "—" : h >= 48 && h % 24 === 0 ? `${h / 24}d` : `${h}h`);

export default function Pipeline() {
  const { persona } = useApp();
  const canEdit = canEditPipeline(persona);
  const stages = usePipeline();
  const required = useRequiredByStage();
  const rules = useRules();
  const settings = useSettings();

  const [editId, setEditId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Stage | null>(null);
  const [resetting, setResetting] = useState(false);

  const autoCount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of rules) if (r.stageFilter) m[r.stageFilter] = (m[r.stageFilter] ?? 0) + 1;
    return m;
  }, [rules]);

  const columns: TableColumn<Stage>[] = [
    { id: "pos", header: "#", width: 50, render: (s) => <span className="font-mono text-[11px] text-slate-400">{s.position + 1}</span> },
    {
      id: "name",
      header: "Stage",
      render: (s) => (
        <span className="inline-flex items-center gap-2 font-medium text-[#1E293B]">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
          {s.name}
          {s.isPredefined && <Lock className="w-3 h-3 text-slate-300" />}
        </span>
      ),
    },
    { id: "desc", header: "Description", render: (s) => <span className="text-slate-500 truncate block max-w-[320px]">{s.description || "—"}</span> },
    { id: "cat", header: "Category", render: (s) => <Badge tone={CATEGORY[s.stageCategory].tone}>{CATEGORY[s.stageCategory].label}</Badge> },
    { id: "ball", header: "Ball in court", render: (s) => <span className="text-slate-600">{BALL_LABEL[s.ball]}</span> },
    { id: "sla", header: "SLA target", render: (s) => <span className="font-mono text-[11px]">{fmtHours(settings.slaHours[s.id] ?? s.slaHours)}</span> },
    { id: "req", header: "Required fields", render: (s) => <span className="font-mono text-[11px]">{required[s.id]?.length ?? 0}</span> },
    { id: "auto", header: "Automations", render: (s) => <span className="font-mono text-[11px]">{autoCount[s.id] ?? 0}</span> },
  ];

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title="Claim Pipeline"
          subtitle="Design the stages a claim moves through, who the ball is with, and which fields are needed to enter each stage."
          actions={
            canEdit ? (
              <>
                <Button size="sm" variant="outline" onClick={() => setResetting(true)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
                </Button>
                <Button size="sm" onClick={() => setAdding(true)}>
                  <Plus className="h-3.5 w-3.5" /> Add Stage
                </Button>
              </>
            ) : undefined
          }
        />

        {!canEdit && <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs px-5 py-3 text-xs text-slate-600">You have view-only access to the claim pipeline. Ask a team lead to make changes.</div>}

        <PipelineRibbon stages={stages} canEdit={canEdit} activeId={editId} onSelect={(s) => setEditId(s.id)} />

        <TableComponent<Stage>
          data={stages}
          columns={columns}
          getRowId={(s) => s.id}
          enableSelection={false}
          enableColumnCustomization={false}
          pagination={false}
          emptyMessage="No stages defined for this pipeline yet."
          onRowClick={(s) => setEditId(s.id)}
          rowClassName={(s) => (editId === s.id ? "bg-[#E8F0FE]" : "")}
          rowActions={(s) => [
            { label: canEdit ? "Edit stage" : "View stage", icon: <Pencil className="w-3.5 h-3.5" />, onClick: () => setEditId(s.id) },
            { label: "Move up", icon: <ArrowUp className="w-3.5 h-3.5" />, hidden: !canEdit, disabled: s.position === 0, onClick: () => moveStageBy(s.id, -1) },
            { label: "Move down", icon: <ArrowDown className="w-3.5 h-3.5" />, hidden: !canEdit, disabled: s.position === stages.length - 1, onClick: () => moveStageBy(s.id, 1) },
            { label: s.isPredefined ? "Delete stage (locked)" : "Delete stage", icon: s.isPredefined ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />, isDanger: !s.isPredefined, hidden: !canEdit, onClick: () => setDeleting(s) },
          ]}
        />
      </div>

      <PipelineStageDrawer stageId={editId} onClose={() => setEditId(null)} canEdit={canEdit} onDelete={(s) => setDeleting(s)} />
      <PipelineAddStageModal open={adding} onClose={() => setAdding(false)} stages={stages} />
      <PipelineDeleteStageModal
        stage={deleting}
        stages={stages}
        onClose={() => {
          if (deleting && editId === deleting.id) setEditId(null);
          setDeleting(null);
        }}
      />
      <PipelineResetModal open={resetting} onClose={() => setResetting(false)} stages={stages} />
    </div>
  );
}
