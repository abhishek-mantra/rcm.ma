import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle } from "lucide-react";
import { FieldInput, INPUT_BOX, INPUT_TEXT, FIELD_LABEL } from "../../kit";
import { getFieldByKey, isFieldValueEmpty, validateField } from "../../data/registry";
import type { MissingField } from "../../data/claimFields";
import type { ClaimCase } from "../../data/types";
import { currencyOf } from "../../lib/format";

/**
 * MA "Required Fields Needed" modal. Opens when a stage move is blocked by missing required fields (target stage),
 * or from the Alert column (current stage, "update" mode: saves without moving).
 * onConfirm receives the typed values keyed by field key.
 */
export interface RequiredFieldsModalProps {
  isOpen: boolean;
  claim: ClaimCase | null;
  stageName: string;
  missing: MissingField[];
  /** "move" -> button "Save & Move Stage"; "update" -> "Save fields". */
  mode?: "move" | "update";
  onClose: () => void;
  onConfirm: (values: Record<string, unknown>) => void;
}

export default function RequiredFieldsModal({ isOpen, claim, stageName, missing, mode = "move", onClose, onConfirm }: RequiredFieldsModalProps) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      setValues({});
      setErrors({});
    }
  }, [isOpen, claim?.id, stageName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !claim || typeof document === "undefined") return null;

  const set = (key: string, v: unknown) => {
    setValues((p) => ({ ...p, [key]: v }));
    if (errors[key]) setErrors((p) => ({ ...p, [key]: "" }));
  };

  const submit = () => {
    const errs: Record<string, string> = {};
    for (const m of missing) {
      const def = getFieldByKey(m.key);
      const v = values[m.key];
      if (isFieldValueEmpty(v) || (def && (def.inputType === "money" || def.inputType === "number") && Number(v) === 0 && /paid|amount/i.test(m.key))) errs[m.key] = `${m.label} is required.`;
      else if (def) {
        const e = validateField(def, v, { checkRequired: false });
        if (e) errs[m.key] = e;
      }
    }
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    onConfirm(values);
  };

  return createPortal(
    <div className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in duration-200" onClick={onClose}>
      <div role="dialog" aria-label="Required Fields Needed" className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#1E293B]" style={{ fontFamily: "Outfit, sans-serif" }}>Required Fields Needed</h2>
              <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                {missing.length} {missing.length === 1 ? "field" : "fields"} required
              </span>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-600">
            {mode === "move" ? (
              <>To move <b className="text-[#1E293B]">{claim.patient}</b> ({claim.id}) to stage <code className="rounded bg-white/70 px-1 font-mono">[{stageName}]</code>, please complete the required fields below.</>
            ) : (
              <>{claim.patient} ({claim.id}) is missing required fields for the current stage <code className="rounded bg-white/70 px-1 font-mono">[{stageName}]</code>.</>
            )}
          </p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {missing.map((m) => {
            const def = getFieldByKey(m.key);
            const err = errors[m.key];
            if (def) {
              return (
                <div key={m.key}>
                  <FieldInput def={{ ...def, required: true, readOnly: false }} value={values[m.key] ?? ""} onChange={(v) => set(m.key, v)} error={err} compact highlightRequired currency={currencyOf(claim)} />
                </div>
              );
            }
            return (
              <div key={m.key}>
                <label className={FIELD_LABEL}>
                  {m.label}
                  <span className="ml-0.5 text-red-500">*</span>
                </label>
                <div className={`${INPUT_BOX} ${err ? "!border-red-400 ring-2 ring-red-500/10" : ""}`}>
                  {m.key === "eligibility" ? (
                    <select className={`${INPUT_TEXT} cursor-pointer`} value={String(values[m.key] ?? "")} onChange={(e) => set(m.key, e.target.value)}>
                      <option value="">Select an option...</option>
                      <option value="verified">Verified</option>
                    </select>
                  ) : (
                    <input className={INPUT_TEXT} value={String(values[m.key] ?? "")} placeholder={`Enter ${m.label.toLowerCase()}...`} onChange={(e) => set(m.key, e.target.value)} />
                  )}
                </div>
                {err && <p className="mt-1 text-[11px] font-medium text-red-600">{err}</p>}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
          <button type="button" onClick={onClose} className="cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
          <button type="button" onClick={submit} className="cursor-pointer rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700">
            {mode === "move" ? "Save & Move Stage →" : "Save fields"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
