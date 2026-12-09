import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, Info, Paperclip, Plus, Star, X } from "lucide-react";
import clsx from "clsx";
import { INPUT_BOX, INPUT_TEXT, FIELD_LABEL } from "./Fields";
import { Tooltip } from "./Tooltip";
import { Badge } from "./Badge";
import { CLINICS, PAYERS, STAFF } from "../data/refdata";
import { CURRENCY_SYMBOL, addFieldOption, isFieldValueEmpty, type FieldDef } from "../data/registry";

/* ---------------------------------------------------------------------------------------------
 * FieldInput: the one registry-driven field renderer (MA's FieldInputRenderer, runtime mode).
 * Dispatches on def.inputType. Label, required asterisk, tooltip, amber "Required" highlight,
 * help text, error and maxLength counter are included. Use <FieldControl> for the bare input.
 * ------------------------------------------------------------------------------------------- */

export interface FieldInputProps {
  def: FieldDef;
  value: unknown;
  onChange: (value: any) => void;
  onBlur?: () => void;
  readOnly?: boolean;
  /** Error text shown under the input (red). Compute it with validateField(). */
  error?: string | null;
  /** Tighter paddings, no help text (tables, modals). */
  compact?: boolean;
  /** Amber "Required" badge + amber border when the field is required and empty (stage gating modal / drawer). */
  highlightRequired?: boolean;
  /** Overrides def.config.currency for money fields (e.g. the clinic's currency). */
  currency?: string;
  /** Overrides the team list for "user" fields. */
  userOptions?: { label: string; value: string }[];
  /** Render only the control (no label row, help text). */
  hideLabel?: boolean;
  className?: string;
}

export interface UploadedFile {
  name: string;
  size: number;
  type?: string;
}

const yesNo = (v: unknown): "Yes" | "No" | "" => (v === true || String(v).toLowerCase() === "yes" ? "Yes" : v === false || String(v).toLowerCase() === "no" ? "No" : "");
const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

