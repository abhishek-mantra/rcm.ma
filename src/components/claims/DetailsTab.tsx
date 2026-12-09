import { useEffect, useMemo, useRef, useState } from "react";
import { EyeOff, GripVertical } from "lucide-react";
import { AddSectionButton, Badge, FIELD_LABEL, SectionCard } from "../../kit";
import type { Persona } from "../../data/refdata";
import { STAFF, WORKERS, clinicById, payerById } from "../../data/refdata";
import type { ClaimCase } from "../../data/types";
import { BALL_LABEL } from "../../data/queues";
import { PLAYBOOKS } from "../../data/playbooks";
import { canAssign, canEditFields, isViewOnly } from "../../data/permissions";
import { assignCases, setFieldValues } from "../../data/store";
import { getFieldValue, getMissingRequired } from "../../data/claimFields";
import { stageLabel, usePipeline } from "../../data/pipeline";
import {
  addFieldToSection, deleteSection, isFieldVisibleToRole, reorderSectionFields, reorderSections, updateSection,
  useFields, useLayoutPrefs, useSections, type FieldDef,
} from "../../data/registry";
import { currencyOf } from "../../lib/format";
import { toast } from "../ui";
import AddFieldDrawer from "./AddFieldDrawer";
import AddSectionModal from "./AddSectionModal";
import SectionCardDrag, { AutoField, type Dnd } from "./SectionCardDrag";
import SelectFieldsModal from "./SelectFieldsModal";

interface Props {
  c: ClaimCase;
  persona: Persona;
  /** Lead or the assignee: may edit field values. */
  canEditCase: boolean;
  lead: boolean;
  /** Reports whether a modal/drawer is open on top of the claim drawer. */
  onOverlay?: (open: boolean) => void;
  cols?: number;
}

/** Bindings whose value is owned by the claim itself (editing them here would diverge from the header and the table). */
const LOCKED_BINDINGS = new Set(["patient", "payerId", "clinicId", "doctor", "claimType", "raisedAt", "preauth.approved", "submission.channel"]);

