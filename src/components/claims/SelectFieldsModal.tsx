import { useMemo, useState } from "react";
import { Search, Plus } from "lucide-react";
import clsx from "clsx";
import { Button, INPUT_BOX, INPUT_TEXT, Modal } from "../../kit";
import { addFieldToSection, inputTypeLabel, useFields, useSections } from "../../data/registry";
import { toast } from "../ui";

/** "Select Fields": pick existing fields that are not on any section yet, or create a new one. */
export default function SelectFieldsModal({ sectionId, sectionTitle, onClose, onCreate }: { sectionId: string; sectionTitle: string; onClose: () => void; onCreate: () => void }) {
  const fields = useFields();
  const sections = useSections();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const list = useMemo(() => {
    const placed = new Set(sections.flatMap((s) => s.fieldKeys));
    const n = q.trim().toLowerCase();
    return fields.filter((f) => !placed.has(f.key) && (!n || f.label.toLowerCase().includes(n)));
  }, [fields, sections, q]);
  const apply = () => {
    sel.forEach((k) => addFieldToSection(sectionId, k));
    toast(`${sel.length} field${sel.length === 1 ? "" : "s"} added to ${sectionTitle}`);
    onClose();
  };
  return (
    <Modal isOpen onClose={onClose} title="Select Fields" maxWidth="md-plus"
      headerAction={<Button variant="outline" size="sm" onClick={onCreate}><Plus className="h-3.5 w-3.5" />Create Field</Button>}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!sel.length} onClick={apply}>Add {sel.length || ""} Field{sel.length === 1 ? "" : "s"}</Button></>}>
      <div className={clsx(INPUT_BOX, "mb-3")}>
        <Search className="mr-2 h-4 w-4 shrink-0 text-slate-400" />
        <input autoFocus className={INPUT_TEXT} placeholder="Search fields..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="max-h-[320px] space-y-1 overflow-y-auto">
        {list.length === 0 && <p className="py-8 text-center text-xs text-slate-400">No unplaced fields{q ? " match your search" : ""}. Use Create Field to make a new one.</p>}
        {list.map((f) => {
          const on = sel.includes(f.key);
          return (
            <label key={f.key} className={clsx("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-xs hover:bg-slate-50", on && "bg-blue-50")}>
              <input type="checkbox" className="h-3.5 w-3.5 accent-[#1E293B]" checked={on} onChange={() => setSel(on ? sel.filter((k) => k !== f.key) : [...sel, f.key])} />
              <span className="flex-1 font-semibold text-[#1E293B]">{f.label}</span>
              <span className="text-[11px] text-slate-400">{inputTypeLabel(f.inputType)}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-slate-400">Fields are shared by every claim. Adding one here only places it in this section.</p>
    </Modal>
  );
}