export function FieldInput(props: FieldInputProps) {
  const { def, value, readOnly, error, compact, highlightRequired, hideLabel, className } = props;
  const ro = readOnly || def.readOnly;
  const missing = !!highlightRequired && def.required && isFieldValueEmpty(value);
  const wide = def.inputType === "paragraph" || def.inputType === "file" || def.inputType === "multiselect";
  return (
    <div className={clsx(wide && "col-span-2", className)}>
      {!hideLabel && (
        <div className="flex items-center gap-1.5 mb-1.5">
          <label className={clsx(FIELD_LABEL, "!mb-0")}>
            {def.label}
            {def.required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
          {def.tooltip && (
            <Tooltip text={def.tooltip}>
              <Info className="w-3 h-3 text-slate-400" />
            </Tooltip>
          )}
          {missing && <Badge tone="amber">Required</Badge>}
        </div>
      )}
      <FieldControl {...props} readOnly={ro} missing={missing} />
      {error ? <p className="text-[11px] text-red-500 mt-1">{error}</p> : !compact && !hideLabel && def.helpText ? <p className="text-[11px] text-slate-400 mt-1">{def.helpText}</p> : null}
    </div>
  );
}

/** Bare control for a field (no label). */
export function FieldControl({ def, value, onChange, onBlur, readOnly, error, compact, missing, currency, userOptions }: FieldInputProps & { missing?: boolean }) {
  const ro = !!(readOnly || def.readOnly);
  const box = clsx(INPUT_BOX, compact && "!py-1", ro && "bg-slate-50 hover:border-[#E2E8F0]", missing && !ro && "!border-amber-300 bg-amber-50/40", error && "!border-red-400");
  const { maxLength, min, max } = def.config;
  const str = value === undefined || value === null ? "" : String(value);

  switch (def.inputType) {
    case "paragraph":
      return (
        <div>
          <div className={clsx(box, "items-start")}>
            <textarea rows={compact ? 2 : 3} value={str} disabled={ro} maxLength={maxLength} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} className={clsx(INPUT_TEXT, "resize-none leading-relaxed")} />
          </div>
          {maxLength !== undefined && <Counter n={str.length} max={maxLength} />}
        </div>
      );

    case "text":
    case "email":
    case "tel":
    case "link":
      return (
        <div>
          <div className={box}>
            <input
              type={def.inputType === "email" ? "email" : def.inputType === "tel" ? "tel" : "text"}
              inputMode={def.inputType === "link" ? "url" : undefined}
              value={str}
              disabled={ro}
              maxLength={maxLength}
              placeholder={def.placeholder}
              onChange={(e) => onChange(e.target.value)}
              onBlur={onBlur}
              className={clsx(INPUT_TEXT, def.inputType === "tel" && "font-mono")}
            />
            {def.inputType === "link" && str.trim() && (
              <a href={/^https?:\/\//i.test(str.trim()) ? str.trim() : `https://${str.trim()}`} target="_blank" rel="noreferrer" title="Open link" className="ml-2 text-slate-400 hover:text-[#1456f0] shrink-0">
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
          {maxLength !== undefined && !compact && <Counter n={str.length} max={maxLength} />}
        </div>
      );

    case "number":
    case "money":
      return <NumberInput def={def} value={value} onChange={onChange} onBlur={onBlur} ro={ro} box={box} compact={compact} currency={currency} />;

    case "date":
    case "datetime":
      return (
        <div className={box}>
          <input type={def.inputType === "date" ? "date" : "datetime-local"} value={str} disabled={ro} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} className={INPUT_TEXT} />
        </div>
      );

    case "yes_no": {
      const cur = yesNo(value);
      return (
        <div className="inline-flex gap-1.5">
          {(["Yes", "No"] as const).map((o) => (
            <button
              key={o}
              type="button"
              disabled={ro}
              onClick={() => {
                onChange(cur === o ? "" : o);
                onBlur?.();
              }}
              className={clsx(
                "px-4 py-1.5 rounded-xl border text-xs font-semibold transition-colors",
                cur === o ? "bg-[#1E293B] border-[#1E293B] text-white" : "bg-white border-[#E2E8F0] text-slate-600 hover:border-[#CBD5E1]",
                missing && !ro && cur === "" && "!border-amber-300",
                ro ? "opacity-60 cursor-not-allowed" : "cursor-pointer",
              )}
            >
              {o}
            </button>
          ))}
        </div>
      );
    }

    case "rating": {
      const top = def.config.ratingMax ?? 5;
      const n = Number(value) || 0;
      return (
        <div className={clsx("flex items-center gap-0.5", missing && !ro && n === 0 && "rounded-lg ring-1 ring-amber-300 px-1 py-0.5 w-fit")}>
          {Array.from({ length: top }, (_, i) => i + 1).map((i) => (
            <button
              key={i}
              type="button"
              disabled={ro}
              title={`${i}/${top}`}
              onClick={() => {
                onChange(n === i ? "" : i);
                onBlur?.();
              }}
              className={clsx("p-0.5", ro ? "cursor-not-allowed" : "cursor-pointer")}
            >
              <Star className={clsx("w-4 h-4", i <= n ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
            </button>
          ))}
          {n > 0 && <span className="text-[11px] text-slate-400 ml-1.5">{n}/{top}</span>}
        </div>
      );
    }

    case "list":
      return <ListInput def={def} value={value} onChange={onChange} onBlur={onBlur} ro={ro} box={box} />;

    case "multiselect":
      return <MultiInput def={def} value={value} onChange={onChange} onBlur={onBlur} ro={ro} box={box} />;

    case "user":
      return (
        <Select box={box} value={str} disabled={ro} placeholder={def.placeholder ?? "Unassigned"} onChange={(v) => onChange(v)} onBlur={onBlur} options={userOptions ?? STAFF.map((s) => ({ label: s.name, value: s.id }))} />
      );
    case "payer":
      return <Select box={box} value={str} disabled={ro} placeholder={def.placeholder ?? "Select payer..."} onChange={(v) => onChange(v)} onBlur={onBlur} options={PAYERS.map((p) => ({ label: `${p.name} (${p.kind})`, value: p.id }))} />;
    case "clinic":
      return <Select box={box} value={str} disabled={ro} placeholder={def.placeholder ?? "Select clinic..."} onChange={(v) => onChange(v)} onBlur={onBlur} options={CLINICS.map((c) => ({ label: c.name, value: c.id }))} />;

    case "file":
      return <FileInput value={value} onChange={onChange} ro={ro} missing={missing} />;

    default:
      return null;
  }
}

/* ---------- pieces ---------- */

function Counter({ n, max }: { n: number; max: number }) {
  return <div className={clsx("text-right text-[10px] mt-0.5 tabular-nums", n >= max ? "text-red-500" : "text-slate-400")}>{n}/{max}</div>;
}

function Select({ box, value, onChange, onBlur, options, placeholder, disabled }: { box: string; value: string; onChange: (v: string) => void; onBlur?: () => void; options: { label: string; value: string }[]; placeholder?: string; disabled?: boolean }) {
  return (
    <div className={box}>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} className={clsx(INPUT_TEXT, "appearance-none cursor-pointer pr-6")}>
        <option value="">{placeholder ?? "Select..."}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 pointer-events-none absolute right-3" />
    </div>
  );
}

function NumberInput({ def, value, onChange, onBlur, ro, box, compact, currency }: { def: FieldDef; value: unknown; onChange: (v: any) => void; onBlur?: () => void; ro: boolean; box: string; compact?: boolean; currency?: string }) {
  const { min, max } = def.config;
  const decimals = def.config.decimals ?? (def.inputType === "money" ? 2 : 0);
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === undefined || value === null ? "" : String(value));
  const cur = currency ?? def.config.currency ?? "INR";
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft.trim() === "") return;
    let n = Number(draft);
    if (!Number.isFinite(n)) return;
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    const f = 10 ** decimals;
    n = Math.round(n * f) / f;
    onChange(n);
  };
  return (
    <div>
      <div className={box}>
        {def.inputType === "money" && <span className="text-xs font-semibold text-slate-400 mr-2 shrink-0">{CURRENCY_SYMBOL[cur] ?? cur}</span>}
        <input
          type="number"
          inputMode="decimal"
          step={decimals > 0 ? 1 / 10 ** decimals : 1}
          min={min}
          max={max}
          value={shown}
          disabled={ro}
          placeholder={def.placeholder ?? (def.inputType === "money" ? (0).toFixed(decimals) : undefined)}
          onChange={(e) => {
            setDraft(e.target.value);
            onChange(e.target.value === "" ? "" : Number(e.target.value));
          }}
          onBlur={() => {
            commit();
            onBlur?.();
          }}
          className={clsx(INPUT_TEXT, "font-mono tabular-nums", def.inputType === "money" && "text-right")}
        />
      </div>
      {!compact && (min !== undefined || max !== undefined) && <p className="text-[10px] text-slate-400 mt-0.5">Allowed range: {min ?? "any"} to {max ?? "any"}</p>}
    </div>
  );
}

