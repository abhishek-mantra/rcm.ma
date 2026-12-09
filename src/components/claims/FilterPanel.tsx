import { useState } from "react";
import { Bookmark, Check, ChevronDown, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { FIELD_LABEL, INPUT_BOX, INPUT_TEXT } from "../../kit";
import { CLINICS, PAYERS, WORKERS, STAFF } from "../../data/refdata";
import { BALL_LABEL } from "../../data/queues";
import { usePipeline } from "../../data/pipeline";
import type { FieldDef } from "../../data/registry";
import { AGE_OPTIONS, CREATED_PRESETS, type Filters, type SavedView } from "./claimsLib";

export interface PresetDef {
  id: string;
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}

interface Props {
  filters: Filters;
  patch: (p: Partial<Filters>) => void;
  onClear: () => void;
  onClose: () => void;
  presets: PresetDef[];
  views: SavedView[];
  activeViewId?: string;
  onApplyView: (v: SavedView) => void;
  onSaveView: (name: string) => void;
  onRenameView: (id: string, name: string) => void;
  onDeleteView: (id: string) => void;
  resultsCount: number;
  showClinic: boolean;
  onlyOwn: boolean;
  me: string;
  customFields: FieldDef[];
}

const lbl = { fontFamily: "Outfit, sans-serif" } as const;

function Multi({ label, options, value, onChange }: { label: string; options: { label: string; value: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const summary = value.length === 0 ? "Any" : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? value[0] : `${value.length} selected`;
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground" style={lbl}>{label}</label>
      <button type="button" onClick={() => setOpen((o) => !o)} className={clsx(INPUT_BOX, "w-full cursor-pointer justify-between text-left")} aria-expanded={open}>
        <span className={clsx("truncate text-xs", value.length ? "font-semibold text-[#1E293B]" : "text-slate-400")}>{summary}</span>
        <ChevronDown className={clsx("h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-1 max-h-36 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white py-1 shadow-sm">
          {options.map((o) => {
            const on = value.includes(o.value);
            return (
              <label key={o.value} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
                <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])} className="h-3.5 w-3.5 cursor-pointer accent-[#1E293B]" />
                <span className="truncate">{o.label}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Sel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { label: string; value: string }[] }) {
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground" style={lbl}>{label}</label>
      <div className={INPUT_BOX}>
        <select className={`${INPUT_TEXT} cursor-pointer`} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default function FilterPanel(p: Props) {
  const { filters: f, patch } = p;
  const stages = usePipeline();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const people = p.onlyOwn ? [] : [{ label: "Me", value: p.me }, { label: "Unassigned", value: "unassigned" }, ...(WORKERS.length ? WORKERS : STAFF).filter((w) => w.id !== p.me).map((w) => ({ label: w.name, value: w.id }))];

  return (
    <div className="flex" style={{ maxHeight: "600px" }}>
      <div className="w-56 shrink-0 overflow-y-auto border-r border-border bg-muted/20 p-4">
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground" style={lbl}>Work queues</p>
        <div className="space-y-1">
          {p.presets.map((pr) => (
            <button
              key={pr.id}
              type="button"
              onClick={pr.onClick}
              className={clsx("flex w-full cursor-pointer items-center justify-between rounded-lg px-3.5 py-2 text-left text-xs font-medium transition-colors", pr.active ? "bg-primary/10 font-bold text-primary" : "text-gray-700 hover:bg-muted")}
              style={lbl}
            >
              <span className="truncate">{pr.label}</span>
              <span className={clsx("rounded-full px-1.5 py-0.5 text-[10px]", pr.active ? "bg-primary/20 text-primary" : "bg-gray-100 text-gray-500")}>{pr.count}</span>
            </button>
          ))}
        </div>

        <p className="mb-2 mt-5 px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground" style={lbl}>Saved views</p>
        {p.views.length === 0 && <p className="px-3 text-[11px] text-slate-400">No saved views yet. Set filters, then Save filter.</p>}
        <div className="space-y-0.5">
          {p.views.map((v) =>
            renaming === v.id ? (
              <div key={v.id} className="flex items-center gap-1 px-1">
                <input
                  autoFocus
                  value={renameVal}
                  onChange={(e) => setRenameVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && renameVal.trim()) {
                      p.onRenameView(v.id, renameVal.trim());
                      setRenaming(null);
                    }
                    if (e.key === "Escape") setRenaming(null);
                  }}
                  className="h-7 min-w-0 flex-1 rounded-lg border border-[#E2E8F0] px-2 text-xs outline-none focus:border-blue-500"
                />
                <button type="button" aria-label="Save name" className="cursor-pointer p-1 text-emerald-600" onClick={() => renameVal.trim() && (p.onRenameView(v.id, renameVal.trim()), setRenaming(null))}><Check className="h-3.5 w-3.5" /></button>
                <button type="button" aria-label="Cancel rename" className="cursor-pointer p-1 text-slate-400" onClick={() => setRenaming(null)}><X className="h-3.5 w-3.5" /></button>
              </div>
            ) : (
              <div key={v.id} className={clsx("group flex items-center gap-1 rounded-lg pr-1", p.activeViewId === v.id ? "bg-primary/10" : "hover:bg-muted")}>
                <button type="button" onClick={() => p.onApplyView(v)} className={clsx("flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium", p.activeViewId === v.id ? "font-bold text-primary" : "text-gray-700")} style={lbl}>
                  <Bookmark className="h-3 w-3 shrink-0" />
                  <span className="truncate">{v.name}</span>
                </button>
                <button type="button" title="Rename" aria-label={`Rename ${v.name}`} className="cursor-pointer p-1 text-slate-400 opacity-0 hover:text-slate-700 group-hover:opacity-100" onClick={() => (setRenaming(v.id), setRenameVal(v.name))}><Pencil className="h-3 w-3" /></button>
                <button type="button" title="Delete" aria-label={`Delete ${v.name}`} className="cursor-pointer p-1 text-slate-400 opacity-0 hover:text-red-600 group-hover:opacity-100" onClick={() => p.onDeleteView(v.id)}><Trash2 className="h-3 w-3" /></button>
              </div>
            ),
          )}
        </div>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-5">
        <div className="grid grid-cols-2 gap-3.5">
          <Multi label="Payer / TPA" options={PAYERS.map((x) => ({ label: `${x.name} (${x.kind})`, value: x.id }))} value={f.payer} onChange={(v) => patch({ payer: v })} />
          {p.showClinic && <Multi label="Clinic" options={CLINICS.map((x) => ({ label: x.name, value: x.id }))} value={f.clinic} onChange={(v) => patch({ clinic: v, })} />}
          <Multi label="Stage" options={stages.map((s) => ({ label: s.name, value: s.id }))} value={f.stage} onChange={(v) => patch({ stage: v, step: "" })} />
          {!p.onlyOwn && <Multi label="Assignee" options={people} value={f.who} onChange={(v) => patch({ who: v })} />}
          <Multi label="Ball in court" options={Object.entries(BALL_LABEL).map(([k, l]) => ({ label: l, value: k }))} value={f.ball} onChange={(v) => patch({ ball: v })} />
          <Sel label="Claim type" value={f.type} onChange={(v) => patch({ type: v })} options={[{ label: "Any type", value: "" }, { label: "Cashless", value: "Cashless" }, { label: "Reimbursement", value: "Reimbursement" }]} />
          <Sel label="Country" value={f.country} onChange={(v) => patch({ country: v })} options={[{ label: "Any country", value: "" }, { label: "India", value: "India" }, { label: "US", value: "US" }]} />
          <Sel label="Created on" value={f.created} onChange={(v) => patch({ created: v, ...(v !== "custom" ? { from: "", to: "" } : {}) })} options={CREATED_PRESETS} />
          {f.created === "custom" && (
            <>
              <div>
                <label className={FIELD_LABEL} style={lbl}>From</label>
                <div className={INPUT_BOX}><input type="date" className={INPUT_TEXT} value={f.from} onChange={(e) => patch({ from: e.target.value })} aria-label="From date" /></div>
              </div>
              <div>
                <label className={FIELD_LABEL} style={lbl}>To</label>
                <div className={INPUT_BOX}><input type="date" className={INPUT_TEXT} value={f.to} onChange={(e) => patch({ to: e.target.value })} aria-label="To date" /></div>
              </div>
            </>
          )}
          <div>
            <label className={FIELD_LABEL} style={lbl}>Amount min</label>
            <div className={INPUT_BOX}><input type="number" min={0} className={INPUT_TEXT} value={f.min} placeholder="0" onChange={(e) => patch({ min: e.target.value })} aria-label="Minimum amount" /></div>
          </div>
          <div>
            <label className={FIELD_LABEL} style={lbl}>Amount max</label>
            <div className={INPUT_BOX}><input type="number" min={0} className={INPUT_TEXT} value={f.max} placeholder="Any" onChange={(e) => patch({ max: e.target.value })} aria-label="Maximum amount" /></div>
          </div>
          <Sel label="Age" value={f.age} onChange={(v) => patch({ age: v })} options={AGE_OPTIONS} />
          {p.customFields.map((d) => {
            const cur = f.cf[d.key] ?? [];
            const setCf = (vals: string[]) => patch({ cf: { ...f.cf, [d.key]: vals } });
            if (d.inputType === "text")
              return (
                <div key={d.key}>
                  <label className={FIELD_LABEL} style={lbl}>{d.label}</label>
                  <div className={INPUT_BOX}><input className={INPUT_TEXT} value={cur[0] ?? ""} placeholder="Contains..." onChange={(e) => setCf(e.target.value ? [e.target.value] : [])} aria-label={d.label} /></div>
                </div>
              );
            const opts = (d.inputType === "yes_no" ? ["Yes", "No"] : d.options ?? []).map((o) => ({ label: o, value: o }));
            return <Multi key={d.key} label={d.label} options={opts} value={cur} onChange={setCf} />;
          })}
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
          <button type="button" onClick={p.onClear} className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground" style={lbl}>
            <RotateCcw className="h-3.5 w-3.5" />
            Restore default fields
          </button>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500" style={lbl}>{p.resultsCount} results found</span>
            {saving ? (
              <span className="flex items-center gap-1">
                <input
                  autoFocus
                  value={name}
                  placeholder="View name"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && name.trim()) (p.onSaveView(name.trim()), setName(""), setSaving(false));
                    if (e.key === "Escape") setSaving(false);
                  }}
                  className="h-7 w-32 rounded-lg border border-[#E2E8F0] px-2 text-xs outline-none focus:border-blue-500"
                />
                <button type="button" disabled={!name.trim()} onClick={() => (p.onSaveView(name.trim()), setName(""), setSaving(false))} className="cursor-pointer rounded-lg bg-[#1E293B] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40">Save</button>
              </span>
            ) : (
              <button type="button" onClick={() => setSaving(true)} className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:text-primary/80" style={lbl}>
                <Plus className="h-3.5 w-3.5" />
                Save filter
              </button>
            )}
            <button type="button" onClick={p.onClose} className="cursor-pointer rounded-full bg-[#1E293B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-black" style={lbl}>Search</button>
          </div>
        </div>
      </div>
    </div>
  );
}
