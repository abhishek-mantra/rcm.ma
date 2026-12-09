import { useMemo, useState } from "react";
import { Copy, Eye, Pencil, Trash2 } from "lucide-react";
import {
  PERM_ACTIONS, PERM_MODULES, SCOPES, addRole, duplicateRole, removeRole, setPermission, updateRole, useRoles, useTeam,
  type PermAction, type Role, type Scope,
} from "../../data/teamStore";
import { Badge, DrawerCancelButton, DrawerSaveButton, DrawerShell, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal, SectionCard, TableComponent, toast, type TableColumn } from "../../kit";

const RANK: Record<Scope, number> = { none: 0, own: 1, team: 2, all: 3 };
const SHORT: Record<Scope, string> = { all: "All", team: "Team", own: "Own", none: "None" };
const TONE: Record<Scope, string> = { all: "text-emerald-700", team: "text-[#1456f0]", own: "text-amber-700", none: "text-slate-400" };

const roleBadges = (r: Role) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="font-semibold text-[#1E293B]">{r.name}</span>
    {r.isDefault && <Badge tone="gray">Default</Badge>}
    {r.roleType === "observer" && <Badge tone="amber">View only</Badge>}
  </span>
);

function RoleDrawer({ id, canManage, onClose }: { id: string; canManage: boolean; onClose: () => void }) {
  const roles = useRoles();
  const team = useTeam();
  const role = roles.find((r) => r.id === id);
  const [form, setForm] = useState(() => ({ name: role?.name ?? "", description: role?.description ?? "", department: role?.department ?? "" }));
  if (!role) return null;
  const locked = !canManage || role.id === "admin";
  const dirty = form.name !== role.name || form.description !== role.description || form.department !== role.department;
  const members = team.filter((m) => m.roleId === role.id).length;

  const save = () => {
    if (!form.name.trim()) return toast("Name is required", "error");
    if (!updateRole(role.id, { name: form.name.trim(), description: form.description, department: form.department })) return toast("A role with this name already exists", "error");
    toast(`${form.name} saved`);
  };
  const cellDisabled = (a: PermAction) => locked || (role.roleType === "observer" && a !== "read");

  return (
    <DrawerShell
      isOpen
      onClose={onClose}
      size="xl"
      title={role.name}
      subtitle={`${members} ${members === 1 ? "member" : "members"} · ${role.department}`}
      headerRight={
        <>
          {role.roleType === "observer" && <Badge tone="amber">View only</Badge>}
          {!canManage ? <Badge tone="gray">View only access</Badge> : dirty ? <><DrawerCancelButton onClick={() => setForm({ name: role.name, description: role.description, department: role.department })} /><DrawerSaveButton onClick={save} /></> : null}
        </>
      }
    >
      <SectionCard title="Role">
        <fieldset disabled={!canManage} className="m-0 grid min-w-0 grid-cols-1 gap-4 border-0 p-0 md:grid-cols-2">
          <div><label className={FIELD_LABEL}>Name</label><div className={INPUT_BOX}><input aria-label="Role name" className={INPUT_TEXT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div></div>
          <div><label className={FIELD_LABEL}>Department</label><div className={INPUT_BOX}><input aria-label="Department" className={INPUT_TEXT} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div></div>
          <div className="md:col-span-2"><label className={FIELD_LABEL}>Description</label><div className={INPUT_BOX}><textarea aria-label="Description" rows={2} className={INPUT_TEXT + " resize-y"} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div></div>
        </fieldset>
      </SectionCard>

      <SectionCard title="Permissions" actions={<span className="text-[11px] text-slate-400">Changes apply immediately</span>}>
        {role.id === "admin" && <p className="mb-3 text-xs text-slate-500">Admin always has full access so nobody gets locked out.</p>}
        {role.roleType === "observer" && <p className="mb-3 text-xs text-slate-500">Observers can only read. Add, update, delete, export and assign are not available.</p>}
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#475569]">Module</th>
                {PERM_ACTIONS.map((a) => <th key={a.key} className="px-2 py-2 text-[11px] font-bold uppercase tracking-wider text-[#475569]">{a.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {PERM_MODULES.map((m) => {
                const row = role.permissions[m.key];
                return (
                  <tr key={m.key} className="border-t border-[#E2E8F0]">
                    <td className="px-3 py-1.5 font-semibold text-[#1E293B]">{m.label}</td>
                    {PERM_ACTIONS.map((a) => (
                      <td key={a.key} className="px-2 py-1.5">
                        <select
                          aria-label={`${m.label} ${a.label}`}
                          disabled={cellDisabled(a.key)}
                          value={row[a.key]}
                          onChange={(e) => setPermission(role.id, m.key, a.key, e.target.value as Scope)}
                          className={`h-6 w-[72px] rounded-lg border border-[#E2E8F0] bg-white px-1 text-xs font-semibold outline-none focus:border-blue-500 disabled:bg-slate-50 cursor-pointer disabled:cursor-not-allowed ${TONE[row[a.key]]}`}
                        >
                          {SCOPES.map((s) => (
                            <option key={s.key} value={s.key} disabled={a.key !== "read" && RANK[s.key] > RANK[row.read]}>{SHORT[s.key]}</option>
                          ))}
                        </select>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">All = every record, Team = the team's records, Own = only records assigned to the person, None = access denied. Add, update, delete, export and assign cannot exceed Read.</p>
      </SectionCard>
    </DrawerShell>
  );
}

export function RolesPanel({ q, canManage, addOpen, onAddClose }: { q: string; canManage: boolean; addOpen: boolean; onAddClose: () => void }) {
  const roles = useRoles();
  const team = useTeam();
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const [nf, setNf] = useState({ name: "", description: "", department: "", roleType: "responsible" as Role["roleType"], basedOn: "exec" });

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return roles.filter((r) => !n || `${r.name} ${r.department} ${r.description}`.toLowerCase().includes(n));
  }, [roles, q]);

  const cols: TableColumn<Role>[] = [
    { id: "name", header: "Role", render: roleBadges },
    { id: "dept", header: "Department", render: (r) => <span className="text-slate-600">{r.department}</span> },
    { id: "members", header: "Members", align: "right", render: (r) => <span className="font-mono text-slate-600">{team.filter((m) => m.roleId === r.id).length}</span> },
    { id: "access", header: "Modules with access", align: "right", render: (r) => <span className="font-mono text-slate-600">{PERM_MODULES.filter((m) => r.permissions[m.key].read !== "none").length}/{PERM_MODULES.length}</span> },
    { id: "desc", header: "Description", maxWidth: 420, render: (r) => <span className="block truncate text-slate-500">{r.description}</span> },
  ];

  const close = () => { onAddClose(); setNf({ name: "", description: "", department: "", roleType: "responsible", basedOn: "exec" }); };
  const create = () => {
    const r = addRole({ name: nf.name, description: nf.description, department: nf.department || undefined, roleType: nf.roleType, basedOn: nf.basedOn });
    if (!r) return toast("Enter a unique role name", "error");
    toast(`Role "${r.name}" created`);
    close();
    setOpenId(r.id);
  };

  return (
    <>
      <TableComponent<Role>
        className="border-t-0"
        data={rows}
        columns={cols}
        enableSelection={false}
        onRowClick={(r) => setOpenId(r.id)}
        rowClassName={(r) => (openId === r.id ? "bg-[#E8F0FE]" : "")}
        rowActions={(r) => [
          { label: canManage ? "Edit permissions" : "View permissions", icon: canManage ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />, onClick: (x) => setOpenId(x.id) },
          { label: "Duplicate", icon: <Copy className="h-3.5 w-3.5" />, hidden: !canManage, onClick: (x) => { const c = duplicateRole(x.id); if (c) { toast(`Created "${c.name}"`); setOpenId(c.id); } else toast("Could not duplicate the role", "error"); } },
          { label: "Delete", icon: <Trash2 className="h-3.5 w-3.5" />, isDanger: true, hidden: !canManage || r.isDefault, onClick: setDeleting },
        ]}
        emptyMessage="No roles match your search."
      />
      {openId && <RoleDrawer key={openId} id={openId} canManage={canManage} onClose={() => setOpenId(null)} />}

      <Modal
        isOpen={addOpen}
        onClose={close}
        title="New role"
        footer={<><DrawerCancelButton onClick={close} /><DrawerSaveButton disabled={!nf.name.trim()} onClick={create}>Create role</DrawerSaveButton></>}
      >
        <div className="space-y-3">
          <div><label className={FIELD_LABEL}>Name *</label><div className={INPUT_BOX}><input autoFocus aria-label="Role name" className={INPUT_TEXT} value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} placeholder="e.g. Billing specialist" /></div></div>
          <div><label className={FIELD_LABEL}>Description</label><div className={INPUT_BOX}><input aria-label="Description" className={INPUT_TEXT} value={nf.description} onChange={(e) => setNf({ ...nf, description: e.target.value })} /></div></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={FIELD_LABEL}>Department</label><div className={INPUT_BOX}><input aria-label="Department" className={INPUT_TEXT} value={nf.department} onChange={(e) => setNf({ ...nf, department: e.target.value })} /></div></div>
            <div><label className={FIELD_LABEL}>Type</label><div className={INPUT_BOX}><select aria-label="Role type" className={INPUT_TEXT + " cursor-pointer"} value={nf.roleType} onChange={(e) => setNf({ ...nf, roleType: e.target.value as Role["roleType"] })}><option value="responsible">Responsible (can act)</option><option value="observer">Observer (view only)</option></select></div></div>
          </div>
          <div><label className={FIELD_LABEL}>Start from permissions of</label><div className={INPUT_BOX}><select aria-label="Based on" className={INPUT_TEXT + " cursor-pointer"} value={nf.basedOn} onChange={(e) => setNf({ ...nf, basedOn: e.target.value })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div></div>
        </div>
      </Modal>

      <Modal
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete role?"
        footer={<><DrawerCancelButton onClick={() => setDeleting(null)} /><DrawerSaveButton className="!bg-red-600 hover:!bg-red-700" onClick={() => { if (deleting) { const res = removeRole(deleting.id); if (res.ok) { toast(`"${deleting.name}" deleted`, "info"); if (openId === deleting.id) setOpenId(null); } else toast(res.error ?? "Could not delete", "error"); } setDeleting(null); }}>Delete</DrawerSaveButton></>}
      >
        <p className="text-xs text-[#1E293B]">Delete "{deleting?.name}"? Roles that members still hold cannot be deleted.</p>
      </Modal>
    </>
  );
}
