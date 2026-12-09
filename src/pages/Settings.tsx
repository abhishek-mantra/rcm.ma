import { useState } from "react";
import { useSearchParams } from "react-router";
import { Bell, ChevronsLeft, ChevronsRight, Globe, MessageSquareText, RotateCcw, ShieldAlert, Timer, Trash2, Users } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { canEditSettings, canManageTeam } from "../data/permissions";
import { DEFAULT_SETTINGS, SLA_LABELS, removeTemplate, renderTemplate, resetSettings, setSla, setTemplate, useSettings } from "../data/settings";
import { resetAllDemoData } from "../data/init";
import { useRoles, useTeam } from "../data/teamStore";
import type { StageKey } from "../data/types";
import { TeamUsers } from "../components/settings/TeamUsers";
import { RolesPanel } from "../components/settings/RolesPanel";
import { AutomationSwitch } from "../components/settings/AutomationSwitch";
import { NOTIF_TYPES, resetNotifPrefs, setNotifPref, useNotifPrefs } from "../components/settings/notifPrefs";
import {
  Badge, Button, DrawerCancelButton, DrawerSaveButton, DrawerShell, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal, PageHeader, PageTopBar, SectionCard, TableComponent, toast,
  type TableColumn,
} from "../kit";

const TABS = ["team", "roles", "sla", "templates", "regions", "notifications", "data"] as const;
type Tab = (typeof TABS)[number];

const NAV: { id: "team" | "sla" | "templates" | "regions" | "notifications" | "data"; label: string; icon: typeof Users }[] = [
  { id: "team", label: "Team & roles", icon: Users },
  { id: "sla", label: "SLA targets", icon: Timer },
  { id: "templates", label: "Clinic-request templates", icon: MessageSquareText },
  { id: "regions", label: "Regions", icon: Globe },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "data", label: "Danger zone", icon: ShieldAlert },
];

const SAMPLE = { patient: "Asha Verma", id: "CLM-1042", item: "Discharge summary", doctor: "Dr. Rao", amount: "₹48,000" };

const REGIONS = [
  { id: "india", name: "India", currency: "INR (₹)", payers: "Insurers and TPAs", codes: "Package rates; ICD-10 diagnosis", preauth: "Cashless pre-auth, expected within 1 hour; discharge within 3 hours", channel: "Payer or TPA portal today; NHCX later", docs: "KYC and discharge summary are standard" },
  { id: "us", name: "United States", currency: "USD ($)", payers: "Commercial insurers", codes: "CPT procedure and ICD-10 diagnosis codes", preauth: "Prior authorization where the plan requires it; eligibility checked before the visit", channel: "Payer portal today; clearinghouse later", docs: "Signed clinical note and itemized bill" },
];

type Confirm = null | "settings" | "demo";
type Drawer = null | { kind: "template"; name: string };
interface SlaRow { id: StageKey; label: string }
interface TplRow { id: string; name: string; text: string }

const COLLAPSE_KEY = "rcm_ma_settings_nav_collapsed";

