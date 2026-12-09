import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, GripVertical, Plus } from "lucide-react";
import clsx from "clsx";

/* ---------------------------------------------------------------------------------------------
 * Form fields (DESIGN.md 4.2) + section cards (4.1) + "+ Add Field / + Add Section" (5).
 * ------------------------------------------------------------------------------------------- */

export type FieldType = "text" | "number" | "date" | "select" | "multiselect" | "textarea" | "checkbox" | "currency" | "email" | "phone";
export type FieldOption = string | { label: string; value: string };

export interface FieldDef {
  id: string;
  label: string;
  type: FieldType;
  options?: FieldOption[];
  placeholder?: string;
  required?: boolean;
  /** Currency code shown as a prefix for type "currency" (INR, USD...). */
  currency?: string;
  readOnly?: boolean;
  helper?: string;
  /** In a <FieldGrid>: 2 = full width. */
  span?: 1 | 2;
}

const optVal = (o: FieldOption) => (typeof o === "string" ? o : o.value);
const optLabel = (o: FieldOption) => (typeof o === "string" ? o : o.label);

/** DESIGN.md 4.2 input container. Exported so pages can build custom inputs with the exact same look. */
export const INPUT_BOX =
  "relative flex items-center rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 hover:border-[#CBD5E1] focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/10 transition-all";
export const INPUT_TEXT = "text-xs text-[#1E293B] font-medium bg-transparent border-none outline-none flex-1 min-w-0 placeholder:text-slate-400 placeholder:font-normal";
export const FIELD_LABEL = "block text-[11px] font-bold text-[#475569] uppercase tracking-wider mb-1.5";

export interface FieldInputRendererProps {
  field: FieldDef;
  value: unknown;
  onChange: (value: any) => void;
  disabled?: boolean;
}

/** Renders only the input (no label). Use <FormField> when you also want the label. */
export function FieldInputRenderer({ field, value, onChange, disabled }: FieldInputRendererProps) {
  const ro = disabled || field.readOnly;
  const v = value ?? "";
  const boxCls = clsx(INPUT_BOX, ro && "bg-slate-50 hover:border-[#E2E8F0]");

  switch (field.type) {
    case "textarea":
      return (
        <div className={clsx(boxCls, "items-start")}>
          <textarea rows={3} value={String(v)} disabled={ro} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} className={clsx(INPUT_TEXT, "resize-none leading-relaxed")} />
        </div>
      );
    case "checkbox":
      return (
        <label className={clsx("inline-flex items-center gap-2 text-xs font-medium text-[#1E293B] select-none", ro ? "opacity-60" : "cursor-pointer")}>
          <input type="checkbox" checked={Boolean(value)} disabled={ro} onChange={(e) => onChange(e.target.checked)} className="w-3.5 h-3.5 cursor-pointer rounded border-[1.5px] border-[#CBD5E1] accent-[#1E293B]" />
          {field.placeholder ?? field.label}
        </label>
      );
    case "select":
      return (
        <div className={boxCls}>
          <select value={String(v)} disabled={ro} onChange={(e) => onChange(e.target.value)} className={clsx(INPUT_TEXT, "appearance-none cursor-pointer pr-6")}>
            <option value="">{field.placeholder ?? "Select..."}</option>
            {(field.options ?? []).map((o) => (
              <option key={optVal(o)} value={optVal(o)}>
                {optLabel(o)}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 pointer-events-none absolute right-3" />
        </div>
      );
    case "multiselect":
      return <MultiSelect options={field.options ?? []} value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} disabled={ro} placeholder={field.placeholder} />;
    case "currency":
      return (
        <div className={boxCls}>
          <span className="text-xs font-semibold text-slate-400 mr-2 shrink-0">{field.currency ?? "INR"}</span>
          <input
            type="number"
            inputMode="decimal"
            value={v as string | number}
            disabled={ro}
            placeholder={field.placeholder ?? "0.00"}
            onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
            className={clsx(INPUT_TEXT, "text-right font-mono tabular-nums")}
          />
        </div>
      );
    case "number":
      return (
        <div className={boxCls}>
          <input type="number" value={v as string | number} disabled={ro} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} className={clsx(INPUT_TEXT, "font-mono tabular-nums")} />
        </div>
      );
    case "date":
      return (
        <div className={boxCls}>
          <input type="date" value={String(v)} disabled={ro} onChange={(e) => onChange(e.target.value)} className={INPUT_TEXT} />
        </div>
      );
    default:
      return (
        <div className={boxCls}>
          <input type={field.type === "email" ? "email" : field.type === "phone" ? "tel" : "text"} value={String(v)} disabled={ro} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} className={clsx(INPUT_TEXT, field.type === "phone" && "font-mono")} />
        </div>
      );
  }
}

