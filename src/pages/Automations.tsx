import { useMemo, useState } from "react";
import { Copy, Eye, Pencil, Trash2 } from "lucide-react";
import { useApp } from "../context";
import { canTuneAutomations } from "../data/permissions";
import { TRIGGERS, duplicateRule, removeRule, ruleStats, toggleRule, useRules, useRunLog, type Rule } from "../data/automations";
import { stageLabel } from "../data/pipeline";
import { Badge, DrawerCancelButton, DrawerSaveButton, MetricCapsuleRow, Modal, PageHeader, PageTopBar, TableComponent, toast, type TableColumn } from "../kit";
import { AutomationRuleDrawer } from "../components/settings/AutomationRuleDrawer";
import { AutomationRunLog, RUN_STATUS } from "../components/settings/AutomationRunLog";
import { AutomationSwitch, ago } from "../components/settings/AutomationSwitch";

type Preset = "all" | "active" | "paused" | "failed" | "attention";
type Mode = "rules" | "log";

export default function Automations() {
  const { persona } = useApp();
  const canEdit = canTuneAutomations(persona);
  const rules = useRules();
  const log = useRunLog();
  const [mode, setMode] = useState<Mode>("rules");
  const [q, setQ] = useState("");
  const [preset, setPreset] = useState<Preset>("all");
  const [logStatus, setLogStatus] = useState("");
  const [drawer, setDrawer] = useState<null | { rule: Rule | null; key: string }>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);

  const stats = useMemo(() => ruleStats(rules, log), [rules, log]);
  const attention = rules.filter((r) => r.health === "needs_attention").length;

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rules.filter(
      (r) =>
        (preset === "all" || (preset === "active" ? r.enabled : preset === "paused" ? !r.enabled : preset === "failed" ? r.health === "failed" : r.health === "needs_attention")) &&
        (!needle || `${r.name} ${r.description ?? ""} ${TRIGGERS.find((t) => t.key === r.trigger)?.label}`.toLowerCase().includes(needle)),
    );
  }, [rules, q, preset]);

  const openRule = (rule: Rule | null) => setDrawer({ rule, key: rule?.id ?? `new-${Date.now()}` });

  const onToggle = (r: Rule, next: boolean) => {
    const res = toggleRule(r.id, next);
    if (!res.ok) toast(res.errors[0], "error");
    else toast(`"${r.name}" ${next ? "is on" : "paused"}`, "info");
  };

  const columns: TableColumn<Rule>[] = [
    { id: "name", header: "Name", maxWidth: 360, render: (r) => <span className="block truncate font-semibold text-[#1E293B]">{r.name}</span> },
    {
      id: "trigger",
      header: "Trigger",
      render: (r) => {
        const t = TRIGGERS.find((x) => x.key === r.trigger);
        return <span className="text-slate-600">{t?.label}{r.stageFilter ? ` · ${stageLabel(r.stageFilter)}` : ""}</span>;
      },
    },
    { id: "activity", header: "Activity", render: (r) => <span className="text-slate-600"><span className="font-mono">{r.runs}</span> runs · {ago(r.lastRunAt)}</span> },
    { id: "updated", header: "Last updated", render: (r) => <span className="text-slate-500">{ago(r.updatedAt)}</span> },
    {
      id: "health",
      header: "Health",
      render: (r) => (r.health === "ok" ? <Badge tone="green" dot>Healthy</Badge> : <Badge tone={r.health === "failed" ? "red" : "amber"} dot>{r.health === "failed" ? "Failed" : "Needs attention"}</Badge>),
    },
    {
      id: "status",
      header: "Status",
      render: (r) => <span className="inline-flex items-center gap-2"><AutomationSwitch label={`${r.name} status`} checked={r.enabled} disabled={!canEdit} onChange={(v) => onToggle(r, v)} /><span className="w-10 text-left text-slate-500">{r.enabled ? "Active" : "Paused"}</span></span>,
    },
  ];

  const presets: { id: Preset; label: string; count: number }[] = [
    { id: "all", label: "All rules", count: rules.length },
    { id: "active", label: "Active", count: stats.active },
    { id: "paused", label: "Paused", count: stats.paused },
    { id: "failed", label: "Failed", count: stats.failed },
    { id: "attention", label: "Needs attention", count: attention },
  ];

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader title="Automations" subtitle="Rules run when something happens on a claim: they can move it, assign it, notify the team, ask the clinic or add a note." />
        {!canEdit && <div className="flex items-center gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3 text-xs text-slate-600"><Badge tone="gray">View only</Badge> You can see the rules and run history but not change them.</div>}

        <MetricCapsuleRow
          items={[
            { label: "Total rules", value: stats.total, subLabel: `${stats.paused} paused`, onClick: () => { setMode("rules"); setPreset("all"); }, isActive: mode === "rules" && preset === "all" },
            { label: "Active", value: stats.active, subLabel: "running now", onClick: () => { setMode("rules"); setPreset("active"); }, isActive: mode === "rules" && preset === "active" },
            { label: "Runs this week", value: stats.runsThisWeek, subLabel: "7 days", onClick: () => setMode("log") , isActive: mode === "log" },
            { label: "Failed", value: stats.failed, subLabel: stats.failed ? "needs a fix" : "all healthy", valueColor: stats.failed ? "#dc2626" : undefined, onClick: () => { setMode("rules"); setPreset("failed"); }, isActive: mode === "rules" && preset === "failed" },
          ]}
        />

        <div>
          <PageTopBar
            isBottomPanelAttached
            modes={[{ id: "rules", label: "Rules", badge: rules.length }, { id: "log", label: "Run log", badge: log.length }]}
            activeMode={mode}
            onModeChange={(m) => { setQ(""); setMode(m as Mode); }}
            searchQuery={q}
            onSearchChange={setQ}
            searchPlaceholder={mode === "rules" ? "Search rules" : "Search runs by rule or claim"}
            filterPresets={
              mode === "rules"
                ? presets.map((p) => ({ id: p.id, label: p.label, count: p.count, isActive: preset === p.id, onClick: () => setPreset(p.id) }))
                : [{ id: "", label: "All runs" }, ...Object.entries(RUN_STATUS).map(([k, v]) => ({ id: k, label: v.label }))].map((p) => ({ id: p.id || "all", label: p.label, isActive: logStatus === p.id, onClick: () => setLogStatus(p.id) }))
            }
            presetsTitle={mode === "rules" ? "Rule views" : "Run status"}
            primaryAction={mode === "rules" && canEdit ? { label: "+ New rule", onClick: () => openRule(null) } : undefined}
          />
          {mode === "rules" ? (
            <TableComponent<Rule>
              className="border-t-0"
              data={rows}
              columns={columns}
              enableSelection={false}
              onRowClick={(r) => openRule(r)}
              rowClassName={(r) => (drawer?.rule?.id === r.id ? "bg-[#E8F0FE]" : "")}
              rowActions={[
                { label: canEdit ? "Edit" : "View", icon: canEdit ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />, onClick: (r) => openRule(r) },
                { label: "Duplicate", icon: <Copy className="h-3.5 w-3.5" />, hidden: !canEdit, onClick: (r) => { const res = duplicateRule(r.id); if (res.ok) toast(`Copied as "${res.rule.name}" (paused)`); else toast(res.errors[0], "error"); } },
                { label: "Delete", icon: <Trash2 className="h-3.5 w-3.5" />, isDanger: true, hidden: !canEdit, onClick: (r) => setDeleting(r) },
              ]}
              emptyMessage={rules.length ? "No rules match." : "No rules yet. Create one with + New rule."}
            />
          ) : (
            <AutomationRunLog className="border-t-0" q={q} status={logStatus} />
          )}
        </div>

        {drawer && <AutomationRuleDrawer key={drawer.key} rule={drawer.rule ? rules.find((r) => r.id === drawer.rule!.id) ?? drawer.rule : null} canEdit={canEdit} onClose={() => setDrawer(null)} />}

        <Modal
          isOpen={!!deleting}
          onClose={() => setDeleting(null)}
          title="Delete rule?"
          footer={<><DrawerCancelButton onClick={() => setDeleting(null)} /><DrawerSaveButton className="!bg-red-600 hover:!bg-red-700" onClick={() => { if (deleting) { removeRule(deleting.id); toast(`"${deleting.name}" deleted`, "info"); } setDeleting(null); }}>Delete</DrawerSaveButton></>}
        >
          <p className="text-xs text-[#1E293B]">"{deleting?.name}" and its pending delayed runs will be removed. Past runs stay in the run log.</p>
        </Modal>
      </div>
    </div>
  );
}