/** "Add option" row. Writes the option back to the registry (MA: "Add options if not available"). */
function AddOption({ def, onAdded }: { def: FieldDef; onAdded: (opt: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    const existing = (def.options ?? []).find((o) => o.toLowerCase() === t.toLowerCase());
    if (!existing) addFieldOption(def.key, t);
    onAdded(existing ?? t);
    setText("");
    setOpen(false);
  };
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline flex items-center gap-1 cursor-pointer mt-1.5">
        <Plus className="w-3.5 h-3.5" />
        Add option
      </button>
    );
  return (
    <div className="flex items-center gap-1.5 mt-1.5">
      <div className={clsx(INPUT_BOX, "!py-1 flex-1")}>
        <input
          autoFocus
          value={text}
          placeholder="New option"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            }
          }}
          className={INPUT_TEXT}
        />
      </div>
      <button type="button" onClick={submit} className="px-2.5 py-1 rounded-lg bg-[#1E293B] text-white text-xs font-semibold cursor-pointer">Add</button>
      <button type="button" onClick={() => setOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
    </div>
  );
}

function ListInput({ def, value, onChange, onBlur, ro, box }: { def: FieldDef; value: unknown; onChange: (v: any) => void; onBlur?: () => void; ro: boolean; box: string }) {
  const [extra, setExtra] = useState<string[]>([]);
  const cur = value === undefined || value === null ? "" : String(value);
  const opts = [...(def.options ?? []), ...extra.filter((e) => !(def.options ?? []).includes(e))];
  if (cur && !opts.includes(cur)) opts.push(cur);
  return (
    <div>
      <Select box={box} value={cur} disabled={ro} placeholder={def.placeholder ?? "Select..."} onChange={onChange} onBlur={onBlur} options={opts.map((o) => ({ label: o, value: o }))} />
      {def.allowAddOptions && !ro && (
        <AddOption
          def={def}
          onAdded={(o) => {
            setExtra((x) => [...x, o]);
            onChange(o);
            onBlur?.();
          }}
        />
      )}
    </div>
  );
}

