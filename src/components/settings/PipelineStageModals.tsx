import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import clsx from "clsx";
import { Button, Modal, toast } from "../../kit";
import { addStage, removeStage, resetPipeline, stageById, STAGE_PRESET_COLORS, type Stage } from "../../data/pipeline";
import { useCases } from "../../data/store";
import { AdminInput, AdminSelect, AdminTextarea, LabeledField } from "./FieldsAdminUi";

export function ColorPalette({ value, onChange, disabled }: { value: string; onChange: (c: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {STAGE_PRESET_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          disabled={disabled}
          aria-label={`Colour ${c}`}
          onClick={() => onChange(c)}
          className={clsx("w-6 h-6 rounded-full border-2 cursor-pointer disabled:cursor-not-allowed", value.toLowerCase() === c.toLowerCase() ? "border-[#1E293B] ring-2 ring-offset-1 ring-slate-300" : "border-white shadow-xs")}
          style={{ background: c }}
        />
      ))}
      <input type="color" disabled={disabled} value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#64748B"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="w-6 h-6 rounded cursor-pointer border border-slate-200 p-0 bg-white" aria-label="Custom colour" />
    </div>
  );
}

/** "Create Stage" modal: Name*, Description, Colour. New stages are In Progress. */
export function PipelineAddStageModal({ open, onClose, stages }: { open: boolean; onClose: () => void; stages: Stage[] }) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [color, setColor] = useState(STAGE_PRESET_COLORS[1]);
  const [after, setAfter] = useState("");
  useEffect(() => {
    if (open) {
      setName("");
      setDesc("");
      setColor(STAGE_PRESET_COLORS[1]);
      setAfter("");
    }
  }, [open]);
  const submit = () => {
    if (!name.trim()) {
      toast("Please enter a stage name", "error");
      return;
    }
    const r = addStage({ name, description: desc, color, afterId: after || undefined });
    if (!r.ok) {
      toast(r.error, "error");
      return;
    }
    toast(`Stage "${r.stage.name}" created`);
    onClose();
  };
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Create Stage"
      maxWidth="md-plus"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={submit}>
            Create Stage
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <LabeledField label="Stage Name" required>
          <AdminInput autoFocus value={name} onChange={setName} placeholder="e.g. Appeal" onEnter={submit} />
        </LabeledField>
        <LabeledField label="Description">
          <AdminTextarea rows={2} value={desc} onChange={setDesc} placeholder="Describe what happens in this stage..." />
        </LabeledField>
        <LabeledField label="Stage Color">
          <ColorPalette value={color} onChange={setColor} />
        </LabeledField>
        <LabeledField label="Placed" hint="New stages are added to In Progress. Success and Lost stages stay at the end.">
          <AdminSelect value={after} onChange={setAfter}>
            <option value="">At the end of In Progress</option>
            {stages
              .filter((s) => s.stageCategory === "in_progress")
              .map((s) => (
                <option key={s.id} value={s.id}>
                  After {s.name}
                </option>
              ))}
          </AdminSelect>
        </LabeledField>
      </div>
    </Modal>
  );
}

/** "Delete Stage": predefined stages are locked (Close only); custom ones need a replacement stage for their claims. */
export function PipelineDeleteStageModal({ stage, stages, onClose }: { stage: Stage | null; stages: Stage[]; onClose: () => void }) {
  const cases = useCases();
  const [rep, setRep] = useState("");
  const others = stages.filter((s) => s.id !== stage?.id);
  useEffect(() => {
    if (stage) setRep(others.find((s) => s.stageCategory === "in_progress")?.id ?? others[0]?.id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage?.id]);
  const n = stage ? cases.filter((c) => c.stage === stage.id).length : 0;
  const locked = !!stage?.isPredefined;
  return (
    <Modal
      isOpen={!!stage}
      onClose={onClose}
      title="Delete Stage"
      maxWidth="md"
      footer={
        locked ? (
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={!rep}
              onClick={() => {
                if (!stage) return;
                const r = removeStage(stage.id, rep);
                if (!r.ok) toast(r.error, "error");
                else toast("Stage removed");
                onClose();
              }}
            >
              Delete Stage
            </Button>
          </>
        )
      }
    >
      {stage && locked && (
        <div className="flex gap-3 text-xs text-slate-600">
          <Lock className="w-5 h-5 text-slate-400 shrink-0" />
          <div>
            <p className="font-bold text-[#1E293B]">Predefined Workflow Stage</p>
            <p className="mt-1">"{stage.name}" is part of the claim workflow that queues and actions depend on. It can be renamed, recolored or reordered, but not deleted.</p>
          </div>
        </div>
      )}
      {stage && !locked && (
        <div className="space-y-3 text-xs text-slate-600">
          <p>
            Delete stage <b>"{stage.name}"</b>? {n} claim(s) currently in it will be moved.
          </p>
          <LabeledField label="Replacement stage for existing claims">
            <AdminSelect value={rep} onChange={setRep}>
              {others.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </AdminSelect>
          </LabeledField>
          <p className="text-red-600 font-semibold">This action cannot be undone.</p>
        </div>
      )}
    </Modal>
  );
}

export function PipelineResetModal({ open, onClose, stages }: { open: boolean; onClose: () => void; stages: Stage[] }) {
  const cases = useCases();
  const custom = stages.filter((s) => !s.isPredefined);
  const affected = cases.filter((c) => custom.some((s) => s.id === c.stage)).length;
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Reset to defaults"
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              // claims in custom stages move to "New" through the normal delete path before the reset
              for (const s of custom) if (stageById(s.id)) removeStage(s.id, "new");
              resetPipeline();
              toast("Pipeline restored to defaults");
              onClose();
            }}
          >
            Reset pipeline
          </Button>
        </>
      }
    >
      <div className="text-xs text-slate-600 space-y-2">
        <p>Restore the 11 built-in stages with their default names, colours, order and required fields.</p>
        {custom.length > 0 && (
          <p>
            {custom.length} custom stage(s) will be deleted{affected > 0 ? `, and ${affected} claim(s) in them move to New` : ""}.
          </p>
        )}
        <p className="text-red-600 font-semibold">This action cannot be undone.</p>
      </div>
    </Modal>
  );
}
