import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Building2, Check, ExternalLink, Trash2 } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { canEditClinics } from "../data/permissions";
import { useCases } from "../data/store";
import { CLINICS, payerById } from "../data/refdata";
import { CLINIC_PROFILES } from "../data/playbooks";
import type { ClaimCase } from "../data/types";
import { fmtMoney } from "../lib/format";
import { useLocalState } from "../components/ui";
import { LinkedClaims } from "../components/shell/LinkedClaims";
import { visibleCases } from "../components/shell/access";
import {
  Badge, DrawerCancelButton, DrawerSaveButton, DrawerShell, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, MetricCapsuleRow, PageHeader, PageTopBar, SectionCard, TableComponent, toast,
  type TableColumn,
} from "../kit";

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);

interface Override {
  done: Record<string, boolean>;
  feeModel: string;
  contact: string;
  notes: string[];
}
type Overrides = Record<string, Override>;

const base = (id: string): Override => {
  const p = CLINIC_PROFILES[id];
  return {
    done: Object.fromEntries(p.onboarding.map((o) => [o.step, o.done])),
    feeModel: p.feeModel,
    contact: p.contact,
    notes: [...p.notes],
  };
};

interface Row {
  id: string;
  clinic: (typeof CLINICS)[number];
  open: number;
  total: number;
  waiting: number;
  avg: number | null;
  outstanding: number;
  rejection: number | null;
}

export default function Clinics() {
  const all = useCases();
  const [ov, setOv] = useLocalState<Overrides>("rcm_ma_clinics_v1", {});
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const { persona } = useApp();

  const get = (id: string): Override => ov[id] ?? base(id);

  const rows: Row[] = useMemo(
    () =>
      CLINICS.map((clinic) => {
        const mine = all.filter((c) => c.clinicId === clinic.id);
        const open = mine.filter((c) => c.stage !== "closed");
        const decided = mine.filter((c) => c.decision);
        const paid = decided.filter((c) => c.decision!.approved > 0);
        const avg = paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null;
        const waiting = mine.filter((c) => c.stage === "waiting_clinic");
        const outstanding = open.reduce((s, c) => s + c.amount, 0);
        return { id: clinic.id, clinic, open: open.length, total: mine.length, waiting: waiting.length, avg, outstanding, rejection: pct(decided.length - paid.length, decided.length) };
      }),
    [all],
  );

  const totals = {
    open: rows.reduce((n, r) => n + r.open, 0),
    waiting: rows.reduce((n, r) => n + r.waiting, 0),
    pending: CLINICS.reduce((n, c) => n + Object.values(get(c.id).done).filter((d) => !d).length, 0),
  };

  const list = rows.filter((r) => `${r.clinic.name} ${r.clinic.country}`.toLowerCase().includes(q.trim().toLowerCase()));
  const update = (id: string, patch: Partial<Override>) => setOv({ ...ov, [id]: { ...get(id), ...patch } });

  const columns: TableColumn<Row>[] = [
    { id: "name", header: "Clinic", render: (r) => <span className="font-semibold text-[#1E293B]">{r.clinic.name}</span> },
    { id: "country", header: "Country", render: (r) => <span>{r.clinic.country}</span> },
    { id: "open", header: "Open cases", render: (r) => <span className="tabular-nums">{r.open}<span className="text-slate-400"> / {r.total}</span></span> },
    { id: "waiting", header: "Waiting on clinic", render: (r) => (r.waiting ? <Badge tone="amber">{r.waiting}</Badge> : <span className="text-slate-400">0</span>) },
    { id: "rejection", header: "Rejection rate", render: (r) => <span className="font-mono">{r.rejection === null ? "—" : `${r.rejection}%`}</span> },
    { id: "avg", header: "Avg days to settle", render: (r) => <span className="font-mono">{r.avg === null ? "—" : r.avg.toFixed(1)}</span> },
    {
      id: "onboarding",
      header: "Onboarding",
      render: (r) => {
        const steps = Object.values(get(r.id).done);
        const done = steps.filter(Boolean).length;
        return <Badge tone={done === steps.length ? "green" : "amber"} dot>{done}/{steps.length}</Badge>;
      },
    },
  ];

  const selected = rows.find((r) => r.id === openId) ?? null;

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader title="Clinics" subtitle="The clinics we serve, how they are doing, and where onboarding stands. Clinics never log in here; they work in MA." />
        <MetricCapsuleRow
          items={[
            { label: "Clinics served", value: CLINICS.length },
            { label: "Open cases", value: totals.open },
            { label: "Waiting on clinics", value: totals.waiting, valueColor: totals.waiting ? "#b45309" : undefined },
            { label: "Onboarding steps left", value: totals.pending },
          ]}
        />
        <div>
          <PageTopBar isBottomPanelAttached searchQuery={q} onSearchChange={setQ} searchPlaceholder="Search clinics, countries" resultsCount={list.length} />
          <TableComponent<Row>
            className="border-t-0"
            data={list}
            columns={columns}
            enableSelection={false}
            onRowClick={(r) => setOpenId(r.id)}
            rowClassName={(r) => (r.id === openId ? "bg-[#E8F0FE]" : "")}
            emptyMessage="No clinics match your search."
          />
        </div>
        {selected && (
          <ClinicDrawer
            key={selected.id}
            row={selected}
            value={get(selected.id)}
            readOnly={!canEditClinics(persona)}
            linked={visibleCases(all, persona).filter((c) => c.clinicId === selected.id)}
            onClose={() => setOpenId(null)}
            onSave={(patch, msg) => {
              update(selected.id, patch);
              toast(msg);
            }}
          />
        )}
      </div>
    </div>
  );
}

