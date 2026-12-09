import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { DrawerCancelButton, DrawerSaveButton, DrawerShell, FieldGrid, FieldInput, SectionCard } from "../../kit";
import { CLINICS, PAYERS } from "../../data/refdata";
import { createManualClaim } from "../../data/store";
import { getDefaultValues, getFieldByKey, getFields, setFieldValues as setRegistryValues, useFields, validateField, isFieldValueEmpty, type FieldDef } from "../../data/registry";
import type { ClaimCase, ClaimType } from "../../data/types";
import { toast } from "../ui";

/**
 * "+ New claim": staged create. Nothing is saved until "Create claim". Uses registry system + custom fields (FieldInput),
 * defaults from the registry, inline validation and a readiness hint. Creates through store.createManualClaim.
 */

type Form = Record<string, unknown>;
const REQUIRED: { key: string; label: string }[] = [
  { key: "patient", label: "Patient" },
  { key: "clinic", label: "Clinic" },
  { key: "payer", label: "Insurer / TPA" },
  { key: "service", label: "Service / procedure" },
  { key: "amount", label: "Amount claimed" },
];

const initial = (clinicId: string): Form => ({ ...getDefaultValues(), clinic: clinicId !== "all" ? clinicId : CLINICS[0]?.id, payer: "", claimType: "Cashless", patient: "", policyNo: "", doctor: "", service: "", amount: "" });

