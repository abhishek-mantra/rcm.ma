import { useEffect, useMemo, useState } from "react";
import { Lock, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { Badge, FieldInput, FIELD_LABEL, toast } from "../../kit";
import { usePipeline } from "../../data/pipeline";
import { recordAudit } from "../../data/audit";
import { CLINICS, PAYERS, STAFF } from "../../data/refdata";
import {
  CURRENCIES,
  INPUT_TYPES,
  ROLE_OPTIONS,
  addFieldToSection,
  createField,
  deleteField,
  getFieldByKey,
  getSectionOfField,
  inputTypeLabel,
  removeFieldFromSection,
  resetFieldOverrides,
  updateField,
  useSections,
  validateFieldDefinition,
  type FieldConfig,
  type FieldDef,
  type InputType,
} from "../../data/registry";
import {
  Accordion,
  AdminDrawer,
  AdminInput,
  AdminSelect,
  AdminTextarea,
  CheckRow,
  ConfirmModal,
  DRAWER_DANGER,
  DRAWER_PRIMARY,
  DRAWER_SECONDARY,
  DragList,
  LabeledField,
} from "./FieldsAdminUi";

interface Draft {
  label: string;
  inputType: InputType;
  placeholder: string;
  tooltip: string;
  helpText: string;
  defaultValue: unknown;
  options: string[];
  allowAddOptions: boolean;
  config: FieldConfig;
  required: boolean;
  requiredStages: string[]; // [] = all stages
  visibility: "all" | string[];
  sectionId: string;
}

const TEXTY: InputType[] = ["text", "paragraph", "email", "tel", "link"];
const GROUPS = Array.from(new Set(INPUT_TYPES.map((t) => t.group)));

const numOrUndef = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? undefined : Number(s));

function toDraft(def: FieldDef | undefined, sectionId: string): Draft {
  return {
    label: def?.label ?? "",
    inputType: def?.inputType ?? "text",
    placeholder: def?.placeholder ?? "",
    tooltip: def?.tooltip ?? "",
    helpText: def?.helpText ?? "",
    defaultValue: def?.defaultValue,
    options: def?.options ?? [],
    allowAddOptions: !!def?.allowAddOptions,
    config: { ...(def?.config ?? {}) },
    required: !!def?.required,
    requiredStages: def?.requiredStages ?? [],
    visibility: def?.visibility ?? "all",
    sectionId,
  };
}

