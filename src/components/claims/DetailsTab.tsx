import { useEffect, useState } from "react";
import {
  AddSectionButton,
  Badge,
  Button,
  FieldGrid,
  FormField,
  FIELD_LABEL,
  INPUT_BOX,
  INPUT_TEXT,
  Modal,
  SectionCard,
  type FieldDef,
} from "../../kit";
import type { Persona } from "../../data/refdata";
import { STAFF, WORKERS, clinicById, payerById, staffById } from "../../data/refdata";
import type { ClaimCase } from "../../data/types";
import { BALL_LABEL, STAGE_LABEL } from "../../data/queues";
import { PLAYBOOKS } from "../../data/playbooks";
import { canEditFields } from "../../data/permissions";
import { FIELD_TYPES, addField, addSection, setCustomValue, useCustomValues, useSchema, type CustomField, type FieldType } from "../../data/customFields";
import { assignCases, updateCase } from "../../data/store";
import { currencyOf } from "../../lib/format";
import { toast } from "../ui";

interface Props {
  c: ClaimCase;
  persona: Persona;
  /** Lead or the assignee: may edit policy no., service, amount and custom fields. */
  canEditCase: boolean;
  lead: boolean;
  /** Tells the drawer that a modal is open on top of it (so Esc only closes the modal). */
  onOverlay?: (open: boolean) => void;
}

/** Built-in fields edited from the drawer are stored as overlays next to the custom values (key bi_<id>). */
export const OVERLAY = (id: string) => `bi_${id}`;

