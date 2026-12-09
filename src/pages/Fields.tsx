import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useApp } from "../context";
import { canEditFields } from "../data/permissions";
import { usePipeline } from "../data/pipeline";
import { recordAudit } from "../data/audit";
import {
  deleteField,
  deleteSection,
  duplicateField,
  inputTypeLabel,
  reorderSections,
  getSectionOfField,
  useFields,
  useSections,
  type FieldDef,
  type SectionDef,
} from "../data/registry";
import { Badge, PageHeader, PageTopBar, TableComponent, toast } from "../kit";
import type { TableColumn } from "../kit";
import { FieldsAdminFieldDrawer } from "../components/settings/FieldsAdminFieldDrawer";
import { FieldsAdminSectionDrawer } from "../components/settings/FieldsAdminSectionDrawer";
import { FieldsAdminPreview } from "../components/settings/FieldsAdminPreview";
import { ConfirmModal } from "../components/settings/FieldsAdminUi";

type Mode = "fields" | "sections";
type Preset = "all" | "system" | "custom" | "required";

/** Modules the admin can configure. Only claims exist today; add entries here to extend the selector. */
const MODULES: { id: string; label: string }[] = [{ id: "claim", label: "Claims" }];

export default function Fields() {
  const { persona } = useApp();
  const canEdit = canEditFields(persona);
  const fields = useFields();
  const sections = useSections();
  const stages = usePipeline();

  const [mode, setMode] = useState<Mode>("fields");
  const [module, setModule] = useState("claim");
  const [q, setQ] = useState("");
  const [preset, setPreset] = useState<Preset>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [fieldDrawer, setFieldDrawer] = useState<{ key: string | null } | null>(null);
  const [sectionDrawer, setSectionDrawer] = useState<{ id: string | null } | null>(null);
  const [delField, setDelField] = useState<FieldDef | null>(null);
  const [delBulk, setDelBulk] = useState<FieldDef[] | null>(null);
  const [delSection, setDelSection] = useState<SectionDef | null>(null);
  const [previewSection, setPreviewSection] = useState<string | null>(null);

  const switchMode = (m: string) => {
    setMode(m as Mode);
    setQ("");
    setSelected(new Set());
  };

  const counts = useMemo(
    () => ({
      all: fields.length,
      system: fields.filter((f) => f.source === "system").length,
      custom: fields.filter((f) => f.source === "custom").length,
      required: fields.filter((f) => f.required).length,
    }),
    [fields],
  );

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return fields.filter((f) => {
      if (preset === "system" && f.source !== "system") return false;
      if (preset === "custom" && f.source !== "custom") return false;
      if (preset === "required" && !f.required) return false;
      return !s || f.label.toLowerCase().includes(s) || f.key.toLowerCase().includes(s) || inputTypeLabel(f.inputType).toLowerCase().includes(s);
    });
  }, [fields, q, preset]);

  const sectionRows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return sections.filter((x) => !s || x.title.toLowerCase().includes(s) || (x.description ?? "").toLowerCase().includes(s));
  }, [sections, q]);

  const copyKey = (f: FieldDef) => {
    navigator.clipboard?.writeText(f.key).catch(() => {});
    toast(`Copied key "${f.key}"`);
  };

  const confirmDeleteField = () => {
    if (!delField) return;
    const before = delField;
    if (deleteField(before.key)) {
      recordAudit({ module: "Fields", action: "deleted", target: `Field: ${before.label}`, summary: `Deleted field "${before.label}"`, before });
      toast("Field deleted");
    }
    setDelField(null);
  };

  const bulkDelete = (ids: Set<string>) => {
    const picked = fields.filter((f) => ids.has(f.id));
    const custom = picked.filter((f) => f.source === "custom");
    if (custom.length === 0) {
      toast("Selected fields are system fields and cannot be deleted", "error");
      return;
    }
    setDelBulk(custom);
  };

  const confirmBulk = () => {
    if (!delBulk) return;
    const skipped = selected.size - delBulk.length;
    for (const f of delBulk) {
      if (deleteField(f.key)) recordAudit({ module: "Fields", action: "deleted", target: `Field: ${f.label}`, summary: `Deleted field "${f.label}"`, before: f });
    }
    toast(skipped > 0 ? `${delBulk.length} field(s) deleted. System fields were skipped.` : `${delBulk.length} field(s) deleted`);
    setDelBulk(null);
    setSelected(new Set());
  };

  const moveSection = (id: string, delta: number) => {
    const ids = sections.map((s) => s.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderSections(ids);
    recordAudit({ module: "Fields", action: "updated", target: "Section order", summary: "Reordered sections", before: sections.map((s) => s.title), after: ids.map((x) => sections.find((s) => s.id === x)?.title) });
  };

  const confirmDeleteSection = () => {
    if (!delSection) return;
    const before = delSection;
    if (deleteSection(before.id)) {
      recordAudit({ module: "Fields", action: "deleted", target: `Section: ${before.title}`, summary: `Deleted section "${before.title}"; ${before.fieldKeys.length} field(s) are now unplaced`, before });
      toast("Section deleted");
    }
    setDelSection(null);
  };

  const sourceBadge = (src: "system" | "custom") => <Badge tone={src === "system" ? "gray" : "blue"}>{src === "system" ? "System" : "Custom"}</Badge>;

  const fieldColumns: TableColumn<FieldDef>[] = [
    { id: "source", header: "Type", width: 90, render: (f) => sourceBadge(f.source) },
    { id: "label", header: "Label", render: (f) => <span className="font-medium text-[#1E293B]">{f.label}</span> },
    { id: "key", header: "Key", render: (f) => <span className="font-mono text-[11px] text-slate-500">{f.key}</span> },
    { id: "inputType", header: "Field type", render: (f) => <Badge tone="violet">{inputTypeLabel(f.inputType)}</Badge> },
    { id: "required", header: "Required", render: (f) => (f.required ? <Badge tone="red">Required</Badge> : <span className="text-slate-400">Optional</span>) },
    {
      id: "stages",
      header: "Required on stages",
      render: (f) => {
        if (!f.required) return <span className="text-slate-300">—</span>;
        const all = f.requiredStages.length === 0 || f.requiredStages.includes("all");
        const n = all ? stages.length : f.requiredStages.filter((s) => stages.some((x) => x.id === s)).length;
        return <span className="font-mono text-[11px] text-slate-600">{n} of {stages.length}</span>;
      },
    },
    {
      id: "section",
      header: "Section",
      render: (f) => {
        const s = getSectionOfField(f.key);
        return s ? <span className="text-slate-600">{s.title}</span> : <Badge tone="amber">Unplaced</Badge>;
      },
    },
  ];

  const sectionColumns: TableColumn<SectionDef>[] = [
    { id: "title", header: "Section", render: (s) => <span className="font-medium text-[#1E293B]">{s.title}</span> },
    { id: "source", header: "Type", width: 90, render: (s) => sourceBadge(s.source) },
    { id: "count", header: "Fields", render: (s) => <span className="font-mono text-[11px]">{s.fieldKeys.length} field{s.fieldKeys.length === 1 ? "" : "s"}</span> },
    { id: "collapsed", header: "Starts", render: (s) => <span className="text-slate-500">{s.collapsedByDefault ? "Collapsed" : "Open"}</span> },
    { id: "description", header: "Description", render: (s) => <span className="text-slate-500 truncate block max-w-[280px]">{s.description ?? "—"}</span> },
    {
      id: "order",
      header: "Order",
      width: 90,
      render: (s) => {
        const i = sections.findIndex((x) => x.id === s.id);
        return (
          <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <span className="font-mono text-[11px] text-slate-500 w-4">{i + 1}</span>
            {canEdit && (
              <>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => moveSection(s.id, -1)} className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" aria-label="Move down" disabled={i === sections.length - 1} onClick={() => moveSection(s.id, 1)} className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </span>
        );
      },
    },
  ];

  const presets = (
    [
      ["all", "All Fields"],
      ["system", "System"],
      ["custom", "Custom"],
      ["required", "Required"],
    ] as [Preset, string][]
  ).map(([id, label]) => ({ id, label, count: counts[id], isActive: preset === id, onClick: () => setPreset(id) }));

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader title="Sections & Fields" subtitle="Define the sections and fields shown in the claim drawer. System fields can be overridden, custom fields are fully editable." />

        {!canEdit && <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs px-5 py-3 text-xs text-slate-600">You have view-only access to sections and fields. Ask a team lead to make changes.</div>}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px] items-start">
          <div>
            <PageTopBar
              isBottomPanelAttached
              modes={[
                { id: "fields", label: "Fields" },
                { id: "sections", label: "Sections" },
              ]}
              activeMode={mode}
              onModeChange={switchMode}
              leftElement={
                <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Module" className="text-xs font-semibold text-[#1E293B] rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 cursor-pointer outline-none" style={{ fontFamily: "Outfit, sans-serif" }}>
                  {MODULES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              }
              showSearch
              searchQuery={q}
              onSearchChange={setQ}
              searchPlaceholder={mode === "fields" ? "Search fields..." : "Search sections..."}
              filterPresets={mode === "fields" ? presets : undefined}
              presetsTitle="Field filters"
              primaryAction={canEdit ? { label: mode === "fields" ? "Add Field" : "Add Section", icon: <Plus className="w-4 h-4" />, onClick: () => (mode === "fields" ? setFieldDrawer({ key: null }) : setSectionDrawer({ id: null })) } : undefined}
            />
            {mode === "fields" ? (
              <TableComponent<FieldDef>
                key="fields"
                className="border-t-0"
                data={rows}
                columns={fieldColumns}
                getRowId={(f) => f.id}
                emptyMessage="No fields found for this entity."
                enableSelection={canEdit}
                selectedIds={selected}
                onSelectionChange={(s) => setSelected(s as Set<string>)}
                bulkActions={canEdit ? [{ label: "Delete Selected", icon: <Trash2 className="w-3.5 h-3.5" />, isDanger: true, onClick: (ids) => bulkDelete(ids as Set<string>) }] : undefined}
                onRowClick={(f) => setFieldDrawer({ key: f.key })}
                rowClassName={(f) => (fieldDrawer?.key === f.key ? "bg-[#E8F0FE]" : "")}
                tableId="fields-admin"
                rowActions={(f) => [
                  { label: canEdit ? "Edit field" : "View field", icon: canEdit ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />, onClick: () => setFieldDrawer({ key: f.key }) },
                  { label: "Copy key", icon: <Copy className="w-3.5 h-3.5" />, onClick: () => copyKey(f) },
                  {
                    label: "Duplicate",
                    icon: <Copy className="w-3.5 h-3.5" />,
                    hidden: !canEdit,
                    onClick: () => {
                      const c = duplicateField(f.key);
                      if (c) {
                        recordAudit({ module: "Fields", action: "created", target: `Field: ${c.label}`, summary: `Duplicated field "${f.label}"`, after: c });
                        toast(`Field "${c.label}" created`);
                      }
                    },
                  },
                  { label: "Delete field", icon: <Trash2 className="w-3.5 h-3.5" />, isDanger: true, hidden: !canEdit || f.source === "system", onClick: () => setDelField(f) },
                ]}
              />
            ) : (
              <TableComponent<SectionDef>
                key="sections"
                className="border-t-0"
                data={sectionRows}
                columns={sectionColumns}
                getRowId={(s) => s.id}
                emptyMessage="No sections found for this entity."
                enableSelection={false}
                pagination={false}
                onRowClick={(s) => setSectionDrawer({ id: s.id })}
                rowClassName={(s) => (sectionDrawer?.id === s.id ? "bg-[#E8F0FE]" : "")}
                tableId="sections-admin"
                rowActions={(s) => [
                  { label: canEdit ? "Edit section" : "View section", icon: canEdit ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />, onClick: () => setSectionDrawer({ id: s.id }) },
                  { label: "Delete section", icon: <Trash2 className="w-3.5 h-3.5" />, isDanger: true, hidden: !canEdit || s.source === "system", onClick: () => setDelSection(s) },
                ]}
              />
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B]">Claim drawer preview</h3>
              <p className="text-[11px] text-slate-400 mt-0.5">Sections and fields as they appear on a claim. Updates live.</p>
            </div>
            <div className="p-4 bg-slate-50/50 max-h-[78vh] overflow-y-auto">
              <FieldsAdminPreview highlightSectionId={previewSection} onSelectSection={setPreviewSection} />
            </div>
          </div>
        </div>
      </div>

      <FieldsAdminFieldDrawer open={!!fieldDrawer} onClose={() => setFieldDrawer(null)} fieldKey={fieldDrawer?.key ?? null} canEdit={canEdit} />
      <FieldsAdminSectionDrawer open={!!sectionDrawer} onClose={() => setSectionDrawer(null)} sectionId={sectionDrawer?.id ?? null} canEdit={canEdit} />

      <ConfirmModal open={!!delField} onClose={() => setDelField(null)} title="Delete field" confirmLabel="Delete field" onConfirm={confirmDeleteField}>
        <p>
          Delete field <b>"{delField?.label}"</b>? It is removed from every section and its saved values are removed from all claims. This cannot be undone.
        </p>
      </ConfirmModal>
      <ConfirmModal open={!!delBulk} onClose={() => setDelBulk(null)} title="Delete selected fields" confirmLabel="Delete fields" onConfirm={confirmBulk}>
        <p>Delete {delBulk?.length} custom field(s)? {selected.size - (delBulk?.length ?? 0) > 0 && "System fields in your selection are skipped. "}This cannot be undone.</p>
      </ConfirmModal>
      <ConfirmModal open={!!delSection} onClose={() => setDelSection(null)} title="Delete section" confirmLabel="Delete section" onConfirm={confirmDeleteSection}>
        <p>
          Delete section <b>"{delSection?.title}"</b>? Its {delSection?.fieldKeys.length ?? 0} field(s) are kept but become unplaced until you add them to a section.
        </p>
      </ConfirmModal>
    </div>
  );
}