/** Overview: registry-driven, draggable sections with inline autosave. */
export default function DetailsTab({ c, persona, canEditCase, lead, onOverlay, cols = 2 }: Props) {
  const sections = useSections();
  const fields = useFields();
  const stages = usePipeline();
  const layout = useLayoutPrefs(persona.userId);
  const dnd = useRef<Dnd>({ section: null, field: null });
  const [selectFor, setSelectFor] = useState<string | null>(null);
  const [createFor, setCreateFor] = useState<string | null | undefined>(undefined); // undefined = closed
  const [sectionOpen, setSectionOpen] = useState(false);
  const canEdit = canEditCase && !isViewOnly(persona);
  const canLayout = canEditFields(persona) && !isViewOnly(persona);
  const overlay = selectFor !== null || createFor !== undefined || sectionOpen;
  useEffect(() => {
    onOverlay?.(overlay);
    return () => onOverlay?.(false);
  }, [overlay, onOverlay]);

  const cur = currencyOf(c);
  const payer = payerById(c.payerId);
  const byKey = useMemo(() => new Map(fields.map((f) => [f.key, f])), [fields]);

  // Required for the current or the next stage glows amber.
  const needed = useMemo(() => {
    const i = stages.findIndex((s) => s.id === c.stage);
    const next = i >= 0 ? stages[i + 1]?.id : undefined;
    const keys = new Set(getMissingRequired(c, c.stage).map((m) => m.key));
    if (next) getMissingRequired(c, next).forEach((m) => keys.add(m.key));
    return keys;
  }, [c, stages]);

  const ownerOptions = STAFF.filter((s) => WORKERS.some((w) => w.id === s.id) || s.id === c.assignedTo).map((s) => ({ label: s.name, value: s.id }));

  const commit = (key: string, v: unknown) => {
    if (key === "assignedTo") {
      assignCases([c.id], v ? String(v) : null);
      return;
    }
    setFieldValues(c.id, { [key]: v });
  };

  const fieldEditable = (f: FieldDef) => {
    if (!canEdit || f.readOnly) return false;
    if (f.systemBinding === "assignedTo") return lead || canAssign(persona);
    return !(f.systemBinding && LOCKED_BINDINGS.has(f.systemBinding));
  };

  const moveField = (toSection: string, beforeKey: string | null) => {
    const d = dnd.current.field;
    if (!d) return;
    const to = sections.find((s) => s.id === toSection);
    if (!to) return;
    if (d.from === toSection) {
      const keys = to.fieldKeys.filter((k) => k !== d.key);
      const idx = beforeKey ? keys.indexOf(beforeKey) : keys.length;
      keys.splice(idx < 0 ? keys.length : idx, 0, d.key);
      reorderSectionFields(toSection, keys);
    } else {
      const idx = beforeKey ? to.fieldKeys.indexOf(beforeKey) : undefined;
      addFieldToSection(toSection, d.key, idx === undefined || idx < 0 ? undefined : idx);
    }
    toast("Field reordered");
  };

  const reorder = (draggedId: string, beforeId: string) => {
    const ids = sections.map((s) => s.id).filter((i) => i !== draggedId);
    ids.splice(Math.max(0, ids.indexOf(beforeId)), 0, draggedId);
    reorderSections(ids);
    toast("Sections reordered");
  };

  const payerNote = PLAYBOOKS[c.payerId];
  const selectedSection = sections.find((s) => s.id === (selectFor ?? createFor));

  return (
    <>
      <SectionCard title="Where this stands">
        <div className="space-y-3 text-xs text-slate-700">
          <p>
            <span className="font-bold text-[#1E293B]">{stageLabel(c.stage)}.</span> The ball is with{" "}
            <span className="font-bold text-[#1E293B]">{c.ball === "none" ? "no one (closed)" : BALL_LABEL[c.ball].toLowerCase()}</span>.
            {c.note ? <span className="text-slate-500"> {c.note}</span> : null}
          </p>
          {c.readiness.missing.length > 0 && (
            <div>
              <div className={FIELD_LABEL}>Still missing</div>
              <div className="flex flex-wrap gap-1.5">{c.readiness.missing.map((m) => <Badge key={m} tone="amber">{m}</Badge>)}</div>
            </div>
          )}
          <div className="rounded-xl border border-[#E2E8F0] bg-slate-50 p-3">
            <div className={FIELD_LABEL}>Playbook: {payer.name}</div>
            <p className="text-slate-600">
              Submit by {payer.channel.toLowerCase()}. Usual turnaround {payer.tatDays} days; chase when it passes.
              {payer.country === "India" ? " Cashless pre-auth is expected within 1 hour." : " Check eligibility on the payer portal before the visit."}
              {payerNote?.extraDocs?.length ? ` Also needs: ${payerNote.extraDocs.join("; ")}.` : ""}
            </p>
          </div>
        </div>
      </SectionCard>

      {sections.map((s) => {
        const keys = layout.visibleKeys(s).filter((k) => {
          const f = byKey.get(k);
          return f && isFieldVisibleToRole(f, persona.id);
        });
        return (
          <SectionCardDrag
            key={s.id}
            section={s}
            collapsed={layout.isCollapsed(s)}
            onToggle={() => layout.setCollapsed(s.id, !layout.isCollapsed(s))}
            canLayout={canLayout}
            dnd={dnd}
            onReorderSections={reorder}
            onDropField={moveField}
            onRename={(t) => { if (updateSection(s.id, { title: t })) toast("Section renamed"); }}
            onDelete={() => { if (window.confirm(`Delete section "${s.title}"? Its fields stay available in Select Fields.`)) { deleteSection(s.id); toast(`Section "${s.title}" deleted`); } }}
            onAddField={() => setSelectFor(s.id)}
            hiddenCount={s.fieldKeys.length - layout.visibleKeys(s).length}
            onShowHidden={() => s.fieldKeys.forEach((k) => layout.isHidden(s.id, k) && layout.setFieldHidden(s.id, k, false))}
          >
            {keys.length === 0 ? (
              <p className="text-xs text-slate-400">No fields in this section yet.</p>
            ) : (
              <div className="grid gap-x-4 gap-y-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                {keys.map((k) => {
                  const f0 = byKey.get(k)!;
                  const f: FieldDef = needed.has(k) ? { ...f0, required: true } : f0;
                  const isAssign = f.systemBinding === "assignedTo";
                  return (
                    <div
                      key={k}
                      className={`group relative ${f.inputType === "paragraph" || f.inputType === "file" || f.inputType === "multiselect" ? "col-span-full" : ""}`}
                      onDragOver={(e) => { if (dnd.current.field) e.preventDefault(); }}
                      onDrop={(e) => { if (dnd.current.field) { e.preventDefault(); e.stopPropagation(); moveField(s.id, k); dnd.current = { section: null, field: null }; } }}
                    >
                      <div className="absolute -top-0.5 right-0 z-10 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                        <button type="button" title="Hide this field (only for you)" onClick={() => layout.setFieldHidden(s.id, k, true)} className="cursor-pointer text-slate-300 hover:text-slate-600"><EyeOff className="h-3 w-3" /></button>
                        {canLayout && (
                          <span
                            draggable
                            title="Drag to reorder"
                            onDragStart={(e) => {
                              dnd.current = { section: null, field: { key: k, from: s.id } };
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", k);
                              const host = (e.currentTarget as HTMLElement).closest(".group");
                              if (host) e.dataTransfer.setDragImage(host, 0, 0);
                            }}
                            onDragEnd={() => (dnd.current = { section: null, field: null })}
                            className="cursor-grab text-slate-300 hover:text-slate-600"
                          ><GripVertical className="h-3.5 w-3.5" /></span>
                        )}
                      </div>
                      <AutoField
                        def={f}
                        value={getFieldValue(c, k)}
                        canEdit={fieldEditable(f)}
                        highlight={needed.has(k)}
                        currency={cur}
                        userOptions={isAssign ? ownerOptions : undefined}
                        commit={commit}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCardDrag>
        );
      })}

      {canLayout && <AddSectionButton onClick={() => setSectionOpen(true)} />}

      {selectFor && selectedSection && (
        <SelectFieldsModal sectionId={selectFor} sectionTitle={selectedSection.title} onClose={() => setSelectFor(null)} onCreate={() => { setCreateFor(selectFor); setSelectFor(null); }} />
      )}
      {createFor !== undefined && <AddFieldDrawer sectionId={createFor ?? undefined} onClose={() => setCreateFor(undefined)} />}
      {sectionOpen && <AddSectionModal onClose={() => setSectionOpen(false)} />}
    </>
  );
}
