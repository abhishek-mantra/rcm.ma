import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Building2, Check, ChevronRight, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { canEditClinics } from "../data/permissions";
import { useCases } from "../data/store";
import { CLINICS, payerById } from "../data/refdata";
import { CLINIC_PROFILES } from "../data/playbooks";
import { fmtMoney } from "../lib/format";
import { Bar, Button, Chip, CountUp, Modal, PageHeader, Reveal, Tile, toast, useLocalState } from "../components/ui";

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

export default function Clinics() {
  const all = useCases();
  const [ov, setOv] = useLocalState<Overrides>("rcm_ma_clinics_v1", {});
  const [openId, setOpenId] = useState<string | null>(null);
  const { persona } = useApp();

  const get = (id: string): Override => ov[id] ?? base(id);

  const rows = useMemo(
    () =>
      CLINICS.map((clinic) => {
        const mine = all.filter((c) => c.clinicId === clinic.id);
        const open = mine.filter((c) => c.stage !== "closed");
        const decided = mine.filter((c) => c.decision);
        const paid = decided.filter((c) => c.decision!.approved > 0);
        const avg = paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null;
        const waiting = mine.filter((c) => c.stage === "waiting_clinic");
        const outstanding = open.reduce((s, c) => s + c.amount, 0);
        return { clinic, open, waiting, avg, outstanding, rejection: pct(decided.length - paid.length, decided.length), total: mine.length };
      }),
    [all],
  );

  const totals = {
    open: rows.reduce((n, r) => n + r.open.length, 0),
    waiting: rows.reduce((n, r) => n + r.waiting.length, 0),
    pending: CLINICS.reduce((n, c) => n + Object.values(get(c.id).done).filter((d) => !d).length, 0),
  };

  const update = (id: string, patch: Partial<Override>) => setOv({ ...ov, [id]: { ...get(id), ...patch } });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Reveal>
        <PageHeader title="Clinics" subtitle="The clinics we serve, how they are doing, and where onboarding stands. Clinics never log in here; they work in MA." />
      </Reveal>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Tile i={1} label="Clinics served" accent="var(--primary)"><CountUp value={CLINICS.length} className="text-3xl font-semibold" /></Tile>
        <Tile i={2} label="Open cases"><CountUp value={totals.open} className="text-3xl font-semibold" /></Tile>
        <Tile i={3} label="Waiting on clinics" accent="var(--warning)"><CountUp value={totals.waiting} className="text-3xl font-semibold text-[var(--warning)]" /></Tile>
        <Tile i={4} label="Onboarding steps left"><CountUp value={totals.pending} className="text-3xl font-semibold" /></Tile>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {rows.map(({ clinic, open, waiting, avg, outstanding, rejection, total }, i) => {
          const cur = get(clinic.id);
          const steps = Object.values(cur.done);
          const done = steps.filter(Boolean).length;
          const full = done === steps.length;
          return (
            <Reveal key={clinic.id} i={i + 5}>
              <button onClick={() => setOpenId(clinic.id)} className="glass lift block w-full cursor-pointer rounded-3xl p-6 text-left">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]"><Building2 className="h-5 w-5" /></span>
                    <div>
                      <h2 className="text-lg font-semibold">{clinic.name}</h2>
                      <p className="text-xs text-[var(--muted-foreground)]">{clinic.country} · {clinic.currency}</p>
                    </div>
                  </div>
                  <Chip tone={full ? "green" : "amber"} dot>{full ? "Fully onboarded" : `Onboarding ${done}/${steps.length}`}</Chip>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                  <Metric label="Open cases" value={<>{open.length}<span className="ml-1 text-xs font-normal text-[var(--muted-foreground)]">of {total}</span></>} />
                  <Metric label="Waiting on clinic" value={<span className={waiting.length ? "text-[var(--warning)]" : ""}>{waiting.length}</span>} />
                  <Metric label="Rejection rate" value={rejection === null ? "—" : `${rejection}%`} />
                  <Metric label="Avg days to settle" value={avg === null ? "—" : avg.toFixed(1)} />
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 flex justify-between text-xs text-[var(--muted-foreground)]">
                    <span>Onboarding</span>
                    <span>{Math.round((done / steps.length) * 100)}%</span>
                  </div>
                  <Bar pct={(done / steps.length) * 100} tone={full ? "var(--success)" : "var(--primary)"} delay={0.2} />
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-[var(--muted-foreground)]">Claimed, still open</div>
                    <div className="font-semibold">{fmtMoney(outstanding, clinic.currency, true)}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)]">Details <ChevronRight className="h-4 w-4" /></span>
                </div>
              </button>
            </Reveal>
          );
        })}
      </div>

      {rows.map(({ clinic, open, waiting, outstanding }) => (
        <ClinicModal
          key={clinic.id}
          open={openId === clinic.id}
          onClose={() => setOpenId(null)}
          clinicId={clinic.id}
          name={clinic.name}
          openCount={open.length}
          waitingCount={waiting.length}
          outstanding={fmtMoney(outstanding, clinic.currency, true)}
          value={get(clinic.id)}
          readOnly={!canEditClinics(persona)}
          onSave={(patch, msg) => {
            update(clinic.id, patch);
            toast(msg);
          }}
        />
      ))}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-[var(--muted-foreground)]">{label}</div>
      <div className="text-xl font-semibold font-[var(--font-display)]">{value}</div>
    </div>
  );
}

