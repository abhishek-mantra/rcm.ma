import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useApp } from "../context";
import { canViewAudit, canExport } from "../data/permissions";
import { auditSince, auditToCsv, filterAudit, recordAudit, useAudit, type AuditEntry, type AuditFilters } from "../data/audit";
import { Badge, DrawerShell, EntityAvatar, FIELD_LABEL, MetricCapsuleRow, PageHeader, PageTopBar, SectionCard, TableComponent, toast, type BadgeTone, type TableColumn } from "../kit";
import { downloadText, fmtStamp } from "../components/settings/AuditSupport";

type DatePreset = "all" | "today" | "7d" | "30d";
const MODULES = ["Claims", "Pipeline", "Automations", "Team", "Roles", "Settings", "Documents", "Fields", "Clinics", "System"] as const;
const ACTIONS = ["created", "updated", "deleted", "assigned", "unassigned", "stage_moved", "reverted", "exported", "invited", "suspended", "reactivated", "reset", "toggled"] as const;
const DATES: { id: DatePreset; label: string }[] = [{ id: "all", label: "All time" }, { id: "today", label: "Today" }, { id: "7d", label: "Last 7 days" }, { id: "30d", label: "Last 30 days" }];
const actionLabel = (a: string) => a.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const ACTION_TONE: Record<string, BadgeTone> = { created: "green", invited: "green", reactivated: "green", deleted: "red", suspended: "red", reset: "amber", reverted: "amber", stage_moved: "blue", toggled: "violet" };

function Json({ v }: { v: unknown }) {
  return <pre className="max-h-[420px] overflow-auto rounded-xl bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-[#1E293B] whitespace-pre-wrap break-words">{v === undefined ? "(none)" : JSON.stringify(v, null, 2)}</pre>;
}

/** Flat key-by-key diff of two JSON values (objects compared one level deep, anything else as a whole). */
function diffRows(before: unknown, after: unknown): { key: string; before: unknown; after: unknown }[] | null {
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  if (!isObj(before) || !isObj(after)) return null;
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  return keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((key) => ({ key, before: before[key], after: after[key] }));
}
const short = (v: unknown) => (v === undefined ? "(none)" : typeof v === "string" ? v : JSON.stringify(v));

