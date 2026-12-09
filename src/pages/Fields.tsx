import { useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { canEditFields } from "../data/permissions";
import {
  FIELD_TYPES,
  addField,
  addSection,
  moveSection,
  removeField,
  removeSection,
  renameSection,
  resetSchema,
  updateField,
  useSchema,
  type CustomField,
  type CustomSection,
  type FieldType,
} from "../data/customFields";
import {
  AddFieldButton,
  AddSectionButton,
  Badge,
  Button,
  FIELD_LABEL,
  FieldGrid,
  FormField,
  INPUT_BOX,
  INPUT_TEXT,
  Modal,
  PageHeader,
  SectionCard,
  toast,
} from "../kit";

const typeLabel = (t: FieldType) => FIELD_TYPES.find((x) => x.value === t)?.label ?? t;
const iconBtn = "p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent";

interface Draft {
  sectionId: string;
  fieldId: string | null;
  label: string;
  type: FieldType;
  options: string[];
  required: boolean;
}

export default function Fields() {
  const { persona } = useApp();
  const schema = useSchema();
  const [selected, setSelected] = useState<string>(schema[0]?.id ?? "");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [delField, setDelField] = useState<{ sectionId: string; field: CustomField } | null>(null);
  const [delSection, setDelSection] = useState<CustomSection | null>(null);
  const [newSection, setNewSection] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!canEditFields(persona)) {
    return (
      <div className="min-h-screen bg-[#fafafa]">
        <div className="px-10 sm:px-12 py-8 w-full space-y-7">
          <PageHeader title="Sections & Fields" subtitle="Customize the sections and fields shown in the claim drawer." />
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs p-5 text-xs text-slate-600">Only the team lead can customize sections and fields.</div>
        </div>
      </div>
    );
  }

  const active = schema.find((s) => s.id === selected) ?? schema[0];

  const openNew = (sectionId: string) => setDraft({ sectionId, fieldId: null, label: "", type: "text", options: [], required: false });
  const openEdit = (sectionId: string, f: CustomField) => setDraft({ sectionId, fieldId: f.id, label: f.label, type: f.type, options: f.options ?? [], required: !!f.required });

  const saveDraft = () => {
    if (!draft || !draft.label.trim()) return;
    const hasOptions = draft.type === "select" || draft.type === "multiselect";
    const payload = { label: draft.label.trim(), type: draft.type, options: hasOptions ? draft.options : undefined, required: draft.required };
    if (draft.fieldId) updateField(draft.sectionId, draft.fieldId, payload);
    else addField(draft.sectionId, payload);
    toast(draft.fieldId ? "Field updated" : "Field added");
    setDraft(null);
  };

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title="Sections & Fields"
          subtitle="Customize the sections and fields shown in the claim drawer. Built-in fields show case data and can only be hidden."
          actions={
            <Button size="sm" variant="outline" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
            </Button>
          }
        />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
          {/* Sections */}
          <div className="space-y-5">
            {schema.map((s, i) => (
              <div key={s.id} onClick={() => setSelected(s.id)} className={clsx("rounded-2xl cursor-pointer", active?.id === s.id && "ring-2 ring-blue-500/30")}>
                <SectionCard
                  title={s.title}
                  onAddField={() => openNew(s.id)}
                  actions={
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      {s.builtin && <Badge tone="gray">Built-in</Badge>}
                      <button type="button" className={iconBtn} title="Move up" disabled={i === 0} onClick={() => moveSection(s.id, -1)}>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className={iconBtn} title="Move down" disabled={i === schema.length - 1} onClick={() => moveSection(s.id, 1)}>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className={iconBtn} title="Rename section" onClick={() => setRenaming({ id: s.id, title: s.title })}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!s.builtin && (
                        <button type="button" className={clsx(iconBtn, "hover:text-red-600")} title="Delete section" onClick={() => setDelSection(s)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  }
                >
                  {s.fields.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">No fields yet. Add the first one below.</p>
                  ) : (
                    <div className="rounded-xl border border-[#E2E8F0] overflow-hidden" onClick={(e) => e.stopPropagation()}>
                      <div className="grid grid-cols-[1fr_110px_80px_80px_88px] items-center h-8 px-3 bg-gradient-to-r from-[#181e25] to-[#2c3e50] text-white text-[11px] font-semibold" style={{ fontFamily: "Outfit, sans-serif" }}>
                        <span>Label</span>
                        <span>Type</span>
                        <span>Required</span>
                        <span>Source</span>
                        <span className="text-right">Actions</span>
                      </div>
                      {s.fields.map((f) => (
                        <div key={f.id} className={clsx("grid grid-cols-[1fr_110px_80px_80px_88px] items-center h-[32px] px-3 text-xs border-t border-[#E2E8F0] first:border-t-0 hover:bg-[#F1F5F9]", f.hidden && "opacity-50")}>
                          <span className="truncate font-medium text-slate-900">{f.label}</span>
                          <span className="text-slate-500 truncate">{typeLabel(f.type)}</span>
                          <span>{f.required ? <Badge tone="amber">Required</Badge> : <span className="text-slate-300">—</span>}</span>
                          <span>{f.builtin ? <Badge tone="navy">Built-in</Badge> : <Badge tone="blue">Custom</Badge>}</span>
                          <span className="flex justify-end items-center gap-0.5">
                            {f.builtin ? (
                              <button type="button" className={iconBtn} title={f.hidden ? "Show in drawer" : "Hide from drawer"} onClick={() => updateField(s.id, f.id, { hidden: !f.hidden })}>
                                {f.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            ) : (
                              <>
                                <button type="button" className={iconBtn} title="Edit field" onClick={() => openEdit(s.id, f)}>
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button type="button" className={clsx(iconBtn, "hover:text-red-600")} title="Delete field" onClick={() => setDelField({ sectionId: s.id, field: f })}>
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </div>
            ))}
            <AddSectionButton onClick={() => setNewSection("")} />
          </div>

          {/* Live preview */}
          <div className="lg:sticky lg:top-6 space-y-3">
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-100 bg-[#FCFCFD]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">Claim drawer preview</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">How this section renders. Hidden fields are not shown.</p>
              </div>
              <div className="p-5 bg-slate-50/50">{active && <Preview key={active.id} section={active} />}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Field editor */}
      <Modal
        isOpen={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.fieldId ? "Edit field" : "Add field"}
        maxWidth="custom-field"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={!draft?.label.trim()} onClick={saveDraft}>
              {draft?.fieldId ? "Save changes" : "Add field"}
            </Button>
          </>
        }
      >
        {draft && <FieldEditor draft={draft} onChange={setDraft} onSubmit={saveDraft} />}
      </Modal>

      {/* Add section */}
      <Modal
        isOpen={newSection !== null}
        onClose={() => setNewSection(null)}
        title="Add section"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setNewSection(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!newSection?.trim()}
              onClick={() => {
                const id = addSection(newSection ?? "");
                setSelected(id);
                setNewSection(null);
                toast("Section added");
              }}
            >
              Add section
            </Button>
          </>
        }
      >
        <label className={FIELD_LABEL}>Section title</label>
        <div className={INPUT_BOX}>
          <input autoFocus value={newSection ?? ""} onChange={(e) => setNewSection(e.target.value)} placeholder="e.g. Documents received" className={INPUT_TEXT} />
        </div>
      </Modal>

      {/* Rename section */}
      <Modal
        isOpen={!!renaming}
        onClose={() => setRenaming(null)}
        title="Rename section"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!renaming?.title.trim()}
              onClick={() => {
                if (renaming) renameSection(renaming.id, renaming.title.trim());
                setRenaming(null);
                toast("Section renamed");
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <label className={FIELD_LABEL}>Section title</label>
        <div className={INPUT_BOX}>
          <input autoFocus value={renaming?.title ?? ""} onChange={(e) => setRenaming(renaming && { ...renaming, title: e.target.value })} className={INPUT_TEXT} />
        </div>
      </Modal>

      {/* Delete field */}
      <Modal
        isOpen={!!delField}
        onClose={() => setDelField(null)}
        title="Delete field"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDelField(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (delField) removeField(delField.sectionId, delField.field.id);
                setDelField(null);
                toast("Field deleted");
              }}
            >
              Delete field
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          Delete <span className="font-semibold text-slate-900">{delField?.field.label}</span>? Values already saved on claims for this field are no longer shown. This cannot be undone.
        </p>
      </Modal>

      {/* Delete section */}
      <Modal
        isOpen={!!delSection}
        onClose={() => setDelSection(null)}
        title="Delete section"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDelSection(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (delSection) removeSection(delSection.id);
                if (delSection?.id === selected) setSelected(schema[0]?.id ?? "");
                setDelSection(null);
                toast("Section deleted");
              }}
            >
              Delete section
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          Delete <span className="font-semibold text-slate-900">{delSection?.title}</span> and its {delSection?.fields.length ?? 0} field(s)? This cannot be undone.
        </p>
      </Modal>

      {/* Reset */}
      <Modal
        isOpen={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset to defaults"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                resetSchema();
                setSelected("patient");
                setConfirmReset(false);
                toast("Sections and fields reset to defaults");
              }}
            >
              Reset
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600">This removes every custom section and field, restores hidden built-in fields and the original section order.</p>
      </Modal>
    </div>
  );
}

function Preview({ section }: { section: CustomSection }) {
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const visible = section.fields.filter((f) => !f.hidden);
  return (
    <SectionCard title={section.title}>
      {visible.length === 0 ? (
        <p className="text-xs text-slate-400">No visible fields in this section.</p>
      ) : (
        <FieldGrid>
          {visible.map((f) => (
            <FormField
              key={f.id}
              field={{ id: f.id, label: f.label, type: f.type, options: f.options, required: f.required, span: f.type === "textarea" ? 2 : 1 }}
              value={vals[f.id]}
              onChange={(v) => setVals((p) => ({ ...p, [f.id]: v }))}
            />
          ))}
        </FieldGrid>
      )}
    </SectionCard>
  );
}

function FieldEditor({ draft, onChange, onSubmit }: { draft: Draft; onChange: (d: Draft) => void; onSubmit: () => void }) {
  const [opt, setOpt] = useState("");
  const hasOptions = draft.type === "select" || draft.type === "multiselect";
  const addOpt = () => {
    const v = opt.trim();
    if (v && !draft.options.includes(v)) onChange({ ...draft, options: [...draft.options, v] });
    setOpt("");
  };
  return (
    <div className="space-y-4">
      <div>
        <label className={FIELD_LABEL}>Label</label>
        <div className={INPUT_BOX}>
          <input autoFocus value={draft.label} onChange={(e) => onChange({ ...draft, label: e.target.value })} onKeyDown={(e) => e.key === "Enter" && !hasOptions && onSubmit()} placeholder="e.g. Pre-auth reference" className={INPUT_TEXT} />
        </div>
      </div>
      <div>
        <label className={FIELD_LABEL}>Type</label>
        <div className={INPUT_BOX}>
          <select value={draft.type} onChange={(e) => onChange({ ...draft, type: e.target.value as FieldType })} className={clsx(INPUT_TEXT, "cursor-pointer")}>
            {FIELD_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {hasOptions && (
        <div>
          <label className={FIELD_LABEL}>Options</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {draft.options.map((o) => (
              <span key={o} className="inline-flex items-center gap-1 rounded-full bg-blue-50 text-[#1456f0] text-[11px] font-bold pl-2.5 pr-1.5 py-0.5">
                {o}
                <button type="button" aria-label={`Remove ${o}`} className="cursor-pointer hover:text-red-600" onClick={() => onChange({ ...draft, options: draft.options.filter((x) => x !== o) })}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {draft.options.length === 0 && <span className="text-[11px] text-slate-400">No options yet</span>}
          </div>
          <div className={INPUT_BOX}>
            <input
              value={opt}
              onChange={(e) => setOpt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addOpt();
                }
              }}
              placeholder="Type an option and press Enter"
              className={INPUT_TEXT}
            />
            <button type="button" onClick={addOpt} className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer">
              Add
            </button>
          </div>
        </div>
      )}
      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer select-none">
        <input type="checkbox" checked={draft.required} onChange={(e) => onChange({ ...draft, required: e.target.checked })} className="w-3.5 h-3.5 cursor-pointer rounded border-[1.5px] border-[#CBD5E1] accent-[#1E293B]" />
        Required
      </label>
    </div>
  );
}
