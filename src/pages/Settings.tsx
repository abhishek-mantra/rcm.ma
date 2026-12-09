import { useState } from "react";
import { useSearchParams } from "react-router";
import { RotateCcw, Trash2 } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { canEditSettings } from "../data/permissions";
import { STAFF } from "../data/refdata";
import { DEFAULT_SETTINGS, SLA_LABELS, removeTemplate, renderTemplate, resetSettings, setSla, setTemplate, useSettings } from "../data/settings";
import { resetDemo } from "../data/store";
import { resetCustomFields } from "../data/customFields";
import type { StaffRole, StageKey } from "../data/types";
import { useLocalState } from "../components/ui";
import {
  Badge, Button, DrawerCancelButton, DrawerSaveButton, DrawerShell, EntityAvatar, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal, PageHeader, PageTopBar, SectionCard, TableComponent, toast,
  type TableColumn,
} from "../kit";

const TABS = ["team", "sla", "templates", "regions"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { team: "Team & roles", sla: "SLA targets", templates: "Clinic-request templates", regions: "Regions" };

const ROLES: StaffRole[] = ["Claims executive", "TPA coordinator", "Team lead", "Account manager"];

const ROLE_INFO: Record<StaffRole, { does: string; queues: string; can: string }> = {
  "Claims executive": { does: "Works cases end to end for assigned clinics", queues: "All queues", can: "Take every manual action on a case" },
  "TPA coordinator": { does: "Handles pre-auth and TPA follow-ups", queues: "Pre-auth, Follow-up due, Payer queries", can: "Take every manual action on a case" },
  "Team lead": { does: "Balances workload and unblocks the team", queues: "All queues, workload view", can: "Assign cases and take every action" },
  "Account manager": { does: "Owns the relationship with clinics", queues: "Clinic health, Reports", can: "View cases and message clinics" },
};

const SAMPLE = { patient: "Asha Verma", id: "CLM-1042", item: "Discharge summary", doctor: "Dr. Rao", amount: "₹48,000" };

const REGIONS = [
  { id: "india", name: "India", currency: "INR (₹)", payers: "Insurers and TPAs", codes: "Package rates; ICD-10 diagnosis", preauth: "Cashless pre-auth, expected within 1 hour; discharge within 3 hours", channel: "Payer or TPA portal today; NHCX later", docs: "KYC and discharge summary are standard" },
  { id: "us", name: "United States", currency: "USD ($)", payers: "Commercial insurers", codes: "CPT procedure and ICD-10 diagnosis codes", preauth: "Prior authorization where the plan requires it; eligibility checked before the visit", channel: "Payer portal today; clearinghouse later", docs: "Signed clinical note and itemized bill" },
];

interface Member { id: string; name: string; role: StaffRole }
const LOCAL_KEYS = ["rcm_ma_team_v1", "rcm_ma_clinics_v1", "rcm_ma_payer_notes_v1", "rcm_ma_auto_volume_v1", "rcm_ma_auto_steps_v1", "rcm_ma_auto_integrations_v1"];
const DEFAULT_TEAM = (): Member[] => STAFF.map((s) => ({ id: s.id, name: s.name, role: s.role }));

type Confirm = null | "settings" | "demo";
type Drawer = null | { kind: "member"; id: string | "new" } | { kind: "template"; name: string };
interface SlaRow { id: StageKey; label: string }
interface TplRow { id: string; name: string; text: string }

export default function Settings() {
  const settings = useSettings();
  const { persona } = useApp();
  const editable = canEditSettings(persona);
  const [params, setParams] = useSearchParams();
  const tabParam = params.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(tabParam ?? "") ? (tabParam as Tab) : "team";
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });
  const [team, setTeam] = useLocalState<Member[]>("rcm_ma_team_v1", DEFAULT_TEAM());
  const [slaDraft, setSlaDraft] = useState<Partial<Record<StageKey, number>>>({});
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [q, setQ] = useState("");
  const [newTplOpen, setNewTplOpen] = useState(false);
  const [newTpl, setNewTpl] = useState("");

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
      toast("Settings restored to defaults");
    } else {
      resetSettings();
      resetDemo();
      resetCustomFields();
      LOCAL_KEYS.forEach((k) => localStorage.removeItem(k));
      setTeam(DEFAULT_TEAM());
      setSlaDraft({});
      toast("Demo data reset");
    }
    setConfirm(null);
  };

  const needle = q.trim().toLowerCase();
  const teamRows = team.filter((m) => `${m.name} ${m.role}`.toLowerCase().includes(needle));
  const slaRows: SlaRow[] = SLA_LABELS.map(([id, label]) => ({ id, label })).filter((r) => r.label.toLowerCase().includes(needle));
  const tplRows: TplRow[] = Object.entries(settings.templates).map(([name, text]) => ({ id: name, name, text })).filter((r) => r.name.toLowerCase().includes(needle));

  const teamCols: TableColumn<Member>[] = [
    { id: "name", header: "Name", render: (m) => <span className="flex items-center gap-2 font-semibold text-[#1E293B]"><EntityAvatar label={m.name} className="!w-5 !h-5 !text-[9px]" />{m.name}</span> },
    { id: "role", header: "Role", render: (m) => <Badge tone={m.role === "Team lead" ? "navy" : "blue"}>{m.role}</Badge> },
    { id: "does", header: "What they do", render: (m) => <span className="text-slate-600">{ROLE_INFO[m.role].does}</span> },
    { id: "queues", header: "Queues", render: (m) => <span className="text-slate-500">{ROLE_INFO[m.role].queues}</span> },
  ];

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

  const primaryAction =
    !editable ? undefined : tab === "team" ? { label: "Add member", onClick: () => setDrawer({ kind: "member", id: "new" }) } : tab === "templates" ? { label: "Add template", onClick: () => setNewTplOpen(true) } : undefined;

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title="Settings"
          subtitle="Team, deadlines and message templates. SLA targets and templates take effect on the next action you take."
          actions={
            <>
              <Button size="sm" variant="outline" disabled={!editable} onClick={() => setConfirm("settings")}><RotateCcw className="h-3.5 w-3.5" /> Restore defaults</Button>
              <Button size="sm" variant="primary" onClick={() => setConfirm("demo")}>Reset demo data</Button>
            </>
          }
        />
        {!editable && (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3 text-xs text-slate-600 flex items-center gap-2"><Badge tone="gray">View only</Badge> Only the team lead can change settings.</div>
        )}

        <div>
          <PageTopBar
            isBottomPanelAttached={tab !== "regions"}
            modes={TABS.map((t) => ({ id: t, label: TAB_LABEL[t] }))}
            activeMode={tab}
            onModeChange={(m) => { setQ(""); setTab(m as Tab); }}
            showSearch={tab !== "regions"}
            searchQuery={q}
            onSearchChange={setQ}
            searchPlaceholder={tab === "team" ? "Search team members" : tab === "sla" ? "Search stages" : "Search templates"}
            primaryAction={primaryAction}
            secondaryActions={
              tab === "sla" && editable ? (
                <>
                  {slaDirty && <Button size="sm" variant="outline" onClick={() => setSlaDraft({})}>Discard</Button>}
                  <Button size="sm" variant="primary" disabled={!slaDirty} onClick={saveSla}>Save targets</Button>
                </>
              ) : undefined
            }
          />

          {tab === "team" && (
            <TableComponent<Member>
              className="border-t-0"
              data={teamRows}
              columns={teamCols}
              enableSelection={false}
              onRowClick={(m) => setDrawer({ kind: "member", id: m.id })}
              rowClassName={(m) => (drawer?.kind === "member" && drawer.id === m.id ? "bg-[#E8F0FE]" : "")}
              emptyMessage="No team members match your search."
            />
          )}
          {tab === "sla" && (
            <TableComponent<SlaRow> className="border-t-0" data={slaRows} columns={slaCols} enableSelection={false} pagination={false} />
          )}
          {tab === "templates" && (
            <TableComponent<TplRow>
              className="border-t-0"
              data={tplRows}
              columns={tplCols}
              enableSelection={false}
              onRowClick={(t) => setDrawer({ kind: "template", name: t.name })}
              rowClassName={(t) => (drawer?.kind === "template" && drawer.name === t.name ? "bg-[#E8F0FE]" : "")}
              emptyMessage="No templates match your search."
            />
          )}
          {tab === "regions" && (
            <div className="mt-5 grid gap-5 md:grid-cols-2">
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
        </div>

        {drawer?.kind === "member" && (
          <MemberDrawer
            key={drawer.id}
            member={drawer.id === "new" ? null : team.find((m) => m.id === drawer.id) ?? null}
            editable={editable}
            onClose={() => setDrawer(null)}
            onAdd={(name, role) => {
              setTeam([...team, { id: `u-${Date.now()}`, name, role }]);
              toast(`${name} added as ${role}`);
              setDrawer(null);
            }}
            onUpdate={(m, role) => {
              setTeam(team.map((x) => (x.id === m.id ? { ...x, role } : x)));
              toast(`${m.name} is now ${role}`);
            }}
            onRemove={(m) => {
              setTeam(team.filter((x) => x.id !== m.id));
              toast(`${m.name} removed`, "info");
              setDrawer(null);
            }}
          />
        )}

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
              ? "All cases return to their starting state, and settings, team, clinic notes, payer notes, automation levels and custom sections and fields go back to defaults. This cannot be undone."
              : "SLA targets and clinic-request templates go back to their defaults. Cases are not touched."}
          </p>
        </Modal>
      </div>
    </div>
  );
}

