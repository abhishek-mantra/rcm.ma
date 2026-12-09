import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import clsx from "clsx";
import { Button, FIELD_LABEL, INPUT_BOX, INPUT_TEXT } from "../../kit";
import { CURRENCIES, INPUT_TYPES, createField, validateFieldDefinition, type FieldConfig, type InputType } from "../../data/registry";
import { usePipeline } from "../../data/pipeline";
import { toast } from "../ui";

const HINT_KEY = "rcm_ma_field_hint_seen_v1";
const seen = () => { try { return localStorage.getItem(HINT_KEY) === "1"; } catch { return false; } };

const Row = ({ label, children, req }: { label: string; children: React.ReactNode; req?: boolean }) => (
  <div>
    <label className={FIELD_LABEL}>{label}{req && <span className="ml-0.5 text-red-500">*</span>}</label>
    {children}
  </div>
);
const Box = ({ children, area }: { children: React.ReactNode; area?: boolean }) => <div className={clsx(INPUT_BOX, area && "items-start")}>{children}</div>;
const numOrU = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? undefined : Number(s));

/** 540px "Create Field" drawer (MA): name, type, per-type config, placeholder, tooltip, default, required + stages. Creates a GLOBAL field. */
export default function AddFieldDrawer({ sectionId, onClose }: { sectionId?: string; onClose: () => void }) {
  const stages = usePipeline();
  const [label, setLabel] = useState("");
  const [type, setType] = useState<InputType>("text");
  const [optText, setOptText] = useState("");
  const [allowAdd, setAllowAdd] = useState(false);
  const [min, setMin] = useState(""); const [max, setMax] = useState(""); const [maxLen, setMaxLen] = useState("");
  const [decimals, setDecimals] = useState(""); const [currency, setCurrency] = useState("INR"); const [ratingMax, setRatingMax] = useState<3 | 5 | 10>(5);
  const [placeholder, setPlaceholder] = useState(""); const [tooltip, setTooltip] = useState(""); const [def, setDef] = useState("");
  const [required, setRequired] = useState(false); const [reqStages, setReqStages] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [hint] = useState(!seen());

  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  const options = optText.split(/[\n,]/).map((o) => o.trim()).filter(Boolean);
  const isList = type === "list" || type === "multiselect";
  const isNum = type === "number" || type === "money";
  const isText = ["text", "paragraph", "email", "tel", "link"].includes(type);
  const isDate = type === "date" || type === "datetime";

  const submit = () => {
    const config: FieldConfig = {};
    if (isNum) { config.min = numOrU(min); config.max = numOrU(max); config.decimals = numOrU(decimals); }
    if (type === "money") config.currency = currency;
    if (isText) config.maxLength = numOrU(maxLen);
    if (type === "rating") config.ratingMax = ratingMax;
    let defaultValue: unknown;
    if (def !== "") defaultValue = isNum || type === "rating" ? numOrU(def) : type === "multiselect" ? [def] : def;
    const draft = { label: label.trim(), inputType: type, required, requiredStages: required ? reqStages : [], placeholder: placeholder.trim() || undefined, tooltip: tooltip.trim() || undefined, defaultValue, config, ...(isList ? { options, allowAddOptions: allowAdd } : {}) };
    const e = validateFieldDefinition(draft) ?? (isList && options.length === 0 ? "Add at least one option" : null);
    if (e) return setErr(e);
    const f = createField(draft, { sectionId });
    if (!f) return setErr("Could not create the field");
    try { localStorage.setItem(HINT_KEY, "1"); } catch { /* ignore */ }
    toast(`Field "${f.label}" created. It now appears on every claim.`);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 flex justify-end" style={{ zIndex: 700 }}>
      <div className="fixed inset-0 bg-black/30" onClick={onClose} />
      <div role="dialog" aria-label="Create Field" className="drawer-in relative z-10 flex h-full w-full max-w-[540px] flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-[#FCFCFD] px-6 py-4">
          <h2 className="text-base font-bold text-slate-900" style={{ fontFamily: "Outfit, sans-serif" }}>Create Field</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {hint && <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-[#1456f0]">Adds this field to every claim. You can only choose where it sits; its values are per claim.</p>}
          <Row label="Field Name" req><Box><input autoFocus className={INPUT_TEXT} value={label} onChange={(e) => { setLabel(e.target.value); setErr(null); }} placeholder="e.g. TPA case number" /></Box></Row>
          <Row label="Type">
            <Box><select className={`${INPUT_TEXT} cursor-pointer`} value={type} onChange={(e) => { setType(e.target.value as InputType); setDef(""); }}>
              {Array.from(new Set(INPUT_TYPES.map((t) => t.group))).map((g) => (
                <optgroup key={g} label={g}>{INPUT_TYPES.filter((t) => t.group === g).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</optgroup>
              ))}
            </select></Box>
          </Row>
          {isList && (<>
            <Row label="Options" req><Box area><textarea rows={4} className={`${INPUT_TEXT} resize-none`} value={optText} onChange={(e) => setOptText(e.target.value)} placeholder="One per line, or comma separated" /></Box></Row>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1E293B]"><input type="checkbox" className="accent-[#1E293B]" checked={allowAdd} onChange={(e) => setAllowAdd(e.target.checked)} />Add options if not available</label>
          </>)}
          {isNum && (
            <div className="grid grid-cols-3 gap-3">
              <Row label="Min value"><Box><input type="number" className={INPUT_TEXT} value={min} onChange={(e) => setMin(e.target.value)} /></Box></Row>
              <Row label="Max value"><Box><input type="number" className={INPUT_TEXT} value={max} onChange={(e) => setMax(e.target.value)} /></Box></Row>
              <Row label="Decimals"><Box><input type="number" min={0} max={6} className={INPUT_TEXT} value={decimals} onChange={(e) => setDecimals(e.target.value)} /></Box></Row>
            </div>
          )}
          {type === "money" && <Row label="Currency"><Box><select className={`${INPUT_TEXT} cursor-pointer`} value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Box></Row>}
          {isText && <Row label="Max length"><Box><input type="number" min={1} className={INPUT_TEXT} value={maxLen} onChange={(e) => setMaxLen(e.target.value)} placeholder="No limit" /></Box></Row>}
          {type === "rating" && <Row label="Stars"><Box><select className={`${INPUT_TEXT} cursor-pointer`} value={ratingMax} onChange={(e) => setRatingMax(Number(e.target.value) as 3 | 5 | 10)}>{[3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}</select></Box></Row>}
          <Row label="Placeholder"><Box><input className={INPUT_TEXT} value={placeholder} onChange={(e) => setPlaceholder(e.target.value)} /></Box></Row>
          <Row label="Tool tip"><Box><input className={INPUT_TEXT} value={tooltip} onChange={(e) => setTooltip(e.target.value)} placeholder="Shown next to the label" /></Box></Row>
          {(isText || isNum || isDate || isList || type === "yes_no" || type === "rating") && (
            <Row label="Default value">
              {isDate ? (
                <Box><select className={`${INPUT_TEXT} cursor-pointer`} value={def} onChange={(e) => setDef(e.target.value)}><option value="">None</option><option value="today">Today</option><option value="today+7">Today + 7 days</option><option value="today-3">Today - 3 days</option></select></Box>
              ) : type === "yes_no" ? (
                <Box><select className={`${INPUT_TEXT} cursor-pointer`} value={def} onChange={(e) => setDef(e.target.value)}><option value="">None</option><option>Yes</option><option>No</option></select></Box>
              ) : isList ? (
                <Box><select className={`${INPUT_TEXT} cursor-pointer`} value={def} onChange={(e) => setDef(e.target.value)}><option value="">None</option>{options.map((o) => <option key={o}>{o}</option>)}</select></Box>
              ) : (
                <Box><input type={isNum || type === "rating" ? "number" : "text"} className={INPUT_TEXT} value={def} onChange={(e) => setDef(e.target.value)} /></Box>
              )}
            </Row>
          )}
          <div className="space-y-3 rounded-xl border border-[#E2E8F0] p-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1E293B]"><input type="checkbox" className="accent-[#1E293B]" checked={required} onChange={(e) => setRequired(e.target.checked)} />Required</label>
            {required && (
              <div>
                <div className={FIELD_LABEL}>Required on stages <span className="font-normal normal-case text-slate-400">(none selected = every stage)</span></div>
                <div className="flex flex-wrap gap-1.5">
                  {stages.map((s) => {
                    const on = reqStages.includes(s.id);
                    return <button key={s.id} type="button" onClick={() => setReqStages(on ? reqStages.filter((x) => x !== s.id) : [...reqStages, s.id])} className={clsx("cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold", on ? "border-[#1E293B] bg-[#1E293B] text-white" : "border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50")}>{s.name}</button>;
                  })}
                </div>
              </div>
            )}
          </div>
          {err && <p className="text-xs text-red-600">{err}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-200 bg-gray-50 p-4">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit}>Create Field</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
