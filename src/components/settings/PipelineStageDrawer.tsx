import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Lock } from "lucide-react";
import { Badge, DrawerTabs, toast } from "../../kit";
import { getRequired, REQUIRED_FIELD_LABELS, setRequired, stageById, updateStage, type Stage } from "../../data/pipeline";
import { useRules, TRIGGERS } from "../../data/automations";
import { isFieldRequiredForStage, useFields } from "../../data/registry";
import { BALL_LABEL } from "../../data/queues";
import { useSettings } from "../../data/settings";
import type { Ball } from "../../data/types";
import { AdminDrawer, AdminInput, AdminSelect, AdminTextarea, CheckRow, DRAWER_DANGER, DRAWER_PRIMARY, DRAWER_SECONDARY, LabeledField } from "./FieldsAdminUi";
import { ColorPalette } from "./PipelineStageModals";

type Tab = "general" | "required" | "automations";
const BALLS = Object.keys(BALL_LABEL) as Ball[];
const CATEGORY_LABEL = { in_progress: "In Progress", success: "Success", lost: "Lost" } as const;

/** Edit Stage drawer: General | Required fields | Automations (read-only, links to /automations). */
export function PipelineStageDrawer({ stageId, onClose, canEdit, onDelete }: { stageId: string | null; onClose: () => void; canEdit: boolean; onDelete: (s: Stage) => void }) {
  const stage = stageId ? stageById(stageId) : undefined;
  const rules = useRules();
  const fields = useFields();
  const settings = useSettings();
  const [tab, setTab] = useState<Tab>("general");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [color, setColor] = useState("#64748B");
  const [ball, setBall] = useState<Ball>("team");
  const [sla, setSla] = useState("");
  const [req, setReq] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!stageId) return;
    const s = stageById(stageId);
    if (!s) return;
    setTab("general");
    setName(s.name);
    setDesc(s.description);
    setColor(s.color);
    setBall(s.ball);
    setSla(s.slaHours !== undefined ? String(s.slaHours) : "");
    setReq(getRequired(s.id));
    setQ("");
    setErr(null);
  }, [stageId]);

  const stageRules = useMemo(() => (stage ? rules.filter((r) => r.stageFilter === stage.id) : []), [rules, stage]);

  const items = useMemo(() => {
    const regKeys = new Set(fields.map((f) => f.key));
    const list = fields.map((f) => ({ key: f.key, label: f.label, viaField: stage ? isFieldRequiredForStage(f, stage.id) : false }));
    for (const [k, label] of Object.entries(REQUIRED_FIELD_LABELS)) if (!regKeys.has(k)) list.push({ key: k, label, viaField: false });
    const s = q.trim().toLowerCase();
    return list.filter((i) => !s || i.label.toLowerCase().includes(s) || i.key.toLowerCase().includes(s));
  }, [fields, stage, q]);

  if (!stage) return <AdminDrawer open={false} onClose={onClose} title="" children={null} />;

  const builtinSla = settings.slaHours[stage.id];
  const ro = !canEdit;

  const save = () => {
    if (!name.trim()) {
      setErr("Please enter a stage name");
      setTab("general");
      return;
    }
    const patch: Parameters<typeof updateStage>[1] = { name, description: desc, color };
    if (!stage.isPredefined) {
      patch.ball = ball;
      const n = Number(sla);
      patch.slaHours = sla.trim() !== "" && n > 0 ? n : undefined;
    }
    const r = updateStage(stage.id, patch);
    if (!r.ok) {
      setErr(r.error);
      setTab("general");
      return;
    }
    const cur = getRequired(stage.id);
    if (cur.length !== req.length || cur.some((k) => !req.includes(k))) setRequired(stage.id, req);
    toast("Stage updated");
    onClose();
  };

  return (
    <AdminDrawer
      open={!!stageId}
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 rounded-full" style={{ background: color }} />
          {ro ? "Stage" : "Edit Stage"}: {stage.name}
        </span>
      }
      subtitle={`${CATEGORY_LABEL[stage.stageCategory]}${stage.isPredefined ? " · Predefined" : " · Custom"}`}
      headerRight={stage.isPredefined ? <Badge tone="gray"><Lock className="w-3 h-3" /> Predefined</Badge> : undefined}
      tabs={<DrawerTabs tabs={[{ id: "general", label: "General" }, { id: "required", label: "Required fields", count: req.length }, { id: "automations", label: "Automations", count: stageRules.length }]} active={tab} onChange={(t) => setTab(t as Tab)} />}
      footer={
        <>
          <div>
            {!ro && !stage.isPredefined && (
              <button type="button" className={DRAWER_DANGER} onClick={() => onDelete(stage)}>
                Delete stage
              </button>
            )}
            {stage.isPredefined && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400" title="Predefined stage cannot be deleted">
                <Lock className="w-3 h-3" /> Predefined stage cannot be deleted
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={DRAWER_SECONDARY} onClick={onClose}>
              {ro ? "Close" : "Cancel"}
            </button>
            {!ro && (
              <button type="button" className={DRAWER_PRIMARY} onClick={save}>
                Save Changes
              </button>
            )}
          </div>
        </>
      }
    >
      {ro && <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">You have view-only access to the pipeline.</div>}

      {tab === "general" && (
        <fieldset disabled={ro} className="space-y-5 min-w-0">
          {stage.isPredefined && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-800 flex gap-2">
              <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                <b>Predefined Workflow Stage.</b> It can be renamed, recolored, re-described and reordered, but not deleted or moved to another category.
              </span>
            </div>
          )}
          <LabeledField label="Stage Name" required error={err}>
            <AdminInput value={name} onChange={(v) => { setName(v); setErr(null); }} error={!!err} placeholder="e.g. Appeal" />
          </LabeledField>
          <LabeledField label="Description">
            <AdminTextarea rows={3} value={desc} onChange={setDesc} placeholder="Describe what happens in this stage..." />
          </LabeledField>
          <LabeledField label="Stage Color">
            <ColorPalette value={color} onChange={setColor} disabled={ro} />
          </LabeledField>
          <div className="grid grid-cols-2 gap-3">
            <LabeledField label="Category">
              <div className="text-xs text-[#1E293B] rounded-xl border border-[#E2E8F0] bg-slate-50 px-3.5 py-2">{CATEGORY_LABEL[stage.stageCategory]}</div>
            </LabeledField>
            <LabeledField label="Ball in court" hint={stage.isPredefined ? "Fixed for predefined stages." : undefined}>
              <AdminSelect disabled={stage.isPredefined} value={ball} onChange={(v) => setBall(v as Ball)}>
                {BALLS.map((b) => (
                  <option key={b} value={b}>
                    {BALL_LABEL[b]}
                  </option>
                ))}
              </AdminSelect>
            </LabeledField>
          </div>
          {stage.isPredefined ? (
            <LabeledField label="SLA target">
              <div className="text-xs text-[#1E293B] rounded-xl border border-[#E2E8F0] bg-slate-50 px-3.5 py-2 flex items-center justify-between">
                <span>{builtinSla ? `${builtinSla} hours` : "No target"}</span>
                <Link to="/settings?tab=sla" className="text-[#1456f0] font-semibold hover:underline">
                  Change in Settings
                </Link>
              </div>
            </LabeledField>
          ) : (
            <LabeledField label="SLA target (hours)" hint="Leave empty for no deadline.">
              <AdminInput type="number" value={sla} onChange={setSla} placeholder="e.g. 24" />
            </LabeledField>
          )}
        </fieldset>
      )}

      {tab === "required" && (
        <fieldset disabled={ro} className="space-y-3 min-w-0">
          <div className="rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5">
            <p className="text-xs font-bold text-[#1E293B]">Required to ENTER this stage</p>
            <p className="text-[11px] text-slate-500 mt-0.5">A claim cannot move into "{stage.name}" until these fields have a value. {req.length} selected.</p>
          </div>
          <AdminInput value={q} onChange={setQ} placeholder="Search fields..." />
          <div className="rounded-xl border border-[#E2E8F0] bg-white divide-y divide-slate-100">
            {items.length === 0 && <p className="text-xs text-slate-400 p-4 text-center">No fields found.</p>}
            {items.map((i) => (
              <div key={i.key} className="px-3 py-2 flex items-center justify-between gap-2">
                <CheckRow checked={req.includes(i.key)} onChange={(v) => setReq((r) => (v ? [...r, i.key] : r.filter((x) => x !== i.key)))} label={i.label} />
                <span className="flex items-center gap-2 shrink-0">
                  {i.viaField && <Badge tone="amber">via field settings</Badge>}
                  <span className="font-mono text-[10px] text-slate-400">{i.key}</span>
                </span>
              </div>
            ))}
          </div>
        </fieldset>
      )}

      {tab === "automations" && (
        <div className="space-y-3">
          {stageRules.length === 0 ? (
            <p className="text-xs text-slate-500 rounded-xl border border-dashed border-[#E2E8F0] px-4 py-8 text-center">No Automations for {stage.name}</p>
          ) : (
            <div className="rounded-xl border border-[#E2E8F0] bg-white divide-y divide-slate-100">
              {stageRules.map((r) => (
                <div key={r.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1E293B] truncate">{r.name}</p>
                    <p className="text-[11px] text-slate-400">{TRIGGERS.find((t) => t.key === r.trigger)?.label ?? r.trigger}</p>
                  </div>
                  <Badge tone={r.enabled ? "green" : "gray"}>{r.enabled ? "On" : "Off"}</Badge>
                </div>
              ))}
            </div>
          )}
          <Link to="/automations" className="inline-block text-xs font-semibold text-[#1456f0] hover:underline">
            Manage automations
          </Link>
        </div>
      )}
    </AdminDrawer>
  );
}