function ClinicModal({
  open,
  onClose,
  clinicId,
  name,
  openCount,
  waitingCount,
  outstanding,
  value,
  readOnly,
  onSave,
}: {
  readOnly: boolean;
  open: boolean;
  onClose: () => void;
  clinicId: string;
  name: string;
  openCount: number;
  waitingCount: number;
  outstanding: string;
  value: Override;
  onSave: (patch: Partial<Override>, msg: string) => void;
}) {
  const profile = CLINIC_PROFILES[clinicId];
  const [fee, setFee] = useState(value.feeModel);
  const [contact, setContact] = useState(value.contact);
  const [newNote, setNewNote] = useState("");
  const steps = Object.entries(value.done);
  const done = steps.filter(([, d]) => d).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={name}
      subtitle={`${openCount} open cases · ${outstanding} still open`}
      width={680}
      footer={
        <>
          <Link to={`/claims?clinic=${clinicId}`} onClick={onClose}><Button>View this clinic's cases</Button></Link>
          {waitingCount > 0 && <Link to="/queues?q=clinic" onClick={onClose}><Button>{waitingCount} waiting on clinic</Button></Link>}
          <Button variant="primary" onClick={onClose}>Done</Button>
        </>
      }
    >
      <div className="space-y-6">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Onboarding checklist</h3>
            <span className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">{readOnly && <Chip>View only</Chip>}{done}/{steps.length} done</span>
          </div>
          <ul className="space-y-1.5">
            {steps.map(([step, d]) => (
              <li key={step}>
                <button
                  disabled={readOnly}
                  onClick={() => onSave({ done: { ...value.done, [step]: !d } }, d ? `Reopened: ${step}` : `Ticked: ${step}`)}
                  className="flex w-full cursor-pointer items-center disabled:cursor-default disabled:hover:bg-[var(--muted)] gap-3 rounded-2xl bg-[var(--muted)] px-3 py-2.5 text-left text-sm transition hover:bg-[var(--primary-soft)]"
                >
                  <span className={clsx("flex h-5 w-5 items-center justify-center rounded-full border", d ? "border-emerald-500 bg-emerald-500 text-white" : "border-[var(--warning)] bg-white")}>
                    {d && <Check className="h-3 w-3" />}
                  </span>
                  <span className={d ? "text-[var(--muted-foreground)] line-through" : "font-medium"}>{step}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">Enrolled with</h3>
          <div className="flex flex-wrap gap-1.5">
            {profile.payerIds.map((id) => (
              <Link key={id} to={`/payers?p=${id}`} onClick={onClose}><Chip tone="blue">{payerById(id).name}</Chip></Link>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Contract and account</h3>
          <label className="block text-xs text-[var(--muted-foreground)]">
            Fee model
            <input className="field mt-1 w-full" value={fee} disabled={readOnly} onChange={(e) => setFee(e.target.value)} />
          </label>
          <label className="block text-xs text-[var(--muted-foreground)]">
            Main contact
            <input className="field mt-1 w-full" value={contact} disabled={readOnly} onChange={(e) => setContact(e.target.value)} />
          </label>
          {!readOnly && (
            <Button size="sm" variant="primary" disabled={fee === value.feeModel && contact === value.contact} onClick={() => onSave({ feeModel: fee.trim(), contact: contact.trim() }, "Contract details saved")}>
              Save details
            </Button>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">Notes</h3>
          <ul className="space-y-1.5">
            {value.notes.map((n, idx) => (
              <li key={`${idx}-${n}`} className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--muted)] px-3 py-2 text-sm">
                <span>{n}</span>
                {!readOnly && (
                  <button aria-label="Remove note" onClick={() => onSave({ notes: value.notes.filter((_, j) => j !== idx) }, "Note removed")} className="cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--danger)]">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!readOnly && <div className="mt-2 flex gap-2">
            <input className="field flex-1" placeholder="Add a note" value={newNote} onChange={(e) => setNewNote(e.target.value)} />
            <Button
              variant="primary"
              disabled={!newNote.trim()}
              onClick={() => {
                onSave({ notes: [...value.notes, newNote.trim()] }, "Note added");
                setNewNote("");
              }}
            >
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>}
        </section>
      </div>
    </Modal>
  );
}