function ClinicDrawer({ row, value, readOnly, linked, onClose, onSave }: { row: Row; value: Override; readOnly: boolean; linked: ClaimCase[]; onClose: () => void; onSave: (patch: Partial<Override>, msg: string) => void }) {
  const profile = CLINIC_PROFILES[row.id];
  const [fee, setFee] = useState(value.feeModel);
  const [contact, setContact] = useState(value.contact);
  const [newNote, setNewNote] = useState("");
  const steps = Object.entries(value.done);
  const done = steps.filter(([, d]) => d).length;
  const dirty = fee !== value.feeModel || contact !== value.contact;

  return (
    <DrawerShell
      isOpen
      onClose={onClose}
      icon={<Building2 className="w-4 h-4" />}
      title={row.clinic.name}
      subtitle={`${row.clinic.country} · ${row.open} open cases · ${fmtMoney(row.outstanding, row.clinic.currency, true)} still open`}
      headerRight={
        <>
          {readOnly && <Badge tone="gray">View only</Badge>}
          <Badge tone={done === steps.length ? "green" : "amber"} dot>Onboarding {done}/{steps.length}</Badge>
          {!readOnly && dirty && (
            <>
              <DrawerCancelButton onClick={() => { setFee(value.feeModel); setContact(value.contact); }} />
              <DrawerSaveButton onClick={() => onSave({ feeModel: fee.trim(), contact: contact.trim() }, "Contract details saved")} />
            </>
          )}
        </>
      }
    >
      <SectionCard
        title="Cases"
        actions={
          <Link to={`/claims?clinic=${row.id}`} onClick={onClose} className="text-xs font-semibold text-[#1456f0] hover:underline flex items-center gap-1">
            View cases <ExternalLink className="w-3 h-3" />
          </Link>
        }
      >
        <div className="grid grid-cols-4 gap-3 text-xs">
          {[["Open", String(row.open)], ["Waiting on clinic", String(row.waiting)], ["Rejection rate", row.rejection === null ? "—" : `${row.rejection}%`], ["Avg days to settle", row.avg === null ? "—" : row.avg.toFixed(1)]].map(([k, v]) => (
            <div key={k}>
              <div className={FIELD_LABEL}>{k}</div>
              <div className="text-sm font-semibold text-[#1E293B] font-mono">{v}</div>
            </div>
          ))}
        </div>
      </SectionCard>

      <LinkedClaims cases={linked} viewAll={`/claims?clinic=${row.id}`} onNavigate={onClose} />

      <SectionCard title="Onboarding checklist" actions={<span className="text-[11px] text-slate-400">{done}/{steps.length} done</span>}>
        <ul className="space-y-1.5">
          {steps.map(([step, d]) => (
            <li key={step}>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => onSave({ done: { ...value.done, [step]: !d } }, d ? `Reopened: ${step}` : `Ticked: ${step}`)}
                className="flex w-full items-center gap-3 rounded-xl border border-[#E2E8F0] px-3 py-2 text-left text-xs cursor-pointer enabled:hover:bg-[#F1F5F9] disabled:cursor-default"
              >
                <span className={clsx("flex h-4 w-4 items-center justify-center rounded border", d ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white")}>{d && <Check className="h-3 w-3" />}</span>
                <span className={d ? "text-slate-400 line-through" : "font-medium text-[#1E293B]"}>{step}</span>
              </button>
            </li>
          ))}
        </ul>
      </SectionCard>

      <SectionCard title="Contract & contacts">
        <div className="grid grid-cols-1 gap-4">
          <div>
            <label className={FIELD_LABEL}>Fee model</label>
            <div className={INPUT_BOX}><input className={INPUT_TEXT} value={fee} disabled={readOnly} onChange={(e) => setFee(e.target.value)} /></div>
          </div>
          <div>
            <label className={FIELD_LABEL}>Main contact</label>
            <div className={INPUT_BOX}><input className={INPUT_TEXT} value={contact} disabled={readOnly} onChange={(e) => setContact(e.target.value)} /></div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Payers enrolled">
        <div className="flex flex-wrap gap-1.5">
          {profile.payerIds.map((id) => (
            <Link key={id} to={`/payers?p=${id}`} onClick={onClose}><Badge tone="blue">{payerById(id).name}</Badge></Link>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Notes">
        <ul className="space-y-1.5">
          {value.notes.map((n, idx) => (
            <li key={`${idx}-${n}`} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-[#1E293B]">
              <span>{n}</span>
              {!readOnly && (
                <button type="button" aria-label="Remove note" onClick={() => onSave({ notes: value.notes.filter((_, j) => j !== idx) }, "Note removed")} className="cursor-pointer text-slate-400 hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
          {value.notes.length === 0 && <li className="text-xs text-slate-400">No notes yet.</li>}
        </ul>
        {!readOnly && (
          <div className="mt-3 flex gap-2">
            <div className={clsx(INPUT_BOX, "flex-1")}>
              <input
                className={INPUT_TEXT}
                placeholder="Add a note"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newNote.trim()) {
                    onSave({ notes: [...value.notes, newNote.trim()] }, "Note added");
                    setNewNote("");
                  }
                }}
              />
            </div>
            <DrawerSaveButton disabled={!newNote.trim()} onClick={() => { onSave({ notes: [...value.notes, newNote.trim()] }, "Note added"); setNewNote(""); }}>Add</DrawerSaveButton>
          </div>
        )}
      </SectionCard>
    </DrawerShell>
  );
}