export default function Audit() {
  const { persona } = useApp();
  const entries = useAudit();
  const allowed = canViewAudit(persona);
  const [q, setQ] = useState("");
  const [f, setF] = useState<{ module: string; action: string; actor: string; date: DatePreset }>({ module: "", action: "", actor: "", date: "all" });
  const [open, setOpen] = useState<AuditEntry | null>(null);

  const actors = useMemo(() => Array.from(new Set(entries.map((e) => e.actor))).sort(), [entries]);
  const filters: AuditFilters = { q, module: f.module as AuditFilters["module"], action: f.action as AuditFilters["action"], actor: f.actor, since: auditSince(f.date) };
  const rows = useMemo(() => filterAudit(entries, filters), [entries, q, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeFilters = [
    f.module && { field: "module", label: "Module", values: [f.module] },
    f.action && { field: "action", label: "Action", values: [actionLabel(f.action)] },
    f.actor && { field: "actor", label: "Actor", values: [f.actor] },
    f.date !== "all" && { field: "date", label: "Date", values: [DATES.find((d) => d.id === f.date)!.label] },
  ].filter(Boolean) as { field: string; label: string; values: string[] }[];

  if (!allowed) {
    return (
      <div className="min-h-screen bg-[#fafafa]"><div className="px-10 sm:px-12 py-8">
        <PageHeader title="Audit log" />
        <div className="rounded-2xl border border-[#E2E8F0] bg-white px-5 py-8 text-center text-xs text-slate-600">Your role cannot view the audit log. Ask an admin for access.</div>
      </div></div>
    );
  }

  const exportCsv = () => {
    if (!canExport(persona, "audit")) return toast("Your role cannot export the audit log", "error");
    downloadText(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, auditToCsv(rows));
    recordAudit({ module: "System", action: "exported", target: "Audit log", summary: `Exported ${rows.length} audit entries to CSV` });
    toast(`Exported ${rows.length} entries`);
  };

  const sel = (id: keyof typeof f, label: string, options: { label: string; value: string }[]) => ({ id, label, type: "select" as const, options: [{ label: "All", value: "" }, ...options], value: f[id], onChange: (v: string) => setF({ ...f, [id]: v ?? "" }) });
  const day = new Date().setHours(0, 0, 0, 0);

  const cols: TableColumn<AuditEntry>[] = [
    { id: "ts", header: "Timestamp", render: (e) => <span className="font-mono text-slate-600">{fmtStamp(e.at)}</span> },
    { id: "actor", header: "Actor", render: (e) => <span className="flex items-center gap-2 font-semibold text-[#1E293B]"><EntityAvatar label={e.actor} className="!h-5 !w-5 !text-[9px]" />{e.actor}</span> },
    { id: "action", header: "Action", render: (e) => <Badge tone={ACTION_TONE[e.action] ?? "gray"}>{actionLabel(e.action)}</Badge> },
    { id: "module", header: "Module", render: (e) => <Badge tone="gray">{e.module}</Badge> },
    { id: "target", header: "Target", maxWidth: 240, render: (e) => <span className="block truncate text-[#1E293B]">{e.target}</span> },
    { id: "summary", header: "Summary", maxWidth: 420, render: (e) => <span className="block truncate text-slate-500">{e.summary}</span> },
  ];

  const diff = open ? diffRows(open.before, open.after) : null;

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader title="Audit log" subtitle="Who changed what and when. Entries are read-only and the latest 1000 are kept." />
        <MetricCapsuleRow
          items={[
            { label: "Entries", value: entries.length, subLabel: "kept" },
            { label: "Today", value: entries.filter((e) => e.at >= day).length, subLabel: "changes" },
            { label: "Actors", value: actors.length, subLabel: "people" },
            { label: "Matching", value: rows.length, subLabel: "current filters" },
          ]}
        />
        <div>
          <PageTopBar
            isBottomPanelAttached
            searchQuery={q}
            onSearchChange={setQ}
            searchPlaceholder="Search actor, target or summary"
            activeFilters={activeFilters}
            onRemoveFilter={(i) => setF({ ...f, [activeFilters[i].field]: activeFilters[i].field === "date" ? "all" : "" })}
            onClearAllFilters={() => setF({ module: "", action: "", actor: "", date: "all" })}
            resultsCount={rows.length}
            filterFields={[
              sel("module", "Module", MODULES.map((m) => ({ label: m, value: m }))),
              sel("action", "Action", ACTIONS.map((a) => ({ label: actionLabel(a), value: a }))),
              sel("actor", "Actor", actors.map((a) => ({ label: a, value: a }))),
              { id: "date", label: "Date", type: "select", options: DATES.map((d) => ({ label: d.label, value: d.id })), value: f.date, onChange: (v: string) => setF({ ...f, date: (v || "all") as DatePreset }) },
            ]}
            filterPresets={DATES.map((d) => ({ id: d.id, label: d.label, isActive: f.date === d.id, onClick: () => setF({ ...f, date: d.id }) }))}
            presetsTitle="Date"
            secondaryActions={
              <button type="button" onClick={exportCsv} disabled={!rows.length} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"><Download className="h-3.5 w-3.5" /> Export CSV</button>
            }
          />
          <TableComponent<AuditEntry>
            className="border-t-0"
            data={rows}
            columns={cols}
            enableSelection={false}
            onRowClick={setOpen}
            rowClassName={(e) => (open?.id === e.id ? "bg-[#E8F0FE]" : "")}
            emptyMessage={entries.length ? "No entries match these filters." : "Nothing recorded yet. Changes to claims, rules, team and settings appear here."}
          />
        </div>

        {open && (
          <DrawerShell
            isOpen
            onClose={() => setOpen(null)}
            size="lg"
            title={open.target}
            subtitle={`${open.actor} · ${fmtStamp(open.at)}`}
            headerRight={<><Badge tone={ACTION_TONE[open.action] ?? "gray"}>{actionLabel(open.action)}</Badge><Badge tone="gray">{open.module}</Badge></>}
          >
            <SectionCard title="Summary"><p className="text-xs text-[#1E293B]">{open.summary}</p></SectionCard>
            {open.before === undefined && open.after === undefined ? (
              <p className="text-xs text-slate-400">No before/after values were recorded for this change.</p>
            ) : (
              <>
                {diff && diff.length > 0 && (
                  <SectionCard title="Changes">
                    <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                      <table className="w-full text-xs">
                        <thead><tr className="bg-slate-50 text-left"><th className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#475569]">Field</th><th className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#475569]">Before</th><th className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#475569]">After</th></tr></thead>
                        <tbody>
                          {diff.map((r) => (
                            <tr key={r.key} className="border-t border-[#E2E8F0] align-top">
                              <td className="px-3 py-1.5 font-mono font-semibold text-[#1E293B]">{r.key}</td>
                              <td className="max-w-[220px] break-words bg-red-50/60 px-3 py-1.5 font-mono text-red-700">{short(r.before)}</td>
                              <td className="max-w-[220px] break-words bg-emerald-50/60 px-3 py-1.5 font-mono text-emerald-700">{short(r.after)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </SectionCard>
                )}
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <SectionCard title="Before"><Json v={open.before} /></SectionCard>
                  <SectionCard title="After"><Json v={open.after} /></SectionCard>
                </div>
              </>
            )}
            <p className={FIELD_LABEL + " !mb-0 font-mono !normal-case"}>{open.id}</p>
          </DrawerShell>
        )}
      </div>
    </div>
  );
}
