import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Eye, GripVertical, Pencil, Trash2 } from "lucide-react";
import clsx from "clsx";
import { AddFieldButton, FieldInput } from "../../kit";
import { validateField, type FieldDef, type SectionDef } from "../../data/registry";
import { flashSaved } from "./shared";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const DISCRETE = new Set(["yes_no", "rating", "list", "user", "payer", "clinic", "file", "date", "datetime"]);

/** One field with inline autosave: commits on blur (immediately for pickers), validates, flashes "Saved ✓". */
export function AutoField({ def, value, canEdit, highlight, currency, userOptions, commit }: {
  def: FieldDef; value: unknown; canEdit: boolean; highlight: boolean; currency?: string;
  userOptions?: { label: string; value: string }[];
  commit: (key: string, v: unknown) => void;
}) {
  const [draft, setDraft] = useState<unknown>(value);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<unknown>(value);
  const saved = useRef<unknown>(value);
  const dirty = useRef(false);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    if (!dirty.current && !same(value, saved.current)) { setDraft(value); ref.current = value; saved.current = value; }
  }, [value]);

  const flush = () => {
    if (!dirty.current) return;
    dirty.current = false;
    const v = ref.current;
    if (same(v, saved.current)) return;
    const e = validateField(def, v, { checkRequired: false });
    setErr(e);
    if (e) { dirty.current = true; return; }
    saved.current = v;
    commitRef.current(def.key, v);
    flashSaved();
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // Esc / navigation can unmount before blur: do not lose the edit.
  useEffect(() => () => flushRef.current(), []);

  const onChange = (v: unknown) => {
    ref.current = v; dirty.current = true; setDraft(v);
    if (DISCRETE.has(def.inputType)) flush();
  };
  return <FieldInput def={def} value={draft} onChange={onChange} onBlur={flush} readOnly={!canEdit} error={err} highlightRequired={highlight} currency={currency} userOptions={userOptions} />;
}

export interface Dnd { section: string | null; field: { key: string; from: string } | null }

/** MA-style section card: drag handle, collapse chevron, rename (custom), fields draggable by role, + Add Field. */
export default function SectionCardDrag({ section, collapsed, onToggle, canLayout, dnd, onReorderSections, onDropField, onRename, onDelete, onAddField, hiddenCount, onShowHidden, children }: {
  section: SectionDef; collapsed: boolean; onToggle: () => void; canLayout: boolean; dnd: React.MutableRefObject<Dnd>;
  onReorderSections: (draggedId: string, beforeId: string) => void;
  onDropField: (toSection: string, beforeKey: string | null) => void;
  onRename: (title: string) => void; onDelete: () => void; onAddField: () => void;
  hiddenCount: number; onShowHidden: () => void; children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(section.title);
  const [over, setOver] = useState(false);
  const custom = section.source === "custom";
  const finishRename = (save: boolean) => {
    setEditing(false);
    if (save && name.trim() && name.trim() !== section.title) onRename(name.trim());
    else setName(section.title);
  };
  return (
    <section
      className={clsx("rounded-2xl border bg-white shadow-xs transition-colors", over ? "border-[#1456f0]" : "border-[#E2E8F0]")}
      onDragOver={(e) => { if (dnd.current.section || dnd.current.field) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (dnd.current.section && dnd.current.section !== section.id) { e.preventDefault(); onReorderSections(dnd.current.section, section.id); }
        else if (dnd.current.field) { e.preventDefault(); onDropField(section.id, null); }
        dnd.current = { section: null, field: null };
      }}
    >
      <div className="flex items-center justify-between px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2">
          {canLayout && (
            <span draggable onDragStart={(e) => { dnd.current = { section: section.id, field: null }; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", section.id); }} onDragEnd={() => (dnd.current = { section: null, field: null })} className="cursor-grab text-slate-300 hover:text-slate-500" title="Drag to reorder">
              <GripVertical className="h-3.5 w-3.5" />
            </span>
          )}
          <button type="button" onClick={onToggle} className="flex cursor-pointer items-center gap-2" aria-expanded={!collapsed}>
            <ChevronDown className={clsx("h-4 w-4 text-slate-400 transition-transform", collapsed && "-rotate-90")} />
            {editing ? null : <h3 className="truncate text-xs font-bold uppercase tracking-wider text-[#1E293B]">{section.title}</h3>}
          </button>
          {editing && (
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => finishRename(true)}
              onKeyDown={(e) => { if (e.key === "Enter") finishRename(true); if (e.key === "Escape") { e.stopPropagation(); finishRename(false); } }}
              className="rounded-md border border-[#1456f0] px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-[#1E293B] outline-none" />
          )}
          {canLayout && custom && !editing && <button type="button" title="Rename section" onClick={() => setEditing(true)} className="cursor-pointer text-slate-300 hover:text-slate-600"><Pencil className="h-3 w-3" /></button>}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          {hiddenCount > 0 && <button type="button" onClick={onShowHidden} className="flex cursor-pointer items-center gap-1 hover:text-slate-600"><Eye className="h-3 w-3" />{hiddenCount} hidden</button>}
          {canLayout && custom && <button type="button" title="Delete section (its fields stay available)" onClick={onDelete} className="cursor-pointer text-slate-300 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>}
        </div>
      </div>
      {!collapsed && (
        <div className="px-5 pb-4">
          {children}
          {canLayout && <AddFieldButton onClick={onAddField} />}
        </div>
      )}
    </section>
  );
}
