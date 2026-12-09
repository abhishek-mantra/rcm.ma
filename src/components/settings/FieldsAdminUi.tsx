import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import clsx from "clsx";
import { Button, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal } from "../../kit";

/**
 * Shared bits for the Sections & Fields and Claim Pipeline admin screens (src/components/settings).
 * AdminDrawer = MA AdminFieldDrawer shell: right-anchored 540px, 220ms slide, backdrop + Esc close,
 * floating navy close tab, pearl header, scrolling body, sticky footer.
 */

export function AdminDrawer({
  open,
  onClose,
  title,
  subtitle,
  headerRight,
  tabs,
  children,
  footer,
  zIndex = 650,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  headerRight?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  zIndex?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 flex justify-end overflow-hidden" style={{ zIndex }}>
      <div className="fixed inset-0 bg-black/40" onClick={onClose} />
      <div
        role="dialog"
        className="relative bg-white h-full flex flex-col border-l border-slate-200/80 overflow-visible w-full max-w-[540px]"
        style={{ fontFamily: "DM Sans, sans-serif", boxShadow: "-4px 0 40px rgba(0,0,0,0.14)", animation: "slide-in-right 220ms cubic-bezier(0.16,1,0.3,1)" }}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 -left-10 w-10 h-10 rounded-l-full bg-[#1E293B] hover:bg-slate-900 text-white shadow-lg flex items-center justify-center transition-colors cursor-pointer z-50"
          title="Close (Esc)"
          aria-label="Close drawer"
        >
          <X className="w-4 h-4" />
        </button>
        <div className={clsx("flex items-center justify-between gap-3 px-6 pt-5 bg-[#FCFCFD] flex-shrink-0", tabs ? "pb-3" : "border-b border-slate-100 pb-4")}>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate" style={{ fontFamily: "Outfit, sans-serif" }}>
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-400 truncate mt-0.5" style={{ fontFamily: "Outfit, sans-serif" }}>
                {subtitle}
              </p>
            )}
          </div>
          {headerRight && <div className="flex items-center gap-2 shrink-0">{headerRight}</div>}
        </div>
        {tabs && <div className="flex-shrink-0 bg-[#FCFCFD] border-b border-slate-100 px-6">{tabs}</div>}
        <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 scrollbar-thin-clean p-6 space-y-5">{children}</div>
        {footer && <div className="flex items-center justify-between gap-3 p-4 border-t border-gray-200 bg-gray-50 flex-shrink-0">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export const DRAWER_PRIMARY = "px-4 py-1.5 rounded-xl bg-[#1E293B] hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
export const DRAWER_SECONDARY = "px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer transition-colors";
export const DRAWER_DANGER = "px-3.5 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-xs font-semibold text-red-600 cursor-pointer transition-colors";

/** Uppercase label + control + optional hint / error. */
export function LabeledField({ label, required, hint, error, children, right }: { label: ReactNode; required?: boolean; hint?: ReactNode; error?: string | null; children: ReactNode; right?: ReactNode }) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <label className={FIELD_LABEL}>
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
        {right}
      </div>
      {children}
      {hint && !error && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
      {error && <p className="text-[11px] text-red-600 mt-1">{error}</p>}
    </div>
  );
}

export function AdminInput({ value, onChange, placeholder, type = "text", error, disabled, autoFocus, onEnter, maxLength, className }: {
  value: string | number;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  error?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
  maxLength?: number;
  className?: string;
}) {
  return (
    <div className={clsx(INPUT_BOX, error && "border-red-400", disabled && "bg-slate-50 hover:border-[#E2E8F0]", className)}>
      <input
        type={type}
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        className={INPUT_TEXT}
      />
    </div>
  );
}

export function AdminTextarea({ value, onChange, placeholder, rows = 3, disabled }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; disabled?: boolean }) {
  return (
    <div className={clsx(INPUT_BOX, "items-start", disabled && "bg-slate-50 hover:border-[#E2E8F0]")}>
      <textarea rows={rows} value={value} disabled={disabled} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={clsx(INPUT_TEXT, "resize-none leading-relaxed")} />
    </div>
  );
}