/** Add / edit field drawer (MA AdminFieldDrawer). `fieldKey` null = new field. System fields open the restricted override view. */
export function FieldsAdminFieldDrawer({ open, onClose, fieldKey, canEdit, initialSectionId }: { open: boolean; onClose: () => void; fieldKey: string | null; canEdit: boolean; initialSectionId?: string }) {
  const stages = usePipeline();
  const sections = useSections();
  const existing = fieldKey ? getFieldByKey(fieldKey) : undefined;
  const isSystem = existing?.source === "system";
  const [draft, setDraft] = useState<Draft>(() => toDraft(existing, ""));
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [optText, setOptText] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (!open) return;
    const def = fieldKey ? getFieldByKey(fieldKey) : undefined;
    setDraft(toDraft(def, def ? getSectionOfField(def.key)?.id ?? "" : initialSectionId ?? ""));
    setError(null);
    setTouched(false);
    setOptText("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fieldKey]);

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const setCfg = (p: Partial<FieldConfig>) => setDraft((d) => ({ ...d, config: { ...d.config, ...p } }));
  const ro = !canEdit;
  const typeLocked = ro || isSystem;
  const configLocked = ro || isSystem;

  const t = draft.inputType;
  const isList = t === "list" || t === "multiselect";
  const isNum = t === "number" || t === "money";
  const isDate = t === "date" || t === "datetime";

  const candidate = useMemo(() => buildInput(draft), [draft]);
  const liveError = touched ? validateFieldDefinition(candidate) : null;
  const shownError = error ?? liveError;

  const previewDef: FieldDef = {
    id: "preview",
    module: "claim",
    key: existing?.key ?? "preview",
    label: draft.label.trim() || "Field name",
    inputType: t,
    required: draft.required,
    requiredStages: draft.requiredStages,
    placeholder: draft.placeholder || undefined,
    tooltip: draft.tooltip || undefined,
    helpText: draft.helpText || undefined,
    defaultValue: draft.defaultValue,
    options: draft.options,
    allowAddOptions: draft.allowAddOptions,
    config: candidate.config ?? {},
    source: "custom",
    visibility: "all",
    createdAt: 0,
  };

  const addOption = () => {
    const v = optText.trim();
    if (v && !draft.options.some((o) => o.toLowerCase() === v.toLowerCase())) set({ options: [...draft.options, v] });
    setOptText("");
  };

  const save = () => {
    setTouched(true);
    const err = validateFieldDefinition(candidate);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    if (!existing) {
      const def = createField(candidate, { sectionId: draft.sectionId || undefined });
      if (!def) {
        setError("Could not create the field");
        return;
      }
      recordAudit({ module: "Fields", action: "created", target: `Field: ${def.label}`, summary: `Created field "${def.label}" (${inputTypeLabel(def.inputType)})`, after: def });
      toast(`Field "${def.label}" created`);
      onClose();
      return;
    }
    const before = existing;
    const patch: Partial<FieldDef> = isSystem
      ? { label: draft.label.trim(), required: draft.required, requiredStages: draft.requiredStages, placeholder: draft.placeholder || undefined, tooltip: draft.tooltip || undefined, defaultValue: draft.defaultValue }
      : candidate;
    if (!updateField(existing.key, patch)) {
      setError("Could not save the field");
      return;
    }
    const curSec = getSectionOfField(existing.key)?.id ?? "";
    if (draft.sectionId !== curSec) {
      if (draft.sectionId) addFieldToSection(draft.sectionId, existing.key);
      else if (curSec) removeFieldFromSection(curSec, existing.key);
    }
    const after = getFieldByKey(existing.key);
    recordAudit({ module: "Fields", action: "updated", target: `Field: ${before.label}`, summary: `Updated ${isSystem ? "system " : ""}field "${draft.label.trim()}"`, before, after });
    toast(`Field "${draft.label.trim()}" updated`);
    onClose();
  };

  const doDelete = () => {
    if (!existing || isSystem) return;
    const before = existing;
    if (deleteField(existing.key)) {
      recordAudit({ module: "Fields", action: "deleted", target: `Field: ${before.label}`, summary: `Deleted field "${before.label}"`, before });
      toast(`Field "${before.label}" deleted`);
    }
    setConfirmDel(false);
    onClose();
  };

  const allStages = draft.requiredStages.length === 0 || draft.requiredStages.includes("all");
  const stageCount = allStages ? stages.length : draft.requiredStages.filter((s) => stages.some((x) => x.id === s)).length;
  const toggleStage = (id: string) => {
    const base = allStages ? stages.map((s) => s.id as string) : draft.requiredStages;
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    set({ requiredStages: next.length === stages.length ? [] : next });
  };

  const roleAll = draft.visibility === "all";
  const roles = roleAll ? [] : (draft.visibility as string[]);

  return (
    <>
      <AdminDrawer
        open={open}
        onClose={onClose}
        title={!existing ? "New Field" : isSystem ? "System Field" : ro ? "View Field" : "Edit Field"}
        subtitle={isSystem ? "System · Non-deletable" : existing ? `Key: ${existing.key}` : "Fields appear in the claim drawer sections"}
        headerRight={isSystem ? <Badge tone="gray"><Lock className="w-3 h-3" /> System</Badge> : undefined}
        footer={
          <>
            <div>
              {existing && !isSystem && canEdit && (
                <button type="button" className={DRAWER_DANGER} onClick={() => setConfirmDel(true)}>
                  Delete
                </button>
              )}
              {isSystem && canEdit && (
                <button
                  type="button"
                  className={DRAWER_SECONDARY}
                  onClick={() => {
                    if (resetFieldOverrides(existing!.key)) {
                      recordAudit({ module: "Fields", action: "reset", target: `Field: ${existing!.label}`, summary: `Reset overrides of system field "${existing!.label}"` });
                      toast("Overrides reset");
                    }
                    onClose();
                  }}
                >
                  Reset overrides
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className={DRAWER_SECONDARY} onClick={onClose}>
                {ro ? "Close" : "Cancel"}
              </button>
              {!ro && (
                <button type="button" className={DRAWER_PRIMARY} disabled={!draft.label.trim()} onClick={save}>
                  {existing ? "Save Changes" : "Create Field"}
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
              <b>System Field.</b> Built into RCM.MA and cannot be deleted. You can override the name, required rules, placeholder, tool tip and default. Type, key and data binding are read-only.
            </span>
          </div>
        )}
        {ro && !isSystem && <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">You have view-only access. Ask a team lead to change fields.</div>}

        <fieldset disabled={ro} className="space-y-5 min-w-0">
          <LabeledField label="Field Name" required error={shownError && /name|Field name/i.test(shownError) ? shownError : null}>
            <AdminInput autoFocus={!existing} value={draft.label} onChange={(v) => set({ label: v })} placeholder="e.g. Policy Coverage" error={!!shownError && /name/i.test(shownError)} onEnter={save} />
          </LabeledField>

          <div>
            <label className={FIELD_LABEL}>Field Type</label>
            <div className="space-y-2.5">
              {GROUPS.map((g) => (
                <div key={g}>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">{g}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {INPUT_TYPES.filter((x) => x.group === g).map((x) => (
                      <button
                        key={x.value}
                        type="button"
                        disabled={typeLocked}
                        onClick={() => set({ inputType: x.value, defaultValue: undefined })}
                        className={clsx(
                          "px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors",
                          draft.inputType === x.value ? "bg-[#1E293B] border-[#1E293B] text-white" : "bg-white border-[#E2E8F0] text-slate-600 hover:bg-slate-50",
                          typeLocked ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                        )}
                      >
                        {x.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Per-type panel */}
          {(isList || isNum || TEXTY.includes(t) || t === "rating" || isDate || t === "yes_no" || t === "user" || t === "payer" || t === "clinic" || t === "file") && (
            <div className="rounded-xl border border-[#E2E8F0] bg-slate-50/60 p-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">{inputTypeLabel(t)} settings</p>

              {isList && (
                <>
                  <LabeledField label={`Options (${draft.options.length})`}>
                    {draft.options.length === 0 ? (
                      <p className="text-[11px] text-slate-400 mb-2">No options yet. Add the choices people can pick from.</p>
                    ) : (
                      <div className="mb-2">
                        <DragList
                          disabled={configLocked}
                          items={draft.options}
                          getKey={(o) => o}
                          onChange={(o) => set({ options: o })}
                          render={(o) => (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-[#1E293B] truncate">{o}</span>
                              {!configLocked && (
                                <button type="button" aria-label={`Remove ${o}`} className="text-slate-400 hover:text-red-600 cursor-pointer" onClick={() => set({ options: draft.options.filter((x) => x !== o), defaultValue: draft.defaultValue === o ? undefined : draft.defaultValue })}>
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        />
                      </div>
                    )}
                    {!configLocked && (
                      <AdminInput value={optText} onChange={setOptText} placeholder="Type an option and press Enter" onEnter={addOption} />
                    )}
                    {!configLocked && (
                      <button type="button" onClick={addOption} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline cursor-pointer">
                        <Plus className="w-3 h-3" /> Add option
                      </button>
                    )}
                  </LabeledField>
                  <CheckRow disabled={configLocked} checked={draft.allowAddOptions} onChange={(v) => set({ allowAddOptions: v })} label="Allow adding options" hint="Users can add an option while filling the field if theirs is not in the list." />
                </>
              )}

              {isNum && (
                <div className="grid grid-cols-3 gap-3">
                  <LabeledField label="Min value">
                    <AdminInput type="number" disabled={configLocked} value={draft.config.min ?? ""} onChange={(v) => setCfg({ min: numOrUndef(v) })} />
                  </LabeledField>
                  <LabeledField label="Max value">
                    <AdminInput type="number" disabled={configLocked} value={draft.config.max ?? ""} onChange={(v) => setCfg({ max: numOrUndef(v) })} />
                  </LabeledField>
                  <LabeledField label="Decimals">
                    <AdminInput type="number" disabled={configLocked} value={draft.config.decimals ?? ""} onChange={(v) => setCfg({ decimals: numOrUndef(v) })} placeholder={t === "money" ? "2" : "0"} />
                  </LabeledField>
                </div>
              )}
              {t === "money" && (
                <LabeledField label="Currency">
                  <AdminSelect disabled={configLocked} value={draft.config.currency ?? "INR"} onChange={(v) => setCfg({ currency: v })}>
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </AdminSelect>
                </LabeledField>
              )}

              {TEXTY.includes(t) && (
                <LabeledField label="Max length" hint="Leave empty for no limit.">
                  <AdminInput type="number" disabled={configLocked} value={draft.config.maxLength ?? ""} onChange={(v) => setCfg({ maxLength: numOrUndef(v) })} />
                </LabeledField>
              )}

              {t === "rating" && (
                <LabeledField label="Rating scale">
                  <AdminSelect disabled={configLocked} value={String(draft.config.ratingMax ?? 5)} onChange={(v) => setCfg({ ratingMax: Number(v) as 3 | 5 | 10 })}>
                    <option value="3">3 stars</option>
                    <option value="5">5 stars</option>
                    <option value="10">10 points</option>
                  </AdminSelect>
                </LabeledField>
              )}

              {t === "yes_no" && <p className="text-[11px] text-slate-500">Shown as Yes / No pills. Click an active pill again to clear it. Set a default below.</p>}
              {t === "user" && <p className="text-[11px] text-slate-500">Bound to the team list ({STAFF.length} members). The value stored is the team member.</p>}
              {t === "payer" && <p className="text-[11px] text-slate-500">Bound to Payers &amp; TPAs ({PAYERS.length} payers). The value stored is the payer.</p>}
              {t === "clinic" && <p className="text-[11px] text-slate-500">Bound to Clinics ({CLINICS.length} clinics). The value stored is the clinic.</p>}
              {t === "file" && <p className="text-[11px] text-slate-500">File names are kept on the claim; file contents are not stored in this demo.</p>}
              {isDate && <p className="text-[11px] text-slate-500">Choose a dynamic default below: today, or today plus or minus N days.</p>}
            </div>
          )}

          {shownError && !/name/i.test(shownError) && <p className="text-[11px] text-red-600 -mt-2">{shownError}</p>}

          {!(isSystem && false) && (
            <>
              <LabeledField label="Placeholder">
                <AdminInput value={draft.placeholder} onChange={(v) => set({ placeholder: v })} placeholder="Text shown when the field is empty" />
              </LabeledField>
              <LabeledField label="Tool tip" hint="Shown as an (i) next to the label.">
                <AdminInput value={draft.tooltip} onChange={(v) => set({ tooltip: v })} placeholder="Short explanation for the person filling this in" />
              </LabeledField>
              <LabeledField label="Help text">
                <AdminTextarea disabled={isSystem} rows={2} value={draft.helpText} onChange={(v) => set({ helpText: v })} placeholder="Shown under the field" />
              </LabeledField>
            </>
          )}

          <LabeledField
            label="Default value"
            right={
              draft.defaultValue !== undefined && draft.defaultValue !== "" && !ro ? (
                <button type="button" className="text-[11px] font-semibold text-[#1456f0] hover:underline cursor-pointer" onClick={() => set({ defaultValue: undefined })}>
                  Clear
                </button>
              ) : undefined
            }
          >
            <DefaultEditor draft={draft} set={set} />
          </LabeledField>

          <Accordion
            title="Field Settings"
            defaultOpen
            badges={
              <>
                {draft.required && <Badge tone="red">Required</Badge>}
                {draft.required && <Badge tone="blue">{allStages ? "All stages" : `${stageCount} of ${stages.length}`}</Badge>}
              </>
            }
          >
            <CheckRow checked={draft.required} onChange={(v) => set({ required: v })} label="Required field" hint="Users must provide a value before the claim moves to the chosen stages." />
            {draft.required && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={FIELD_LABEL + " !mb-0"}>Required on Stages</label>
                  <span className="text-[11px] text-slate-400">{allStages ? `All stages (${stages.length})` : `${stageCount} of ${stages.length}`}</span>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] p-2.5 space-y-1.5 max-h-56 overflow-y-auto">
                  <CheckRow checked={allStages} onChange={(v) => set({ requiredStages: v ? [] : stages.slice(0, 1).map((s) => s.id as string) })} label={<b>All stages</b>} />
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1.5 border-t border-slate-100">
                    {stages.map((s) => (
                      <CheckRow key={s.id} checked={allStages || draft.requiredStages.includes(s.id as string)} onChange={() => toggleStage(s.id as string)} label={<span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: s.color }} />{s.name}</span>} />
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div>
              <label className={FIELD_LABEL}>Visibility</label>
              <div className="flex gap-4 mb-2">
                <label className={clsx("flex items-center gap-1.5 text-xs", isSystem ? "opacity-60" : "cursor-pointer")}>
                  <input type="radio" disabled={isSystem} checked={roleAll} onChange={() => set({ visibility: "all" })} className="accent-[#1E293B]" /> All users
                </label>
                <label className={clsx("flex items-center gap-1.5 text-xs", isSystem ? "opacity-60" : "cursor-pointer")}>
                  <input type="radio" disabled={isSystem} checked={!roleAll} onChange={() => set({ visibility: ["lead"] })} className="accent-[#1E293B]" /> Specific roles
                </label>
              </div>
              {!roleAll && (
                <div className="grid grid-cols-2 gap-1.5">
                  {ROLE_OPTIONS.map((r) => (
                    <CheckRow key={r.id} disabled={isSystem} checked={roles.includes(r.id)} onChange={(v) => set({ visibility: v ? [...roles, r.id] : roles.filter((x) => x !== r.id) })} label={r.label} />
                  ))}
                </div>
              )}
            </div>
          </Accordion>

          <LabeledField label="Section" hint="Where the field shows in the claim drawer. A field lives in one section.">
            <AdminSelect value={draft.sectionId} onChange={(v) => set({ sectionId: v })}>
              <option value="">No section (unplaced)</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </AdminSelect>
          </LabeledField>
        </fieldset>

        <div>
          <label className={FIELD_LABEL}>Preview</label>
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <PreviewField def={previewDef} />
          </div>
        </div>
      </AdminDrawer>
      <ConfirmModal open={confirmDel} onClose={() => setConfirmDel(false)} title="Delete field" confirmLabel="Delete field" onConfirm={doDelete}>
        <p>
          Delete field <b>"{existing?.label}"</b>? It is removed from every section and its saved values are removed from all claims. This cannot be undone.
        </p>
      </ConfirmModal>
    </>
  );
}

function PreviewField({ def }: { def: FieldDef }) {
  const [v, setV] = useState<unknown>(undefined);
  useEffect(() => setV(undefined), [def.inputType]);
  return <FieldInput def={def} value={v} onChange={setV} />;
}

function buildInput(d: Draft): Partial<FieldDef> & { label: string; inputType: InputType } {
  const t = d.inputType;
  const config: FieldConfig = {};
  const c = d.config;
  if (t === "number" || t === "money") {
    if (c.min !== undefined) config.min = c.min;
    if (c.max !== undefined) config.max = c.max;
    if (c.decimals !== undefined) config.decimals = c.decimals;
  }
  if (t === "money") config.currency = c.currency ?? "INR";
  if (TEXTY.includes(t) && c.maxLength !== undefined) config.maxLength = c.maxLength;
  if (t === "rating") config.ratingMax = c.ratingMax ?? 5;
  const dv = d.defaultValue === "" ? undefined : d.defaultValue;
  const isList = t === "list" || t === "multiselect";
  return {
    label: d.label.trim(),
    inputType: t,
    placeholder: d.placeholder.trim() || undefined,
    tooltip: d.tooltip.trim() || undefined,
    helpText: d.helpText.trim() || undefined,
    defaultValue: dv,
    options: isList ? d.options : undefined,
    allowAddOptions: isList ? d.allowAddOptions : false,
    config,
    required: d.required,
    requiredStages: d.required ? d.requiredStages : [],
    visibility: d.visibility,
  };
}

function DefaultEditor({ draft, set }: { draft: Draft; set: (p: Partial<Draft>) => void }) {
  const t = draft.inputType;
  const dv = draft.defaultValue;
  if (t === "date" || t === "datetime") {
    const s = typeof dv === "string" ? dv : "";
    const mode = s === "" ? "none" : s === "today" ? "today" : "offset";
    const m = /^today([+-])(\d+)$/.exec(s);
    const n = m ? Number(m[2]) : 7;
    const sign = m?.[1] ?? "+";
    return (
      <div className="space-y-2">
        <AdminSelect
          value={mode}
          onChange={(v) => set({ defaultValue: v === "none" ? undefined : v === "today" ? "today" : `today+${n}` })}
        >
          <option value="none">No default</option>
          <option value="today">Today</option>
          <option value="offset">Today plus / minus N days</option>
        </AdminSelect>
        {mode === "offset" && (
          <div className="flex items-center gap-2">
            <AdminSelect value={sign} onChange={(v) => set({ defaultValue: `today${v}${n}` })}>
              <option value="+">+ (after today)</option>
              <option value="-">- (before today)</option>
            </AdminSelect>
            <AdminInput type="number" value={n} onChange={(v) => set({ defaultValue: `today${sign}${Math.max(0, Math.floor(Number(v) || 0))}` })} />
            <span className="text-xs text-slate-500">days</span>
          </div>
        )}
      </div>
    );
  }
  if (t === "yes_no") {
    return (
      <AdminSelect value={typeof dv === "string" ? dv : ""} onChange={(v) => set({ defaultValue: v || undefined })}>
        <option value="">No default</option>
        <option value="Yes">Yes</option>
        <option value="No">No</option>
      </AdminSelect>
    );
  }
  if (t === "list") {
    return (
      <AdminSelect value={typeof dv === "string" ? dv : ""} onChange={(v) => set({ defaultValue: v || undefined })}>
        <option value="">No default</option>
        {draft.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </AdminSelect>
    );
  }
  if (t === "multiselect") {
    const cur = Array.isArray(dv) ? (dv as string[]) : [];
    return draft.options.length === 0 ? (
      <p className="text-[11px] text-slate-400">Add options first.</p>
    ) : (
      <div className="flex flex-wrap gap-1.5">
        {draft.options.map((o) => (
          <button key={o} type="button" onClick={() => set({ defaultValue: cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o] })} className={clsx("px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer", cur.includes(o) ? "bg-blue-50 border-blue-200 text-[#1456f0]" : "bg-white border-[#E2E8F0] text-slate-600")}>
            {o}
          </button>
        ))}
      </div>
    );
  }
  if (t === "user" || t === "payer" || t === "clinic") {
    const opts = t === "user" ? STAFF.map((x) => ({ id: x.id, name: x.name })) : t === "payer" ? PAYERS.map((x) => ({ id: x.id, name: x.name })) : CLINICS.map((x) => ({ id: x.id, name: x.name }));
    return (
      <AdminSelect value={typeof dv === "string" ? dv : ""} onChange={(v) => set({ defaultValue: v || undefined })}>
        <option value="">No default</option>
        {opts.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </AdminSelect>
    );
  }
  if (t === "file") return <p className="text-[11px] text-slate-400">Files have no default.</p>;
  if (t === "number" || t === "money" || t === "rating") {
    return <AdminInput type="number" value={typeof dv === "number" ? dv : ""} onChange={(v) => set({ defaultValue: numOrUndef(v) })} placeholder="No default" />;
  }
  return <AdminInput value={typeof dv === "string" ? dv : ""} onChange={(v) => set({ defaultValue: v })} placeholder="No default" />;
}
