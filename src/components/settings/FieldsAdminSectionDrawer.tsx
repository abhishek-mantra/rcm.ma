import { useEffect, useMemo, useState } from "react";
import { Lock, Plus, Trash2 } from "lucide-react";
import { Badge, toast } from "../../kit";
import { recordAudit } from "../../data/audit";
import {
  addFieldToSection,
  createSection,
  getFieldByKey,
  getSectionById,
  getSectionOfField,
  removeFieldFromSection,
  reorderSectionFields,
  updateSection,
  useFields,
  useSections,
} from "../../data/registry";
import { Accordion, AdminDrawer, AdminInput, AdminTextarea, CheckRow, DRAWER_PRIMARY, DRAWER_SECONDARY, DragList, LabeledField } from "./FieldsAdminUi";

/** Add / edit section drawer (MA AdminSectionDrawer). `sectionId` null = new custom section. */
export function FieldsAdminSectionDrawer({ open, onClose, sectionId, canEdit }: { open: boolean; onClose: () => void; sectionId: string | null; canEdit: boolean }) {
  const fields = useFields();
  const sections = useSections();
  const existing = sectionId ? sections.find((s) => s.id === sectionId) : undefined;
  const isSystem = existing?.source === "system";
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [keys, setKeys] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [pq, setPq] = useState("");

  useEffect(() => {
    if (!open) return;
    const s = sectionId ? getSectionById(sectionId) : undefined;
    setTitle(s?.title ?? "");
    setDesc(s?.description ?? "");
    setKeys(s?.fieldKeys ?? []);
    setCollapsed(s ? s.collapsedByDefault : true); // new sections are collapsed by default
    setErr(null);
    setPicker(false);
    setPq("");
  }, [open, sectionId]);

  const ro = !canEdit;
  const available = useMemo(() => {
    const q = pq.trim().toLowerCase();
    return fields.filter((f) => !keys.includes(f.key) && (!q || f.label.toLowerCase().includes(q) || f.key.toLowerCase().includes(q)));
  }, [fields, keys, pq]);

  const save = () => {
    if (!isSystem && !title.trim()) {
      setErr("Section name is required.");
      return;
    }
    if (!existing) {
      const s = createSection({ title, description: desc, fieldKeys: keys, collapsedByDefault: collapsed });
      if (!s) {
        setErr("Section name is required.");
        return;
      }
      recordAudit({ module: "Fields", action: "created", target: `Section: ${s.title}`, summary: `Created section "${s.title}" with ${s.fieldKeys.length} field(s)`, after: s });
      toast(`Section "${s.title}" created`);
      onClose();
      return;
    }
    const before = existing;
    if (isSystem) updateSection(existing.id, { collapsedByDefault: collapsed });
    else updateSection(existing.id, { title, description: desc, collapsedByDefault: collapsed });
    for (const k of existing.fieldKeys) if (!keys.includes(k)) removeFieldFromSection(existing.id, k);
    for (const k of keys) if (!existing.fieldKeys.includes(k)) addFieldToSection(existing.id, k);
    reorderSectionFields(existing.id, keys);
    recordAudit({ module: "Fields", action: "updated", target: `Section: ${before.title}`, summary: `Updated section "${isSystem ? before.title : title.trim()}"`, before, after: getSectionById(existing.id) });
    toast(`Section "${isSystem ? before.title : title.trim()}" updated`);
    onClose();
  };

  return (
    <AdminDrawer
      open={open}
      onClose={onClose}
      title={!existing ? "New Section" : isSystem ? "System Section" : ro ? "View Section" : "Edit Section"}
      subtitle="Sections group fields in the claim drawer"
      headerRight={isSystem ? <Badge tone="gray"><Lock className="w-3 h-3" /> System</Badge> : undefined}
      footer={
        <>
          <span />
          <div className="flex items-center gap-2">
            <button type="button" className={DRAWER_SECONDARY} onClick={onClose}>
              {ro ? "Close" : "Cancel"}
            </button>
            {!ro && (
              <button type="button" className={DRAWER_PRIMARY} onClick={save}>
                {existing ? "Save Changes" : "Create Section"}
              </button>
            )}
          </div>
        </>
      }
    >
      {isSystem && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-800 flex gap-2">
          <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>
            <b>System section.</b> Its name and description are fixed and it cannot be deleted. You can change which fields it holds, their order, and whether it starts collapsed.
          </span>
        </div>
      )}
      <fieldset disabled={ro} className="space-y-5 min-w-0">
        <LabeledField label="Section Name" required error={err}>
          <AdminInput autoFocus={!existing} disabled={isSystem} value={title} onChange={(v) => { setTitle(v); setErr(null); }} placeholder="e.g. Insurance Details" error={!!err} />
        </LabeledField>
        <LabeledField label="Description">
          <AdminTextarea disabled={isSystem} rows={2} value={desc} onChange={setDesc} placeholder="Briefly describe what this section contains" />
        </LabeledField>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] font-bold text-[#475569] uppercase tracking-wider">Fields in this section ({keys.length} selected)</label>
            {!ro && (
              <button type="button" onClick={() => setPicker(!picker)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline cursor-pointer">
                <Plus className="w-3 h-3" /> Add fields
              </button>
            )}
          </div>
          {picker && (
            <div className="mb-2 rounded-xl border border-[#E2E8F0] bg-white p-2.5 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Available Fields</p>
              <AdminInput value={pq} onChange={setPq} placeholder="Search fields..." />
              <div className="max-h-48 overflow-y-auto space-y-0.5">
                {available.length === 0 && <p className="text-[11px] text-slate-400 px-1 py-2">No fields available.</p>}
                {available.map((f) => {
                  const sec = getSectionOfField(f.key);
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setKeys((k) => [...k, f.key])}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100 text-left cursor-pointer"
                    >
                      <span className="text-xs text-[#1E293B] truncate">{f.label}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        {sec && sec.id !== existing?.id && <span className="text-[10px] text-slate-400">moves from {sec.title}</span>}
                        <span className="font-mono text-[10px] text-slate-400">{f.key}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {keys.length === 0 ? (
            <p className="text-[11px] text-slate-400 rounded-xl border border-dashed border-[#E2E8F0] px-3 py-4 text-center">No fields added yet. Click "Add fields" above.</p>
          ) : (
            <DragList
              disabled={ro}
              items={keys}
              getKey={(k) => k}
              onChange={setKeys}
              render={(k) => (
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="text-xs text-[#1E293B] truncate block">{getFieldByKey(k)?.label ?? k}</span>
                    <span className="font-mono text-[10px] text-slate-400">{k}</span>
                  </span>
                  {!ro && (
                    <button type="button" aria-label="Remove from section" className="text-slate-400 hover:text-red-600 cursor-pointer" onClick={() => setKeys((x) => x.filter((y) => y !== k))}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            />
          )}
        </div>

        <Accordion title="Section Settings">
          <CheckRow checked={collapsed} onChange={setCollapsed} label="Collapsed by default" hint="The section starts folded in the claim drawer; people can still open it." />
        </Accordion>
      </fieldset>
    </AdminDrawer>
  );
}