export default function Settings() {
  const settings = useSettings();
  const { persona } = useApp();
  const roles = useRoles();
  const team = useTeam();
  const prefs = useNotifPrefs();
  const editable = canEditSettings(persona);
  const canManage = canManageTeam(persona);
  const [params, setParams] = useSearchParams();
  const tabParam = params.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(tabParam ?? "") ? (tabParam as Tab) : "team";
  const group = tab === "roles" ? "team" : tab;
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [slaDraft, setSlaDraft] = useState<Partial<Record<StageKey, number>>>({});
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [q, setQ] = useState("");
  const [newTplOpen, setNewTplOpen] = useState(false);
  const [newTpl, setNewTpl] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const toggleNav = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
  };
  const go = (t: Tab) => { setQ(""); setAddOpen(false); setDrawer(null); setTab(t); };

  const slaDirty = SLA_LABELS.some(([st]) => slaDraft[st] !== undefined && slaDraft[st] !== settings.slaHours[st]);

  const saveSla = () => {
    SLA_LABELS.forEach(([st]) => {
      const v = slaDraft[st];
      if (v !== undefined && v !== settings.slaHours[st]) setSla(st, v);
    });
    setSlaDraft({});
    toast("SLA targets saved. New deadlines apply on the next action.");
  };

  const doReset = () => {
    if (confirm === "settings") {
      resetSettings();
      setSlaDraft({});
      resetNotifPrefs();
      toast("Settings restored to defaults");
    } else {
      resetAllDemoData();
      resetNotifPrefs();
      setSlaDraft({});
      toast("Demo data reset");
    }
    setConfirm(null);
  };

  const needle = q.trim().toLowerCase();
  const slaRows: SlaRow[] = SLA_LABELS.map(([id, label]) => ({ id, label })).filter((r) => r.label.toLowerCase().includes(needle));
  const tplRows: TplRow[] = Object.entries(settings.templates).map(([name, text]) => ({ id: name, name, text })).filter((r) => r.name.toLowerCase().includes(needle));

  const slaCols: TableColumn<SlaRow>[] = [
    { id: "stage", header: "Stage", render: (r) => <span className="font-semibold text-[#1E293B]">{r.label}</span> },
    {
      id: "status",
      header: "Status",
      render: (r) => {
        const saved = settings.slaHours[r.id] ?? 0;
        const hours = slaDraft[r.id] ?? saved;
        if (hours !== saved) return <Badge tone="blue">Unsaved</Badge>;
        if (saved !== DEFAULT_SETTINGS.slaHours[r.id]) return <Badge tone="amber">Changed</Badge>;
        return <span className="text-slate-400">Default</span>;
      },
    },
    {
      id: "hours",
      header: "Hours",
      render: (r) => {
        const saved = settings.slaHours[r.id] ?? 0;
        return (
          <input
            type="number"
            min={1}
            disabled={!editable}
            aria-label={`${r.label} hours`}
            value={slaDraft[r.id] ?? saved}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setSlaDraft({ ...slaDraft, [r.id]: Math.max(1, Number(e.target.value) || 1) })}
            className="w-20 h-6 rounded-lg border border-[#E2E8F0] bg-white px-2 text-right text-xs font-mono outline-none focus:border-blue-500 disabled:bg-slate-50"
          />
        );
      },
    },
    {
      id: "days",
      header: "In days",
      render: (r) => {
        const h = slaDraft[r.id] ?? settings.slaHours[r.id] ?? 0;
        return <span className="font-mono text-slate-500">{h >= 24 ? `${(h / 24).toFixed(h % 24 ? 1 : 0)} days` : "—"}</span>;
      },
    },
  ];

  const tplCols: TableColumn<TplRow>[] = [
    { id: "name", header: "Template", render: (t) => <span className="font-semibold text-[#1E293B]">{t.name}</span> },
    { id: "text", header: "Text", maxWidth: 520, render: (t) => <span className="block truncate text-slate-600">{t.text}</span> },
    {
      id: "state",
      header: "Status",
      render: (t) => {
        const def = DEFAULT_SETTINGS.templates[t.name];
        return def === undefined ? <Badge tone="violet">Custom</Badge> : t.text === def ? <span className="text-slate-400">Default</span> : <Badge tone="amber">Edited</Badge>;
      },
    },
  ];

  const hasBar = group === "team" || group === "sla" || group === "templates";
  const primaryAction =
    group === "team" && canManage
      ? { label: tab === "roles" ? "+ New role" : "+ Add user", onClick: () => setAddOpen(true) }
      : group === "templates" && editable
        ? { label: "Add template", onClick: () => setNewTplOpen(true) }
        : undefined;

  const ViewOnly = ({ who }: { who: string }) => (
    <div className="mb-5 flex items-center gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3 text-xs text-slate-600"><Badge tone="gray">View only</Badge> {who}</div>
  );

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full">
        <PageHeader title="Settings" subtitle="Team, roles, deadlines, message templates and notifications. SLA targets and templates take effect on the next action you take." />
        <div className="flex items-start gap-6">
          <nav aria-label="Settings sections" className={clsx("shrink-0 rounded-2xl border border-[#E2E8F0] bg-white p-2 shadow-xs transition-[width] duration-150", collapsed ? "w-12" : "w-56")}>
            <button type="button" onClick={toggleNav} aria-label={collapsed ? "Expand settings menu" : "Collapse settings menu"} className="mb-1 flex h-7 w-full items-center justify-end rounded-lg px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            </button>
            {NAV.map((n) => {
              const on = group === n.id;
              const Icon = n.icon;
              return (
                <button
                  key={n.id}
                  type="button"
                  title={n.label}
                  onClick={() => go(n.id)}
                  className={clsx("mb-0.5 flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-[13px] cursor-pointer", on ? "bg-[#1E293B] font-semibold text-white" : "text-slate-600 hover:bg-slate-100", n.id === "data" && !on && "text-red-600 hover:bg-red-50")}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{n.label}</span>}
                </button>
              );
            })}
          </nav>

          <div className="min-w-0 flex-1">
            {group === "team" && !canManage && <ViewOnly who="Only people who can manage the team can add users or change roles." />}
            {(group === "sla" || group === "templates") && !editable && <ViewOnly who="Only the team lead can change settings." />}

            {hasBar && (
              <PageTopBar
                isBottomPanelAttached
                modes={group === "team" ? [{ id: "team", label: "Users", badge: team.length }, { id: "roles", label: "Roles & permissions", badge: roles.length }] : undefined}
                activeMode={group === "team" ? tab : undefined}
                onModeChange={(m) => go(m as Tab)}
                leftElement={group !== "team" ? <span className="text-sm font-bold text-[#1E293B]" style={{ fontFamily: "Outfit, sans-serif" }}>{group === "sla" ? "SLA targets" : "Clinic-request templates"}</span> : undefined}
                showSearch
                searchQuery={q}
                onSearchChange={setQ}
                searchPlaceholder={group === "team" ? (tab === "roles" ? "Search roles" : "Search users by name, email or role") : group === "sla" ? "Search stages" : "Search templates"}
                primaryAction={primaryAction}
                secondaryActions={
                  group === "sla" && editable ? (
                    <>
                      {slaDirty && <Button size="sm" variant="outline" onClick={() => setSlaDraft({})}>Discard</Button>}
                      <Button size="sm" variant="primary" disabled={!slaDirty} onClick={saveSla}>Save targets</Button>
                    </>
                  ) : undefined
                }
              />
            )}

            {group === "team" && (tab === "roles"
              ? <RolesPanel q={q} canManage={canManage} addOpen={addOpen} onAddClose={() => setAddOpen(false)} />
              : <TeamUsers q={q} canManage={canManage} addOpen={addOpen} onAddClose={() => setAddOpen(false)} />)}
            {group === "sla" && <TableComponent<SlaRow> className="border-t-0" data={slaRows} columns={slaCols} enableSelection={false} pagination={false} />}
            {group === "templates" && (
              <TableComponent<TplRow>
                className="border-t-0"
                data={tplRows}
                columns={tplCols}
                enableSelection={false}
                onRowClick={(t) => setDrawer({ kind: "template", name: t.name })}
                rowClassName={(t) => (drawer?.name === t.name ? "bg-[#E8F0FE]" : "")}
                emptyMessage="No templates match your search."
              />
            )}
            {group === "regions" && (
              <div className="grid gap-5 md:grid-cols-2">
                {REGIONS.map((r) => (
                  <SectionCard key={r.id} title={r.name}>
                    <dl className="space-y-2 text-xs">
                      {([["Currency", r.currency], ["Payers", r.payers], ["Codes", r.codes], ["Pre-auth", r.preauth], ["Submission", r.channel], ["Documents", r.docs]] as const).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-4">
                          <dt className={FIELD_LABEL + " !mb-0"}>{k}</dt>
                          <dd className="text-right text-[#1E293B]">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </SectionCard>
                ))}
                <p className="text-xs text-slate-400 md:col-span-2">US and India are configuration of one product, not two. These are read-only in the prototype.</p>
              </div>
            )}
            {group === "notifications" && (
              <SectionCard title="Notification types" actions={<Button size="sm" variant="outline" onClick={() => { resetNotifPrefs(); toast("Notification preferences reset", "info"); }}>Reset</Button>}>
                <p className="mb-3 text-xs text-slate-500">Choose which kinds of notifications appear in your bell. Stored on this device.</p>
                <ul className="divide-y divide-[#E2E8F0]">
                  {NOTIF_TYPES.map((n) => (
                    <li key={n.key} className="flex items-center justify-between gap-4 py-3">
                      <div>
                        <div className="text-xs font-semibold text-[#1E293B]">{n.label}</div>
                        <div className="text-[11px] text-slate-500">{n.description}</div>
                      </div>
                      <AutomationSwitch label={n.label} checked={prefs[n.key]} onChange={(v) => setNotifPref(n.key, v)} />
                    </li>
                  ))}
                </ul>
              </SectionCard>
            )}
            {group === "data" && (
              <div className="space-y-5">
                <SectionCard title="Restore default settings">
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-xs text-slate-600">SLA targets, clinic-request templates and notification preferences go back to their defaults. Cases are not touched.</p>
                    <Button size="sm" variant="outline" disabled={!editable} onClick={() => setConfirm("settings")}><RotateCcw className="h-3.5 w-3.5" /> Restore defaults</Button>
                  </div>
                </SectionCard>
                <SectionCard title="Reset demo data">
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-xs text-slate-600">Cases, team, roles, automations, pipeline, audit log, notifications and settings all return to their starting state. This cannot be undone.</p>
                    <Button size="sm" variant="destructive" onClick={() => setConfirm("demo")}>Reset demo data</Button>
                  </div>
                </SectionCard>
              </div>
            )}
          </div>
        </div>

        {drawer?.kind === "template" && settings.templates[drawer.name] !== undefined && (
          <TemplateDrawer
            key={drawer.name}
            name={drawer.name}
            text={settings.templates[drawer.name]}
            editable={editable}
            onClose={() => setDrawer(null)}
            onSave={(text) => { setTemplate(drawer.name, text); toast(`${drawer.name} saved`); }}
            onReset={() => {
              const def = DEFAULT_SETTINGS.templates[drawer.name];
              if (def === undefined) return;
              setTemplate(drawer.name, def);
              toast(`${drawer.name} reset to default`, "info");
            }}
            onDelete={() => { removeTemplate(drawer.name); toast(`${drawer.name} deleted`, "info"); setDrawer(null); }}
          />
        )}

        <Modal
          isOpen={newTplOpen}
          onClose={() => { setNewTplOpen(false); setNewTpl(""); }}
          title="New template"
          footer={
            <>
              <DrawerCancelButton onClick={() => { setNewTplOpen(false); setNewTpl(""); }} />
              <DrawerSaveButton
                disabled={!newTpl.trim() || newTpl.trim() in settings.templates}
                onClick={() => {
                  const name = newTpl.trim();
                  setTemplate(name, "Please share: {item} for {patient} ({id}).");
                  toast(`${name} added`);
                  setNewTplOpen(false);
                  setNewTpl("");
                  setDrawer({ kind: "template", name });
                }}
              >
                Add template
              </DrawerSaveButton>
            </>
          }
        >
          <label className={FIELD_LABEL}>Template name</label>
          <div className={INPUT_BOX}><input autoFocus className={INPUT_TEXT} placeholder="e.g. Missing KYC" value={newTpl} onChange={(e) => setNewTpl(e.target.value)} /></div>
          {newTpl.trim() in settings.templates && <p className="mt-1 text-[11px] text-red-600">A template with this name already exists.</p>}
        </Modal>

        <Modal
          isOpen={confirm !== null}
          onClose={() => setConfirm(null)}
          title={confirm === "demo" ? "Reset demo data?" : "Restore default settings?"}
          footer={
            <>
              <DrawerCancelButton onClick={() => setConfirm(null)} />
              <DrawerSaveButton onClick={doReset}>{confirm === "demo" ? "Reset everything" : "Restore defaults"}</DrawerSaveButton>
            </>
          }
        >
          <p className="text-xs text-[#1E293B]">
            {confirm === "demo"
              ? "All cases return to their starting state, and team, roles, automations, pipeline, audit log, notifications, settings and custom fields go back to defaults. This cannot be undone."
              : "SLA targets, clinic-request templates and notification preferences go back to their defaults. Cases are not touched."}
          </p>
        </Modal>
      </div>
    </div>
  );
}