function MemberDrawer({ member, editable, onClose, onAdd, onUpdate, onRemove }: {
  member: Member | null; editable: boolean; onClose: () => void; onAdd: (name: string, role: StaffRole) => void; onUpdate: (m: Member, role: StaffRole) => void; onRemove: (m: Member) => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>(member?.role ?? "Claims executive");
  const isNew = member === null;
  const info = ROLE_INFO[role];
  const dirty = !isNew && role !== member.role;

  return (
    <DrawerShell
      isOpen
      onClose={onClose}
      avatar={<EntityAvatar label={isNew ? name || "New" : member.name} />}
      title={isNew ? "New team member" : member.name}
      subtitle={isNew ? "Add a person to the team" : member.role}
      headerRight={
        !editable ? (
          <Badge tone="gray">View only</Badge>
        ) : isNew ? (
          <>
            <DrawerCancelButton onClick={onClose} />
            <DrawerSaveButton disabled={!name.trim()} onClick={() => onAdd(name.trim(), role)}>Add member</DrawerSaveButton>
          </>
        ) : dirty ? (
          <>
            <DrawerCancelButton onClick={() => setRole(member.role)} />
            <DrawerSaveButton onClick={() => onUpdate(member, role)} />
          </>
        ) : undefined
      }
    >
      <SectionCard title="Member">
        <div className="grid grid-cols-1 gap-4">
          {isNew && (
            <div>
              <label className={FIELD_LABEL}>Full name</label>
              <div className={INPUT_BOX}><input autoFocus className={INPUT_TEXT} placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} /></div>
            </div>
          )}
          <div>
            <label className={FIELD_LABEL}>Role</label>
            <div className={INPUT_BOX}>
              <select aria-label="Role" className={clsx(INPUT_TEXT, "cursor-pointer")} disabled={!editable} value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
                {ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
          </div>
        </div>
      </SectionCard>
      <SectionCard title="What this role does">
        <dl className="space-y-2 text-xs">
          {([["Does", info.does], ["Queues", info.queues], ["Can", info.can]] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4"><dt className={FIELD_LABEL + " !mb-0"}>{k}</dt><dd className="text-right text-[#1E293B]">{v}</dd></div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] text-slate-400">Case assignment still uses the built-in demo team. Clinic staff never log in here; they work in MA.</p>
      </SectionCard>
      {!isNew && editable && (
        <SectionCard title="Remove">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Removes {member.name} from the team list on this device.</p>
            <Button size="sm" variant="destructive" onClick={() => onRemove(member)}><Trash2 className="h-3.5 w-3.5" /> Remove</Button>
          </div>
        </SectionCard>
      )}
    </DrawerShell>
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