function MultiSelect({ options, value, onChange, disabled, placeholder }: { options: FieldOption[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const labels = options.filter((o) => value.includes(optVal(o))).map(optLabel);
  const text = labels.length === 0 ? placeholder ?? "Select options..." : labels.length <= 2 ? labels.join(", ") : `${labels.slice(0, 2).join(", ")} (+${labels.length - 2} more)`;
  return (
    <div className="relative" ref={ref}>
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={clsx(INPUT_BOX, "w-full justify-between text-left", disabled ? "bg-slate-50 cursor-not-allowed" : "cursor-pointer")}>
        <span className={clsx("truncate text-xs font-medium", labels.length ? "text-[#1E293B]" : "text-slate-400 font-normal")}>{text}</span>
        <ChevronDown className={clsx("w-4 h-4 text-slate-400 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-[#E2E8F0] rounded-xl shadow-xl z-50 max-h-56 overflow-y-auto p-1.5 space-y-0.5 animate-in">
          {options.map((o) => {
            const on = value.includes(optVal(o));
            return (
              <button
                key={optVal(o)}
                type="button"
                onClick={() => onChange(on ? value.filter((x) => x !== optVal(o)) : [...value, optVal(o)])}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 cursor-pointer text-left"
              >
                <span className={clsx("w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0", on ? "bg-[#1E293B] border-[#1E293B]" : "border-[#CBD5E1]")}>{on && <Check className="w-3 h-3 text-white" />}</span>
                <span className="truncate">{optLabel(o)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Label + input (+ helper). `checkbox` fields render their own inline label. */
export function FormField({ field, value, onChange, disabled }: FieldInputRendererProps) {
  return (
    <div className={clsx(field.span === 2 && "col-span-2")}>
      {field.type !== "checkbox" && (
        <label className={FIELD_LABEL}>
          {field.label}
          {field.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <FieldInputRenderer field={field} value={value} onChange={onChange} disabled={disabled} />
      {field.helper && <p className="text-[11px] text-slate-400 mt-1">{field.helper}</p>}
    </div>
  );
}

/** 2-column grid for FormFields inside a SectionCard. */
export function FieldGrid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 }) {
  return <div className={clsx("grid gap-x-4 gap-y-4", cols === 1 ? "grid-cols-1" : cols === 3 ? "grid-cols-3" : "grid-cols-2")}>{children}</div>;
}

/* ---------- Section card (DESIGN.md 4.1) ---------- */

export interface SectionCardProps {
  title: string;
  /** Right side of the title row (small buttons, badges). */
  actions?: ReactNode;
  children: ReactNode;
  /** When set, a subtle "+ Add Field" is rendered bottom-right (DESIGN.md 5.1). */
  onAddField?: () => void;
  className?: string;
}

/** `bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-xs` with GripVertical + uppercase title. */
export function SectionCard({ title, actions, children, onAddField, className }: SectionCardProps) {
  return (
    <section className={clsx("bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-xs", className)}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <GripVertical className="w-3.5 h-3.5 text-slate-300" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">{title}</h3>
        </div>
        {actions}
      </div>
      {children}
      {onAddField && <AddFieldButton onClick={onAddField} />}
    </section>
  );
}

/** "+ Add Field": subtle slate text button, bottom-right of a section. NEVER a blue pill (DESIGN.md 5). */
export function AddFieldButton({ onClick, label = "Add Field" }: { onClick: () => void; label?: string }) {
  return (
    <div className="flex justify-end mt-4 pt-1">
      <button type="button" onClick={onClick} className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline flex items-center gap-1 cursor-pointer transition-colors">
        <Plus className="w-3.5 h-3.5" />
        {label}
      </button>
    </div>
  );
}

/** "+ Add Section": same style, bottom-right of a drawer / page body. */
export function AddSectionButton({ onClick, label = "Add Section" }: { onClick: () => void; label?: string }) {
  return (
    <div className="flex justify-end pt-2 pb-2">
      <button type="button" onClick={onClick} className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline flex items-center gap-1 cursor-pointer transition-colors">
        <Plus className="w-4 h-4" />
        {label}
      </button>
    </div>
  );
}