const dateInput = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Details tab: MA-style sections from useSchema(), 2-column fields, + Add Field / + Add Section for the team lead. */
export default function DetailsTab({ c, persona, canEditCase, lead, onOverlay }: Props) {
  const schema = useSchema();
  const values = useCustomValues(c.id);
  const [fieldFor, setFieldFor] = useState<string | null>(null);
  const [sectionOpen, setSectionOpen] = useState(false);
  const editFields = canEditFields(persona);
  const overlayOpen = fieldFor !== null || sectionOpen;
  useEffect(() => {
    onOverlay?.(overlayOpen);
    return () => onOverlay?.(false);
  }, [overlayOpen, onOverlay]);

  const cur = currencyOf(c);
  const payer = payerById(c.payerId);
  const clinic = clinicById(c.clinicId);
  const ov = (id: string, base: unknown) => (values[OVERLAY(id)] !== undefined && values[OVERLAY(id)] !== "" ? values[OVERLAY(id)] : base);
  const setOv = (id: string) => (v: unknown) => setCustomValue(c.id, OVERLAY(id), v);

  const ownerOptions = STAFF.filter((s) => WORKERS.some((w) => w.id === s.id) || s.id === c.assignedTo).map((s) => ({ label: s.name, value: s.id }));

  /** Real case data for built-in fields. `edit` is set only where the viewer may change it. */
  const builtin = (id: string): { def?: Partial<FieldDef>; value: unknown; onChange?: (v: any) => void } | null => {
    switch (id) {
      case "patient": return { value: c.patient };
      case "policyNo": return { value: c.policyNo, onChange: canEditCase ? (v: unknown) => updateCase(c.id, { policyNo: String(v ?? "") }) : undefined, def: { helper: canEditCase ? undefined : "Editable by the team lead or the assignee" } };
      case "payer": return { value: `${payer.name} (${payer.kind})` };
      case "clinic": return { value: clinic.name };
      case "doctor": return { value: c.doctor };
      case "service": return { value: c.service, onChange: canEditCase ? (v: unknown) => updateCase(c.id, { service: String(v ?? "") }) : undefined, def: { span: 2 } };
      case "amount": return { value: c.amount, onChange: canEditCase ? (v: unknown) => updateCase(c.id, { amount: Number(v) || 0 }) : undefined, def: { currency: cur } };
      case "claimType": return { value: clinic.country === "India" ? c.claimType ?? "Cashless" : c.secondary ? "US, secondary claim" : "US, primary claim" };
      case "raisedAt": return { value: dateInput(c.raisedAt) };
      case "assignedTo":
        return {
          value: c.assignedTo ?? "",
          def: { type: "select", options: ownerOptions, placeholder: "Unassigned", helper: lead ? undefined : "Only the team lead assigns cases" },
          onChange: lead
            ? (v: string) => {
                assignCases([c.id], v || null);
                const who = staffById(v || null)?.name;
                toast(who ? `Assigned to ${who}` : "Case unassigned");
              }
            : undefined,
        };
      case "preauthRef": return { value: c.preauth?.ref ?? "", def: { helper: "Set when you request pre-auth" } };
      case "preauthApproved": return { value: c.preauth?.approved ?? "", def: { currency: cur } };
      case "submissionChannel": return { value: c.submission?.channel ?? "", def: { helper: "Set when you mark submitted" } };
      case "submissionRef": return { value: c.submission?.ref ?? "" };
      default: return null;
    }
  };

  const renderField = (f: CustomField) => {
    if (f.builtin) {
      const b = builtin(f.id);
      if (b) {
        const def: FieldDef = { id: f.id, label: f.label, type: f.type as FieldType, readOnly: !b.onChange, ...b.def };
        return <FormField key={f.id} field={def} value={b.value} onChange={b.onChange ?? (() => {})} disabled={!b.onChange} />;
      }
    }
    const def: FieldDef = { id: f.id, label: f.label, type: f.type, options: f.options, required: f.required, currency: cur, span: f.type === "textarea" ? 2 : 1 };
    return <FormField key={f.id} field={def} value={values[f.id]} onChange={(v) => setCustomValue(c.id, f.id, v)} disabled={!canEditCase} />;
  };

  const payerNote = PLAYBOOKS[c.payerId];

  return (
    <>
      <SectionCard title="Where this stands">
        <div className="space-y-3 text-xs text-slate-700">
          <p>
            <span className="font-bold text-[#1E293B]">{STAGE_LABEL[c.stage]}.</span> The ball is with{" "}
            <span className="font-bold text-[#1E293B]">{c.ball === "none" ? "no one (closed)" : BALL_LABEL[c.ball].toLowerCase()}</span>.
            {c.note ? <span className="text-slate-500"> {c.note}</span> : null}
          </p>
          {c.readiness.missing.length > 0 && (
            <div>
              <div className={FIELD_LABEL}>Still missing</div>
              <div className="flex flex-wrap gap-1.5">
                {c.readiness.missing.map((m) => (
                  <Badge key={m} tone="amber">{m}</Badge>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-xl bg-slate-50 border border-[#E2E8F0] p-3">
            <div className={FIELD_LABEL}>Playbook: {payer.name}</div>
            <p className="text-slate-600">
              Submit by {payer.channel.toLowerCase()}. Usual turnaround {payer.tatDays} days; chase when it passes.
              {payer.country === "India" ? " Cashless pre-auth is expected within 1 hour." : " Check eligibility on the payer portal before the visit."}
              {payerNote?.extraDocs?.length ? ` Also needs: ${payerNote.extraDocs.join("; ")}.` : ""}
            </p>
          </div>
        </div>
      </SectionCard>

      {schema.map((s) => {
        const fields = s.fields.filter((f) => !f.hidden);
        return (
          <SectionCard key={s.id} title={s.title} onAddField={editFields ? () => setFieldFor(s.id) : undefined}>
            {fields.length === 0 ? (
              <p className="text-xs text-slate-400">No fields in this section yet.</p>
            ) : (
              <FieldGrid cols={2}>{fields.map(renderField)}</FieldGrid>
            )}
          </SectionCard>
        );
      })}

      {editFields && <AddSectionButton onClick={() => setSectionOpen(true)} />}

      <AddFieldModal sectionId={fieldFor} sectionTitle={schema.find((s) => s.id === fieldFor)?.title} onClose={() => setFieldFor(null)} />
      <AddSectionModal isOpen={sectionOpen} onClose={() => setSectionOpen(false)} />
    </>
  );
}

/** Small kit Modal: name the field, pick its type and (for dropdowns) the options. */
function AddFieldModal({ sectionId, sectionTitle, onClose }: { sectionId: string | null; sectionTitle?: string; onClose: () => void }) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState<FieldType>("text");
  const [options, setOptions] = useState("");
  const [required, setRequired] = useState(false);
  const hasOptions = type === "select" || type === "multiselect";
  const opts = options.split(/[\n,]/).map((o) => o.trim()).filter(Boolean);
  const ok = label.trim().length > 0 && (!hasOptions || opts.length > 0);

  const reset = () => {
    setLabel("");
    setType("text");
    setOptions("");
    setRequired(false);
  };
  const close = () => {
    reset();
    onClose();
  };
  const submit = () => {
    if (!sectionId || !ok) return;
    addField(sectionId, { label: label.trim(), type, required, ...(hasOptions ? { options: opts } : {}) });
    toast(`Field "${label.trim()}" added to ${sectionTitle ?? "the section"}`);
    close();
  };

  return (
    <Modal
      isOpen={!!sectionId}
      onClose={close}
      title="Add field"
      maxWidth="custom-field"
      footer={
        <>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!ok} onClick={submit}>Add Field</Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-xs text-slate-400 -mt-2">Added to {sectionTitle}. It appears on every claim.</p>
        <div>
          <label className={FIELD_LABEL}>Field name</label>
          <div className={INPUT_BOX}>
            <input autoFocus className={INPUT_TEXT} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. TPA case number" />
          </div>
        </div>
        <div>
          <label className={FIELD_LABEL}>Type</label>
          <div className={INPUT_BOX}>
            <select className={`${INPUT_TEXT} cursor-pointer`} value={type} onChange={(e) => setType(e.target.value as FieldType)}>
              {FIELD_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
        </div>
        {hasOptions && (
          <div>
            <label className={FIELD_LABEL}>Options</label>
            <div className={`${INPUT_BOX} items-start`}>
              <textarea rows={3} className={`${INPUT_TEXT} resize-none`} value={options} onChange={(e) => setOptions(e.target.value)} placeholder="One per line, or comma separated" />
            </div>
          </div>
        )}
        <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer select-none">
          <input type="checkbox" className="w-3.5 h-3.5 accent-[#1E293B]" checked={required} onChange={(e) => setRequired(e.target.checked)} />
          Required
        </label>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function AddSectionModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const close = () => {
    setTitle("");
    onClose();
  };
  const submit = () => {
    if (!title.trim()) return;
    addSection(title);
    toast(`Section "${title.trim()}" added`);
    close();
  };
  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="Add section"
      maxWidth="md-plus"
      footer={
        <>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!title.trim()} onClick={submit}>Add Section</Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className={FIELD_LABEL}>Section name</label>
        <div className={INPUT_BOX}>
          <input autoFocus className={INPUT_TEXT} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Appeal details" />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
