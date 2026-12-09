import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, Pencil, PauseCircle, PlayCircle, Trash2 } from "lucide-react";
import { useApp } from "../../context";
import { PAYERS } from "../../data/refdata";
import { addMember, editMember, inviteLink, removeMember, setMemberStatus, useRoles, useTeam, type Member, type MemberStatus } from "../../data/teamStore";
import { Badge, DrawerCancelButton, DrawerSaveButton, DrawerShell, EntityAvatar, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal, SectionCard, TableComponent, toast, type BadgeTone, type TableColumn } from "../../kit";

const STATUS_TONE: Record<MemberStatus, BadgeTone> = { Active: "green", Invited: "amber", Suspended: "red" };

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function TeamRoleChip({ roleId }: { roleId: string }) {
  const roles = useRoles();
  const r = roles.find((x) => x.id === roleId);
  if (!r) return <Badge tone="gray">Unknown</Badge>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge tone={r.id === "admin" || r.id === "lead" ? "navy" : "blue"}>{r.name}</Badge>
      {r.roleType === "observer" && <Badge tone="gray">View only</Badge>}
    </span>
  );
}

function PayerPicker({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PAYERS.map((p) => {
        const on = value.includes(p.id);
        return (
          <button
            key={p.id}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])}
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${on ? "border-[#1E293B] bg-[#1E293B] text-white" : "border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50"}`}
          >
            {p.name}
          </button>
        );
      })}
    </div>
  );
}

function InviteBox({ member }: { member: Member }) {
  const link = inviteLink(member.id);
  if (!link) return null;
  return (
    <div className="space-y-2">
      <div className={INPUT_BOX}><input readOnly aria-label="Invitation link" className={INPUT_TEXT + " font-mono"} value={link} onFocus={(e) => e.currentTarget.select()} /></div>
      <div className="flex gap-2">
        <button type="button" onClick={async () => { const ok = await copyText(link); toast(ok ? "Invitation link copied" : "Could not copy, select the link and copy it", ok ? "ok" : "error"); }} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"><Copy className="h-3.5 w-3.5" /> Copy link</button>
        <button type="button" onClick={() => window.open(link, "_blank", "noopener")} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"><ExternalLink className="h-3.5 w-3.5" /> Open in new tab</button>
      </div>
    </div>
  );
}

function AddUserDrawer({ onClose }: { onClose: () => void }) {
  const roles = useRoles();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("exec");
  const [capacity, setCapacity] = useState(20);
  const [payerIds, setPayerIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Member | null>(null);

  const submit = () => {
    const res = addMember({ name, email, roleId, capacity, payerIds });
    if (!res.ok) return setError(res.error);
    setCreated(res.member);
    toast(`${res.member.name} invited`);
  };

  return (
    <DrawerShell
      isOpen
      onClose={onClose}
      avatar={<EntityAvatar label={created?.name || name || "New"} />}
      title={created ? "Invitation ready" : "Add user"}
      subtitle={created ? created.email : "They join as Invited until they accept the link"}
      headerRight={created ? <DrawerSaveButton onClick={onClose}>Done</DrawerSaveButton> : <><DrawerCancelButton onClick={onClose} /><DrawerSaveButton onClick={submit}>Send invite</DrawerSaveButton></>}
    >
      {created ? (
        <SectionCard title="Invitation link">
          <p className="mb-3 text-xs text-slate-600">{created.name} is now an Invited member. Share this link with them; no email is sent from the prototype.</p>
          <InviteBox member={created} />
        </SectionCard>
      ) : (
        <SectionCard title="User">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div><label className={FIELD_LABEL}>Name *</label><div className={INPUT_BOX}><input autoFocus aria-label="Name" className={INPUT_TEXT} value={name} onChange={(e) => { setName(e.target.value); setError(""); }} placeholder="Full name" /></div></div>
            <div><label className={FIELD_LABEL}>Email *</label><div className={INPUT_BOX}><input aria-label="Email" type="email" className={INPUT_TEXT} value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} placeholder="name@company.com" /></div></div>
            <div><label className={FIELD_LABEL}>Role</label><div className={INPUT_BOX}><select aria-label="Role" className={INPUT_TEXT + " cursor-pointer"} value={roleId} onChange={(e) => setRoleId(e.target.value)}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div></div>
            <div><label className={FIELD_LABEL}>Capacity (open claims)</label><div className={INPUT_BOX}><input aria-label="Capacity" type="number" min={0} className={INPUT_TEXT} value={capacity} onChange={(e) => setCapacity(Math.max(0, Number(e.target.value) || 0))} /></div></div>
            <div className="md:col-span-2"><label className={FIELD_LABEL}>Payers they handle</label><PayerPicker value={payerIds} onChange={setPayerIds} /></div>
          </div>
          {error && <p role="alert" className="mt-3 text-xs font-medium text-red-600">{error}</p>}
        </SectionCard>
      )}
    </DrawerShell>
  );
}

function MemberDrawer({ id, canManage, isSelf, onClose, onRemove }: { id: string; canManage: boolean; isSelf: boolean; onClose: () => void; onRemove: (m: Member) => void }) {
  const roles = useRoles();
  const team = useTeam();
  const m = team.find((x) => x.id === id);
  const [form, setForm] = useState(() => ({ name: m?.name ?? "", email: m?.email ?? "", roleId: m?.roleId ?? "exec", capacity: m?.capacity ?? 0, payerIds: m?.payerIds ?? [] }));
  if (!m) return null;
  const dirty = form.name !== m.name || form.email !== m.email || form.roleId !== m.roleId || form.capacity !== m.capacity || form.payerIds.join() !== m.payerIds.join();
  const save = () => {
    if (!form.name.trim()) return toast("Name is required", "error");
    if (!editMember(m.id, { ...form, name: form.name.trim(), email: form.email.trim() })) return toast("Enter a valid email that is not already on the team", "error");
    toast(`${form.name} saved`);
  };
  return (
    <DrawerShell
      isOpen
      onClose={onClose}
      avatar={<EntityAvatar label={m.name} />}
      title={m.name}
      subtitle={m.email}
      headerRight={
        <>
          <Badge tone={STATUS_TONE[m.status]} dot>{m.status}</Badge>
          {!canManage ? <Badge tone="gray">View only</Badge> : dirty ? <><DrawerCancelButton onClick={() => setForm({ name: m.name, email: m.email, roleId: m.roleId, capacity: m.capacity, payerIds: m.payerIds })} /><DrawerSaveButton onClick={save} /></> : null}
        </>
      }
    >
      <SectionCard title="Profile">
        <fieldset disabled={!canManage} className="m-0 grid min-w-0 grid-cols-1 gap-4 border-0 p-0 md:grid-cols-2">
          <div><label className={FIELD_LABEL}>Name</label><div className={INPUT_BOX}><input aria-label="Name" className={INPUT_TEXT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div></div>
          <div><label className={FIELD_LABEL}>Email</label><div className={INPUT_BOX}><input aria-label="Email" className={INPUT_TEXT} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div></div>
          <div><label className={FIELD_LABEL}>Role</label><div className={INPUT_BOX}><select aria-label="Role" className={INPUT_TEXT + " cursor-pointer"} value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div></div>
          <div><label className={FIELD_LABEL}>Capacity (open claims)</label><div className={INPUT_BOX}><input aria-label="Capacity" type="number" min={0} className={INPUT_TEXT} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Math.max(0, Number(e.target.value) || 0) })} /></div></div>
          <div className="md:col-span-2"><label className={FIELD_LABEL}>Payers they handle</label><PayerPicker value={form.payerIds} onChange={(v) => setForm({ ...form, payerIds: v })} disabled={!canManage} /></div>
        </fieldset>
      </SectionCard>
      {m.status === "Invited" && <SectionCard title="Invitation link"><InviteBox member={m} /></SectionCard>}
      {canManage && (
        <SectionCard title="Access">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">{isSelf ? "You cannot suspend or remove yourself." : m.status === "Suspended" ? "Suspended users cannot sign in." : "Suspend to block sign-in without removing history."}</p>
            <div className="flex gap-2">
              {m.status !== "Invited" && (
                <button type="button" disabled={isSelf} onClick={() => { setMemberStatus(m.id, m.status === "Suspended" ? "Active" : "Suspended"); toast(m.status === "Suspended" ? `${m.name} reactivated` : `${m.name} suspended`, "info"); }} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer">{m.status === "Suspended" ? "Reactivate" : "Suspend"}</button>
              )}
              <button type="button" disabled={isSelf} onClick={() => onRemove(m)} className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer">Remove</button>
            </div>
          </div>
        </SectionCard>
      )}
    </DrawerShell>
  );
}

export function TeamUsers({ q, canManage, addOpen, onAddClose }: { q: string; canManage: boolean; addOpen: boolean; onAddClose: () => void }) {
  const { persona } = useApp();
  const team = useTeam();
  const roles = useRoles();
  const [openId, setOpenId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  useEffect(() => { if (addOpen) setOpenId(null); }, [addOpen]);

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return team.filter((m) => !n || `${m.name} ${m.email} ${roles.find((r) => r.id === m.roleId)?.name ?? ""} ${m.status}`.toLowerCase().includes(n));
  }, [team, roles, q]);

  const copy = async (m: Member) => {
    const link = inviteLink(m.id);
    if (link && (await copyText(link))) toast("Invitation link copied");
    else toast(link ? "Could not copy the link" : "No invitation link for this user", "error");
  };

  const cols: TableColumn<Member>[] = [
    { id: "name", header: "Name", render: (m) => <span className="flex items-center gap-2 font-semibold text-[#1E293B]"><EntityAvatar label={m.name} className="!h-5 !w-5 !text-[9px]" />{m.name}{m.id === persona.userId && <span className="text-[10px] font-medium text-slate-400">(you)</span>}</span> },
    { id: "role", header: "Role", render: (m) => <TeamRoleChip roleId={m.roleId} /> },
    { id: "email", header: "Email", render: (m) => <span className="text-slate-600">{m.email}</span> },
    { id: "status", header: "Status", render: (m) => <Badge tone={STATUS_TONE[m.status]} dot>{m.status}</Badge> },
    { id: "capacity", header: "Capacity", align: "right", render: (m) => <span className="font-mono text-slate-600">{m.capacity || "-"}</span> },
  ];

  return (
    <>
      <TableComponent<Member>
        className="border-t-0"
        data={rows}
        columns={cols}
        enableSelection={false}
        onRowClick={(m) => setOpenId(m.id)}
        rowClassName={(m) => (openId === m.id ? "bg-[#E8F0FE]" : "")}
        rowActions={(m) => [
          { label: canManage ? "Edit" : "View", icon: <Pencil className="h-3.5 w-3.5" />, onClick: (x) => setOpenId(x.id) },
          { label: "Copy invitation link", icon: <Copy className="h-3.5 w-3.5" />, hidden: m.status !== "Invited" || !canManage, onClick: copy },
          { label: m.status === "Suspended" ? "Reactivate" : "Suspend", icon: m.status === "Suspended" ? <PlayCircle className="h-3.5 w-3.5" /> : <PauseCircle className="h-3.5 w-3.5" />, hidden: !canManage || m.status === "Invited", disabled: m.id === persona.userId, onClick: (x) => { setMemberStatus(x.id, x.status === "Suspended" ? "Active" : "Suspended"); toast(x.status === "Suspended" ? `${x.name} reactivated` : `${x.name} suspended`, "info"); } },
          { label: "Remove", icon: <Trash2 className="h-3.5 w-3.5" />, isDanger: true, hidden: !canManage, disabled: m.id === persona.userId, onClick: (x) => setRemoving(x) },
        ]}
        emptyMessage="No users match your search."
      />
      {addOpen && <AddUserDrawer onClose={onAddClose} />}
      {openId && !addOpen && <MemberDrawer key={openId} id={openId} canManage={canManage} isSelf={openId === persona.userId} onClose={() => setOpenId(null)} onRemove={setRemoving} />}
      <Modal
        isOpen={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove user?"
        footer={<><DrawerCancelButton onClick={() => setRemoving(null)} /><DrawerSaveButton className="!bg-red-600 hover:!bg-red-700" onClick={() => { if (removing) { removeMember(removing.id); toast(`${removing.name} removed`, "info"); if (openId === removing.id) setOpenId(null); } setRemoving(null); }}>Remove</DrawerSaveButton></>}
      >
        <p className="text-xs text-[#1E293B]">{removing?.name} loses access. Claims already assigned to them keep their name but should be reassigned.</p>
      </Modal>
    </>
  );
}