function TemplateDrawer({ name, text, editable, onClose, onSave, onReset, onDelete }: {
  name: string; text: string; editable: boolean; onClose: () => void; onSave: (text: string) => void; onReset: () => void; onDelete: () => void;
}) {
  const [draft, setDraft] = useState(text);
  const def = DEFAULT_SETTINGS.templates[name];
  const dirty = draft !== text;

  return (
    <DrawerShell
      isOpen
      onClose={onClose}
      size="lg"
      title={name}
      subtitle="Clinic-request template for Ask clinic"
      headerRight={
        !editable ? (
          <Badge tone="gray">View only</Badge>
        ) : dirty ? (
          <>
            <DrawerCancelButton onClick={() => setDraft(text)} />
            <DrawerSaveButton onClick={() => onSave(draft)} />
          </>
        ) : undefined
      }
    >
      <SectionCard title="Template text" actions={<span className="text-[11px] text-slate-400">Placeholders: {"{patient} {id} {item} {doctor} {amount}"}</span>}>
        <div className={INPUT_BOX}>
          <textarea rows={5} disabled={!editable} value={draft} onChange={(e) => setDraft(e.target.value)} className={clsx(INPUT_TEXT, "resize-y")} />
        </div>
      </SectionCard>
      <SectionCard title="Preview">
        <div className="rounded-xl bg-slate-50 p-4 text-xs text-[#1E293B] whitespace-pre-wrap">{renderTemplate(draft, SAMPLE)}</div>
        <p className="mt-3 text-[11px] text-slate-400">Sample: {Object.entries(SAMPLE).map(([k, v]) => `{${k}} = ${v}`).join(", ")}</p>
      </SectionCard>
      {editable && (
        <SectionCard title="Manage">
          <div className="flex items-center justify-end gap-2">
            {def !== undefined && (
              <Button size="sm" variant="outline" disabled={text === def && !dirty} onClick={() => { onReset(); setDraft(def); }}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset to default
              </Button>
            )}
            <Button size="sm" variant="destructive" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
          </div>
        </SectionCard>
      )}
    </DrawerShell>
  );
}
