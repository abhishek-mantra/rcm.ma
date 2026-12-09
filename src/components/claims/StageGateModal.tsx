import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, FIELD_LABEL, FieldInput, INPUT_BOX, INPUT_TEXT, Modal } from "../../kit";
import { getFieldByKey, isFieldValueEmpty, validateField } from "../../data/registry";
import { stageLabel } from "../../data/pipeline";
import type { MissingField } from "../../data/claimFields";

/** Amber "Required Fields Needed" interception shown when a stage move is blocked by missing required fields. */
export default function StageGateModal({ target, missing, onClose, onSave }: {
  target: string;
  missing: MissingField[];
  onClose: () => void;
  /** Resolves to an error string when the move still failed. */
  onSave: (values: Record<string, unknown>) => string | null;
}) {
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [top, setTop] = useState<string | null>(null);

  const submit = () => {
    const e: Record<string, string> = {};
    for (const m of missing) {
      const def = getFieldByKey(m.key);
      const v = vals[m.key];
      if (isFieldValueEmpty(v)) e[m.key] = `${m.label} is required.`;
      else if (def) {
        const err = validateField(def, v, { checkRequired: false });
        if (err) e[m.key] = err;
      }
    }
    setErrs(e);
    if (Object.keys(e).length) return;
    setTop(onSave(vals));
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={<span className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-500" />Required Fields Needed</span>}
      maxWidth="md-plus"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit}>Save &amp; Move Stage</Button>
        </>
      }
    >
      <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        {missing.length} field{missing.length === 1 ? "" : "s"} required to move this claim to <b>{stageLabel(target)}</b>.
      </p>
      {top && <p className="mb-3 text-xs text-red-600">{top}</p>}
      <div className="space-y-4">
        {missing.map((m) => {
          const def = getFieldByKey(m.key);
          const set = (v: unknown) => setVals((p) => ({ ...p, [m.key]: v }));
          return def ? (
            <FieldInput key={m.key} def={{ ...def, required: true }} value={vals[m.key]} onChange={set} highlightRequired error={errs[m.key]} />
          ) : (
            <div key={m.key}>
              <label className={FIELD_LABEL}>{m.label}</label>
              <div className={INPUT_BOX}>
                <input className={INPUT_TEXT} value={String(vals[m.key] ?? "")} onChange={(e) => set(e.target.value)} />
              </div>
              {errs[m.key] && <p className="mt-1 text-[11px] text-red-500">{errs[m.key]}</p>}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