export function AdminSelect({ value, onChange, children, disabled }: { value: string; onChange: (v: string) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <div className={clsx(INPUT_BOX, disabled && "bg-slate-50 hover:border-[#E2E8F0]")}>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={clsx(INPUT_TEXT, "cursor-pointer")}>
        {children}
      </select>
    </div>
  );
}

export function CheckRow({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={clsx("flex items-start gap-2 text-xs font-medium text-[#1E293B] select-none", disabled ? "opacity-60" : "cursor-pointer")}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="w-3.5 h-3.5 mt-0.5 cursor-pointer rounded border-[1.5px] border-[#CBD5E1] accent-[#1E293B]" />
      <span>
        {label}
        {hint && <span className="block text-[11px] font-normal text-slate-400">{hint}</span>}
      </span>
    </label>
  );
}

/** Collapsible card (MA "Field Settings"). `badges` render in the header. */
export function Accordion({ title, badges, defaultOpen = false, children }: { title: string; badges?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-2 px-4 py-3 cursor-pointer text-left">
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1E293B]" style={{ fontFamily: "Outfit, sans-serif" }}>
            {title}
          </span>
          {badges}
        </span>
        <ChevronDown className={clsx("w-4 h-4 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="px-4 pb-4 pt-1 space-y-3 border-t border-slate-100">{children}</div>}
    </div>
  );
}

/** Drag-and-drop reorderable list with up/down buttons as a fallback. `render` draws the row content. */
export function DragList<T>({ items, getKey, onChange, render, disabled }: { items: T[]; getKey: (t: T) => string; onChange: (next: T[]) => void; render: (t: T, index: number) => ReactNode; disabled?: boolean }) {
  const [from, setFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const move = (a: number, b: number) => {
    if (a === b || a < 0 || b < 0 || a >= items.length || b >= items.length) return;
    const next = items.slice();
    const [x] = next.splice(a, 1);
    next.splice(b, 0, x);
    onChange(next);
  };
  return (
    <ul className="space-y-1.5">
      {items.map((it, i) => (
        <li
          key={getKey(it)}
          draggable={!disabled}
          onDragStart={(e) => {
            setFrom(i);
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(e) => {
            if (from === null) return;
            e.preventDefault();
            setOver(i);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (from !== null) move(from, i);
            setFrom(null);
            setOver(null);
          }}
          onDragEnd={() => {
            setFrom(null);
            setOver(null);
          }}
          className={clsx("flex items-center gap-2 rounded-xl border bg-white px-2.5 py-1.5", over === i && from !== null && from !== i ? "border-blue-500" : "border-[#E2E8F0]", from === i && "opacity-50")}
        >
          <GripVertical className={clsx("w-3.5 h-3.5 shrink-0 text-slate-300", !disabled && "cursor-grab")} />
          <div className="flex-1 min-w-0">{render(it, i)}</div>
          {!disabled && (
            <div className="flex flex-col shrink-0">
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)} className="text-slate-300 hover:text-slate-600 disabled:opacity-30 cursor-pointer disabled:cursor-default">
                <ChevronUp className="w-3 h-3" />
              </button>
              <button type="button" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, i + 1)} className="text-slate-300 hover:text-slate-600 disabled:opacity-30 cursor-pointer disabled:cursor-default">
                <ChevronDown className="w-3 h-3" />
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Centered confirm dialog (kit Modal) with Cancel + a destructive/primary confirm. */
export function ConfirmModal({ open, onClose, title, children, confirmLabel, danger = true, onConfirm }: { open: boolean; onClose: () => void; title: string; children: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void }) {
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={title}
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? "destructive" : "primary"} size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-xs text-slate-600 space-y-2">{children}</div>
    </Modal>
  );
}

export function moveInArray<T>(arr: T[], from: number, to: number): T[] {
  const next = arr.slice();
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}
