import { useState } from "react";
import { Eye, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "../context";
import { canEditSettings } from "../data/permissions";
import { STAFF } from "../data/refdata";
import { DEFAULT_SETTINGS, SLA_LABELS, removeTemplate, renderTemplate, resetSettings, setSla, setTemplate, useSettings } from "../data/settings";
import { resetDemo } from "../data/store";
import type { StaffRole, StageKey } from "../data/types";
import { Avatar, Button, Card, Chip, Modal, PageHeader, Reveal, Segmented, toast, useLocalState } from "../components/ui";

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

interface Member { id: string; name: string; role: StaffRole }
const LOCAL_KEYS = ["rcm_ma_team_v1", "rcm_ma_clinics_v1", "rcm_ma_payer_notes_v1", "rcm_ma_auto_volume_v1", "rcm_ma_auto_steps_v1", "rcm_ma_auto_integrations_v1"];

export default function Settings() {
  const settings = useSettings();
  const { persona } = useApp();
  const editable = canEditSettings(persona);
  const [tab, setTab] = useState<Tab>("team");
  const [team, setTeam] = useLocalState<Member[]>("rcm_ma_team_v1", STAFF.map((s) => ({ id: s.id, name: s.name, role: s.role })));
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<StaffRole>("Claims executive");
  const [slaDraft, setSlaDraft] = useState<Partial<Record<StageKey, number>>>({});
  const [tplDraft, setTplDraft] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [newTpl, setNewTpl] = useState("");
  const [confirm, setConfirm] = useState<null | "settings" | "demo">(null);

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
      setTplDraft({});
      toast("Settings restored to defaults");
    } else {
      resetSettings();
      resetDemo();
      LOCAL_KEYS.forEach((k) => localStorage.removeItem(k));
      setTeam(STAFF.map((s) => ({ id: s.id, name: s.name, role: s.role })));
      setSlaDraft({});
      setTplDraft({});
      toast("Demo data reset");
    }
    setConfirm(null);
  };

  const previewText = preview ? renderTemplate(tplDraft[preview] ?? settings.templates[preview] ?? "", SAMPLE) : "";

  return (
    <fieldset disabled={!editable} className="contents">
    <div className="mx-auto max-w-5xl space-y-6">
      {!editable && <div className="rounded-2xl bg-[var(--muted)] px-5 py-3 text-sm text-[var(--muted-foreground)]"><Chip>View only</Chip> Only the team lead can change settings.</div>}
      <Reveal>
        <PageHeader
          title="Settings"
          subtitle="Team, deadlines and message templates. SLA targets and templates take effect on the next action you take."
          actions={
            <>
              <Button size="sm" onClick={() => setConfirm("settings")}><RotateCcw className="h-3.5 w-3.5" /> Restore defaults</Button>
              <Button size="sm" variant="dark" onClick={() => setConfirm("demo")}>Reset demo data</Button>
            </>
          }
        />
      </Reveal>

      <Reveal i={1}>
        <Segmented id="settings-tab" value={tab} onChange={setTab} options={TABS.map((t) => ({ value: t, label: TAB_LABEL[t] }))} />
      </Reveal>

      {tab === "team" && (
        <Reveal i={2}>
          <Card title="Team members" subtitle="Add people, change roles or remove them. Saved on this device.">
            <ul className="divide-y divide-[var(--border)]">
              {team.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar name={m.name} size={36} />
                  <div className="min-w-[140px] flex-1">
                    <div className="font-medium">{m.name}</div>
                    <div className="text-xs text-[var(--muted-foreground)]">{ROLE_INFO[m.role].does}</div>
                  </div>
                  <div className="hidden text-xs text-[var(--muted-foreground)] md:block md:w-56">{ROLE_INFO[m.role].queues}</div>
                  <select
                    aria-label={`Role for ${m.name}`}
                    className="field"
                    value={m.role}
                    onChange={(e) => {
                      setTeam(team.map((x) => (x.id === m.id ? { ...x, role: e.target.value as StaffRole } : x)));
                      toast(`${m.name} is now ${e.target.value}`);
                    }}
                  >
                    {ROLES.map((r) => <option key={r}>{r}</option>)}
                  </select>
                  <button
                    aria-label={`Remove ${m.name}`}
                    onClick={() => {
                      setTeam(team.filter((x) => x.id !== m.id));
                      toast(`${m.name} removed`, "info");
                    }}
                    className="cursor-pointer rounded-full p-2 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border)] pt-4">
              <input className="field min-w-[180px] flex-1" placeholder="Full name" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <select className="field" value={newRole} onChange={(e) => setNewRole(e.target.value as StaffRole)} aria-label="New member role">
                {ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
              <Button
                variant="primary"
                disabled={!newName.trim()}
                onClick={() => {
                  setTeam([...team, { id: `u-${Date.now()}`, name: newName.trim(), role: newRole }]);
                  toast(`${newName.trim()} added as ${newRole}`);
                  setNewName("");
                }}
              >
                <Plus className="h-4 w-4" /> Add member
              </Button>
            </div>
            <p className="mt-3 text-xs text-[var(--muted-foreground)]">Case assignment still uses the built-in demo team. Clinic staff never log in here; they work in MA.</p>
          </Card>
        </Reveal>
      )}

      {tab === "sla" && (
        <Reveal i={2}>
          <Card
            title="Hours the team has to act"
            subtitle="When a case enters a stage, its deadline is set to now plus this many hours. Cases with the payer use that payer's usual turnaround instead."
            action={<Button variant="primary" size="sm" disabled={!slaDirty} onClick={saveSla}>Save targets</Button>}
          >
            <ul className="divide-y divide-[var(--border)]">
              {SLA_LABELS.map(([stage, label]) => {
                const saved = settings.slaHours[stage] ?? 0;
                const hours = slaDraft[stage] ?? saved;
                const changed = saved !== DEFAULT_SETTINGS.slaHours[stage];
                return (
                  <li key={stage} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="flex-1">{label}</span>
                    {hours !== saved && <Chip tone="blue">Unsaved</Chip>}
                    {changed && hours === saved && <Chip tone="amber">Changed</Chip>}
                    <input
                      type="number"
                      min={1}
                      aria-label={`${label} hours`}
                      value={hours}
                      onChange={(e) => setSlaDraft({ ...slaDraft, [stage]: Math.max(1, Number(e.target.value) || 1) })}
                      className="field w-24 text-right"
                    />
                    <span className="w-28 text-xs text-[var(--muted-foreground)]">hours{hours >= 24 ? ` (${(hours / 24).toFixed(hours % 24 ? 1 : 0)} days)` : ""}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </Reveal>
      )}

      {tab === "templates" && (
        <Reveal i={2}>
          <Card title="Templates for Ask clinic" subtitle={`Placeholders: {patient} {id} {item} {doctor} {amount}`}>
            <ul className="space-y-5">
              {Object.entries(settings.templates).map(([name, text]) => {
                const draft = tplDraft[name] ?? text;
                const dirty = draft !== text;
                const def = DEFAULT_SETTINGS.templates[name];
                return (
                  <li key={name}>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{name}</span>
                      <div className="flex items-center gap-1">
                        <Button size="sm" onClick={() => setPreview(name)}><Eye className="h-3.5 w-3.5" /> Preview</Button>
                        {def !== undefined && (
                          <Button
                            size="sm"
                            disabled={text === def && !dirty}
                            onClick={() => {
                              setTemplate(name, def);
                              setTplDraft({ ...tplDraft, [name]: def });
                              toast(`${name} reset to default`, "info");
                            }}
                          >
                            Reset
                          </Button>
                        )}
                        <button
                          onClick={() => {
                            removeTemplate(name);
                            toast(`${name} deleted`, "info");
                          }}
                          aria-label={`Delete ${name}`}
                          className="cursor-pointer rounded-full p-2 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <textarea rows={2} value={draft} onChange={(e) => setTplDraft({ ...tplDraft, [name]: e.target.value })} className="field w-full" />
                    {dirty && (
                      <div className="mt-1.5 flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setTemplate(name, draft);
                            toast(`${name} saved`);
                          }}
                        >
                          Save template
                        </Button>
                        <Button size="sm" onClick={() => setTplDraft({ ...tplDraft, [name]: text })}>Discard</Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 flex gap-2 border-t border-[var(--border)] pt-4">
              <input value={newTpl} onChange={(e) => setNewTpl(e.target.value)} placeholder="New template name" className="field flex-1" />
              <Button
                variant="primary"
                disabled={!newTpl.trim() || newTpl.trim() in settings.templates}
                onClick={() => {
                  setTemplate(newTpl.trim(), "Please share: {item} for {patient} ({id}).");
                  toast(`${newTpl.trim()} added`);
                  setNewTpl("");
                }}
              >
                <Plus className="h-4 w-4" /> Add template
              </Button>
            </div>
          </Card>
        </Reveal>
      )}

      {tab === "regions" && (
        <div className="grid gap-4 md:grid-cols-2">
          {[
            { name: "India", currency: "INR (₹)", payers: "Insurers and TPAs", codes: "Package rates; ICD-10 diagnosis", preauth: "Cashless pre-auth, expected within 1 hour; discharge within 3 hours", channel: "Payer or TPA portal today; NHCX later", docs: "KYC and discharge summary are standard" },
            { name: "United States", currency: "USD ($)", payers: "Commercial insurers", codes: "CPT procedure and ICD-10 diagnosis codes", preauth: "Prior authorization where the plan requires it; eligibility checked before the visit", channel: "Payer portal today; clearinghouse later", docs: "Signed clinical note and itemized bill" },
          ].map((r, i) => (
            <Reveal key={r.name} i={i + 2}>
              <Card title={r.name} className="h-full">
                <dl className="space-y-2 text-sm">
                  {([["Currency", r.currency], ["Payers", r.payers], ["Codes", r.codes], ["Pre-auth", r.preauth], ["Submission", r.channel], ["Documents", r.docs]] as const).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <dt className="text-[var(--muted-foreground)]">{k}</dt>
                      <dd className="text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </Reveal>
          ))}
          <p className="text-xs text-[var(--muted-foreground)] md:col-span-2">US and India are configuration of one product, not two. These are read-only in the prototype.</p>
        </div>
      )}

      <Modal open={preview !== null} onClose={() => setPreview(null)} title={preview ?? ""} subtitle="Preview with sample case data" footer={<Button variant="primary" onClick={() => setPreview(null)}>Close</Button>}>
        <div className="rounded-2xl bg-[var(--muted)] p-4 text-sm">{previewText}</div>
        <p className="mt-3 text-xs text-[var(--muted-foreground)]">Sample: {Object.entries(SAMPLE).map(([k, v]) => `{${k}} = ${v}`).join(", ")}</p>
      </Modal>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "demo" ? "Reset demo data?" : "Restore default settings?"}
        subtitle={confirm === "demo" ? "This cannot be undone." : undefined}
        width={460}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="primary" onClick={doReset}>{confirm === "demo" ? "Reset everything" : "Restore defaults"}</Button>
          </>
        }
      >
        <p className="text-sm">
          {confirm === "demo"
            ? "All cases return to their starting state, and settings, team, clinic notes, payer notes and automation levels go back to defaults."
            : "SLA targets and clinic-request templates go back to their defaults. Cases are not touched."}
        </p>
      </Modal>
    </div>
    </fieldset>
  );
}