function MultiInput({ def, value, onChange, onBlur, ro, box }: { def: FieldDef; value: unknown; onChange: (v: any) => void; onBlur?: () => void; ro: boolean; box: string }) {
  const [open, setOpen] = useState(false);
  const [extra, setExtra] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        onBlur?.();
      }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open, onBlur]);
  const sel = Array.isArray(value) ? (value as string[]) : [];
  const opts = [...(def.options ?? []), ...extra.filter((e) => !(def.options ?? []).includes(e))];
  for (const s of sel) if (!opts.includes(s)) opts.push(s);
  const toggle = (o: string) => onChange(sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]);
  return (
    <div className="relative" ref={ref}>
      <div className={clsx(box, "flex-wrap gap-1.5 min-h-[36px]", !ro && "cursor-pointer")} onClick={() => !ro && setOpen((o) => !o)}>
        {sel.length === 0 && <span className="text-xs text-slate-400">{def.placeholder ?? "Select options..."}</span>}
        {sel.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-[#E2E8F0] px-2 py-0.5 text-[11px] font-semibold text-slate-700">
            {s}
            {!ro && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(s);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}
        {!ro && <ChevronDown className={clsx("w-4 h-4 text-slate-400 ml-auto shrink-0 transition-transform", open && "rotate-180")} />}
      </div>
      {open && !ro && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-[#E2E8F0] rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
          {opts.length === 0 && <div className="px-2.5 py-2 text-xs text-slate-400">No options yet.</div>}
          {opts.map((o) => {
            const on = sel.includes(o);
            return (
              <button key={o} type="button" onClick={() => toggle(o)} className="w-full flex items-center gap-2 px-2.5 py-1.5 hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 cursor-pointer text-left">
                <span className={clsx("w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0", on ? "bg-[#1E293B] border-[#1E293B]" : "border-[#CBD5E1]")}>{on && <Check className="w-3 h-3 text-white" />}</span>
                <span className="truncate">{o}</span>
              </button>
            );
          })}
          {def.allowAddOptions && (
            <div className="px-1.5 pb-1">
              <AddOption
                def={def}
                onAdded={(o) => {
                  setExtra((x) => [...x, o]);
                  if (!sel.includes(o)) onChange([...sel, o]);
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FileInput({ value, onChange, ro, missing }: { value: unknown; onChange: (v: any) => void; ro: boolean; missing?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const files: UploadedFile[] = Array.isArray(value) ? (value as UploadedFile[]) : [];
  return (
    <div>
      <div className={clsx("rounded-xl border border-dashed p-3 space-y-2", missing && !ro && files.length === 0 ? "border-amber-300 bg-amber-50/40" : "border-[#CBD5E1] bg-slate-50/50")}>
        {files.length === 0 && <p className="text-xs text-slate-400">No files attached.</p>}
        {files.map((f, i) => (
          <div key={`${f.name}-${i}`} className="flex items-center gap-2 text-xs text-slate-700">
            <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate font-medium">{f.name}</span>
            <span className="text-slate-400 shrink-0">{fmtSize(f.size)}</span>
            {!ro && (
              <button type="button" title="Remove" onClick={() => onChange(files.filter((_, j) => j !== i))} className="ml-auto text-slate-400 hover:text-red-500 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
        {!ro && (
          <>
            <input
              ref={ref}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: f.size, type: f.type }));
                if (picked.length) onChange([...files, ...picked]);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={() => ref.current?.click()} className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              Attach file
            </button>
          </>
        )}
      </div>
      <p className="text-[10px] text-slate-400 mt-0.5">Only the file name is kept; preview is not stored in this demo.</p>
    </div>
  );
}