export default function NewClaimDrawer({ isOpen, onClose, clinicId, actor, onCreated }: { isOpen: boolean; onClose: () => void; clinicId: string; actor: string; onCreated: (c: ClaimCase) => void }) {
  const fields = useFields();
  const [form, setForm] = useState<Form>(() => initial(clinicId));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setForm(initial(clinicId));
      setErrors({});
      setTouched(false);
    }
  }, [isOpen, clinicId]);

  const clinic = CLINICS.find((c) => c.id === form.clinic) ?? CLINICS[0];
  const isIndia = clinic?.country === "India";
  const payers = PAYERS.filter((p) => p.country === clinic?.country);

  const set = (key: string, v: unknown) => {
    setForm((f) => {
      const next = { ...f, [key]: v };
      if (key === "clinic") {
        const country = CLINICS.find((c) => c.id === v)?.country;
        if (!PAYERS.some((p) => p.id === next.payer && p.country === country)) next.payer = "";
      }
      return next;
    });
    if (errors[key]) setErrors((e) => ({ ...e, [key]: "" }));
  };

  const defOf = (key: string, patch: Partial<FieldDef> = {}): FieldDef | null => {
    const d = getFieldByKey(key);
    return d ? { ...d, readOnly: false, ...patch } : null;
  };

  const custom = useMemo(() => fields.filter((f) => f.source === "custom" && f.inputType !== "file"), [fields]);

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    for (const r of REQUIRED) {
      const v = form[r.key];
      if (isFieldValueEmpty(v) || (r.key === "amount" && !(Number(v) > 0))) e[r.key] = r.key === "amount" ? "Amount must be greater than 0." : `${r.label} is required.`;
    }
    if (form.payer && !PAYERS.some((p) => p.id === form.payer && p.country === clinic?.country)) e.payer = `This payer does not operate in ${clinic?.country}.`;
    for (const key of ["policyNo", "doctor", "dateOfService"]) {
      const d = getFieldByKey(key);
      const err = d ? validateField(d, form[key], { checkRequired: false }) : null;
      if (err) e[key] = err;
    }
    for (const d of custom) {
      const err = validateField(d, form[d.key], { checkRequired: d.required && (d.requiredStages.length === 0 || d.requiredStages.includes("new") || d.requiredStages.includes("all")) });
      if (err) e[d.key] = err;
    }
    return e;
  };

  const filled = REQUIRED.filter((r) => !isFieldValueEmpty(form[r.key]) && !(r.key === "amount" && !(Number(form[r.key]) > 0))).length;
  const hint =
    filled === REQUIRED.length
      ? "Ready to create. Documents are added from the claim once it exists."
      : `${filled} of ${REQUIRED.length} required details filled. Still needed: ${REQUIRED.filter((r) => isFieldValueEmpty(form[r.key]) || (r.key === "amount" && !(Number(form[r.key]) > 0))).map((r) => r.label).join(", ")}.`;

  const create = () => {
    setTouched(true);
    const e = validate();
    setErrors(e);
    if (Object.values(e).some(Boolean)) {
      toast("Fix the highlighted fields to create the claim", "error");
      return;
    }
    const extra: Record<string, unknown> = {};
    for (const key of ["dateOfService"]) if (!isFieldValueEmpty(form[key])) extra[key] = form[key];
    for (const d of custom) if (!isFieldValueEmpty(form[d.key])) extra[d.key] = form[d.key];
    // other registry (non-bound) defaults, e.g. a custom field's default, are already in the form
    const c = createManualClaim(
      {
        clinicId: String(form.clinic),
        payerId: String(form.payer),
        patient: String(form.patient).trim(),
        doctor: String(form.doctor ?? "").trim(),
        service: String(form.service).trim(),
        policyNo: String(form.policyNo ?? "").trim(),
        amount: Number(form.amount),
        claimType: isIndia ? ((form.claimType as ClaimType) || "Cashless") : undefined,
        values: extra,
      },
      actor,
    );
    if (Object.keys(extra).length) setRegistryValues(c.id, extra);
    toast(`Claim ${c.id} created ✓`);
    onCreated(c);
  };

  const row = (key: string, patch: Partial<FieldDef> = {}) => {
    const d = defOf(key, patch);
    if (!d) return null;
    return <FieldInput key={key} def={d} value={form[key] ?? ""} onChange={(v) => set(key, v)} error={touched ? errors[key] : errors[key]} currency={clinic?.currency} />;
  };
  void getFields;

  return (
    <DrawerShell
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      icon={<Plus className="h-5 w-5 text-[#1456f0]" />}
      title="New claim"
      subtitle="Nothing is saved until you create the claim"
      footer={
        <>
          <p className={`max-w-[60%] text-[11px] ${filled === REQUIRED.length ? "text-emerald-600" : "text-slate-500"}`}>{hint}</p>
          <div className="flex items-center gap-2">
            <DrawerCancelButton onClick={onClose} />
            <DrawerSaveButton onClick={create}>Create claim</DrawerSaveButton>
          </div>
        </>
      }
    >
      <SectionCard title="Patient & policy">
        <FieldGrid cols={2}>
          {row("patient", { required: true })}
          {row("policyNo")}
        </FieldGrid>
      </SectionCard>

      <SectionCard title="Claim details">
        <FieldGrid cols={2}>
          {row("clinic", { required: true })}
          <FieldInput
            def={{ ...(defOf("payer", { required: true }) as FieldDef) }}
            value={form.payer ?? ""}
            onChange={(v) => set("payer", v)}
            error={errors.payer}
          />
          {isIndia && row("claimType", { required: true, options: ["Cashless", "Reimbursement"] })}
          {row("service", { required: true })}
          {row("amount", { required: true })}
          {row("doctor")}
          {row("dateOfService")}
        </FieldGrid>
        {payers.length === 0 && <p className="mt-2 text-[11px] text-amber-600">No payers are set up for {clinic?.country}.</p>}
      </SectionCard>

      {custom.length > 0 && (
        <SectionCard title="Additional fields">
          <FieldGrid cols={2}>
            {custom.map((d) => (
              <FieldInput key={d.key} def={d.required && !(d.requiredStages.length === 0 || d.requiredStages.includes("new") || d.requiredStages.includes("all")) ? { ...d, required: false } : d} value={form[d.key] ?? ""} onChange={(v) => set(d.key, v)} error={errors[d.key]} currency={clinic?.currency} />
            ))}
          </FieldGrid>
        </SectionCard>
      )}

      <SectionCard title="Documents">
        <p className="text-xs text-slate-500">Upload or request documents once the claim exists (Documents tab of the claim). The checklist is built from the clinic's region, claim type and the payer, so the team sees what is still missing straight away.</p>
      </SectionCard>
    </DrawerShell>
  );
}
