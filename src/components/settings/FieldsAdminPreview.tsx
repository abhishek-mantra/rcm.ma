import { useState } from "react";
import { ChevronDown } from "lucide-react";
import clsx from "clsx";
import { FieldGrid, FieldInput } from "../../kit";
import { getDefaultValues, getUnplacedFields, useFields, useSections } from "../../data/registry";

/** Live preview of the claim drawer section layout (sections in order, fields in order, collapsed state respected). */
export function FieldsAdminPreview({ highlightSectionId, onSelectSection }: { highlightSectionId?: string | null; onSelectSection?: (id: string) => void }) {
  const sections = useSections();
  const fields = useFields();
  const [vals, setVals] = useState<Record<string, unknown>>(() => getDefaultValues());
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const unplaced = getUnplacedFields();

  return (
    <div className="space-y-3">
      {sections.map((s) => {
        const isOpen = open[s.id] ?? !s.collapsedByDefault;
        return (
          <div key={s.id} className={clsx("bg-white rounded-2xl border shadow-xs", highlightSectionId === s.id ? "border-blue-400 ring-2 ring-blue-500/20" : "border-[#E2E8F0]")}>
            <button
              type="button"
              onClick={() => {
                setOpen((o) => ({ ...o, [s.id]: !isOpen }));
                onSelectSection?.(s.id);
              }}
              className="w-full flex items-center justify-between px-4 py-3 cursor-pointer"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[#1E293B] text-left" style={{ fontFamily: "Outfit, sans-serif" }}>
                {s.title} <span className="text-slate-400 font-medium normal-case tracking-normal">({s.fieldKeys.length})</span>
              </span>
              <ChevronDown className={clsx("w-4 h-4 text-slate-400 transition-transform", isOpen && "rotate-180")} />
            </button>
            {isOpen && (
              <div className="px-4 pb-4">
                {s.fieldKeys.length === 0 ? (
                  <p className="text-xs text-slate-400">No fields in this section.</p>
                ) : (
                  <FieldGrid cols={2}>
                    {s.fieldKeys.map((k) => {
                      const def = byKey.get(k);
                      if (!def) return null;
                      return <FieldInput key={k} def={def} value={vals[k]} onChange={(v) => setVals((p) => ({ ...p, [k]: v }))} compact readOnly={def.readOnly} />;
                    })}
                  </FieldGrid>
                )}
              </div>
            )}
          </div>
        );
      })}
      {unplaced.length > 0 && (
        <p className="text-[11px] text-slate-500 px-1">
          Unplaced (not shown in the drawer): {unplaced.map((f) => f.label).join(", ")}
        </p>
      )}
    </div>
  );
}
