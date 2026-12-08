import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { ChevronRight, FileCheck2, Phone, Plus, Search, Trash2 } from "lucide-react";
import { useApp } from "../context";
import { canEditPayers } from "../data/permissions";
import { useCases } from "../data/store";
import { PAYERS } from "../data/refdata";
import { PLAYBOOKS } from "../data/playbooks";
import { PROFILE_NAME, checklistFor } from "../data/checklist";
import { payerNeedsPriorAuth } from "../data/playbooks";
import { Avatar, Button, Chip, CountUp, Modal, PageHeader, Reveal, Segmented, Tile, toast, useLocalState } from "../components/ui";

type Kind = "All" | "Insurer" | "TPA";
type Notes = Record<string, string[]>;

export default function Payers() {
  const [params, setParams] = useSearchParams();
  const all = useCases();
  const [filter, setFilter] = useState<Kind>("All");
  const [q, setQ] = useState("");
  const [notes, setNotes] = useLocalState<Notes>("rcm_ma_payer_notes_v1", {});
  const [draft, setDraft] = useState("");
  const { persona } = useApp();
  const editable = canEditPayers(persona);

  const selected = PAYERS.find((p) => p.id === params.get("p")) ?? null;
  const close = () => setParams({});

  const stats = useMemo(
    () =>
      Object.fromEntries(
        PAYERS.map((p) => {
          const mine = all.filter((c) => c.payerId === p.id);
          const decided = mine.filter((c) => c.decision);
          const paid = decided.filter((c) => c.decision!.approved > 0);
          return [
            p.id,
            {
              open: mine.filter((c) => c.stage !== "closed").length,
              total: mine.length,
              rejected: decided.length ? Math.round(((decided.length - paid.length) / decided.length) * 100) : null,
              avg: paid.length ? paid.reduce((s, c) => s + c.decision!.daysToSettle, 0) / paid.length : null,
            },
          ];
        }),
      ),
    [all],
  );

  const list = PAYERS.filter((p) => (filter === "All" || p.kind === filter) && `${p.name} ${p.channel} ${p.country}`.toLowerCase().includes(q.trim().toLowerCase()));
  const noteList = (id: string) => notes[id] ?? PLAYBOOKS[id].notes;
  const totalOpen = PAYERS.reduce((n, p) => n + stats[p.id].open, 0);
  const avgTat = PAYERS.reduce((n, p) => n + p.tatDays, 0) / PAYERS.length;

  const saveNotes = (id: string, next: string[], msg: string) => {
    setNotes({ ...notes, [id]: next });
    toast(msg);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Reveal>
        <PageHeader title="Payers & TPAs" subtitle="The team's playbook for each payer. The required documents here drive each case's readiness score." />
      </Reveal>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Tile i={1} label="Payers and TPAs" accent="var(--primary)"><CountUp value={PAYERS.length} className="text-3xl font-semibold" /></Tile>
        <Tile i={2} label="Open cases across payers"><CountUp value={totalOpen} className="text-3xl font-semibold" /></Tile>
        <Tile i={3} label="Average usual turnaround"><CountUp value={avgTat} format={(n) => `${n.toFixed(0)} days`} className="text-3xl font-semibold" /></Tile>
        <Tile i={4} label="Showing"><CountUp value={list.length} className="text-3xl font-semibold" /></Tile>
      </div>

      <Reveal i={5} className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <input className="field w-full pl-10" placeholder="Search payers, channels, countries" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Segmented id="payer-kind" value={filter} onChange={setFilter} options={(["All", "Insurer", "TPA"] as const).map((k) => ({ value: k, label: k }))} />
      </Reveal>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {list.map((p, i) => {
          const s = stats[p.id];
          return (
            <Reveal key={p.id} i={i + 6}>
              <button onClick={() => setParams({ p: p.id })} className="glass lift block h-full w-full cursor-pointer rounded-3xl p-5 text-left">
                <div className="flex items-start gap-3">
                  <Avatar name={p.name} size={40} />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold">{p.name}</h2>
                    <p className="text-xs text-[var(--muted-foreground)]">{p.country} · {p.channel}</p>
                  </div>
                  <Chip tone={p.kind === "TPA" ? "violet" : "blue"}>{p.kind}</Chip>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                  <div><div className="text-xs text-[var(--muted-foreground)]">TAT</div><div className="font-semibold">{p.tatDays}d</div></div>
                  <div><div className="text-xs text-[var(--muted-foreground)]">Open</div><div className="font-semibold">{s.open}</div></div>
                  <div><div className="text-xs text-[var(--muted-foreground)]">Rejected</div><div className="font-semibold">{s.rejected === null ? "—" : `${s.rejected}%`}</div></div>
                </div>
                <div className="mt-4 flex items-center justify-between text-sm font-medium text-[var(--primary)]">
                  <span className="text-xs font-normal text-[var(--muted-foreground)]">{noteList(p.id).length} team notes</span>
                  <span className="inline-flex items-center gap-1">Playbook <ChevronRight className="h-4 w-4" /></span>
                </div>
              </button>
            </Reveal>
          );
        })}
      </div>
      {list.length === 0 && <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">No payers match your search.</p>}

      {PAYERS.map((p) => {
        const pb = PLAYBOOKS[p.id];
        const s = stats[p.id];
        const mine = noteList(p.id);
        return (
          <Modal key={p.id} open={selected?.id === p.id} onClose={close} title={p.name} subtitle={`${p.kind} · ${p.country} · ${p.channel}`} width={720} footer={<Button variant="primary" onClick={close}>Done</Button>}>
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {[
                  ["Usual turnaround", `${p.tatDays} days`],
                  ["Open cases", `${s.open} of ${s.total}`],
                  ["Rejection rate", s.rejected === null ? "—" : `${s.rejected}%`],
                  ["Avg days to settle", s.avg === null ? "—" : s.avg.toFixed(1)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-2xl bg-[var(--muted)] p-3">
                    <div className="text-xs text-[var(--muted-foreground)]">{k}</div>
                    <div className="mt-0.5 text-lg font-semibold">{v}</div>
                  </div>
                ))}
              </div>

              <section>
                <h3 className="mb-1.5 text-sm font-semibold">How to submit</h3>
                <p className="text-sm">{pb.submit}</p>
                <ul className="mt-3 space-y-1.5">
                  {pb.contacts.map((k) => (
                    <li key={k.name} className="flex items-center gap-2 text-sm">
                      <Phone className="h-4 w-4 text-[var(--primary)]" />
                      <b>{k.name}</b> · {k.role} · <span className="text-[var(--muted-foreground)]">{k.via}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h3 className="mb-1.5 text-sm font-semibold">Required documents</h3>
                <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                  {(p.country === "India"
                    ? (["Cashless", "Reimbursement"] as const).map((t) => ({ name: PROFILE_NAME[t === "Cashless" ? "india_cashless" : "india_reimbursement"], items: checklistFor({ country: "India", claimType: t, service: "surgery" }) }))
                    : [{ name: PROFILE_NAME.us, items: checklistFor({ country: "US", service: "", payerPriorAuth: payerNeedsPriorAuth(p.id) }) }]
                  ).flatMap((g) => [
                    <li key={g.name} className="col-span-full mt-1 text-xs font-medium text-[var(--muted-foreground)]">{g.name}</li>,
                    ...g.items
                      .filter((i) => i.kind === "doc" || i.key === "preauth")
                      .map((i) => (
                        <li key={g.name + i.label} className="flex items-center gap-2">
                          <FileCheck2 className="h-4 w-4 text-emerald-600" />
                          {i.label}
                          {i.optional && <span className="text-xs text-[var(--muted-foreground)]">(optional)</span>}
                        </li>
                      )),
                  ])}
                  {pb.extraDocs.map((d) => (
                    <li key={d} className="flex items-center gap-2 text-[var(--primary)]">
                      <FileCheck2 className="h-4 w-4" />{d} <span className="text-xs text-[var(--muted-foreground)]">(payer specific)</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h3 className="mb-1.5 text-sm font-semibold">Common rejection reasons</h3>
                <div className="flex flex-wrap gap-1.5">{pb.rejectionReasons.map((r) => <Chip key={r} tone="red">{r}</Chip>)}</div>
              </section>

              <section>
                <h3 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">Team notes {!editable && <Chip>View only</Chip>}</h3>
                <ul className="space-y-1.5">
                  {mine.map((n, idx) => (
                    <li key={`${idx}-${n}`} className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--muted)] px-3 py-2 text-sm">
                      <span>{n}</span>
                      {editable && (
                        <button aria-label="Remove note" onClick={() => saveNotes(p.id, mine.filter((_, j) => j !== idx), "Note removed")} className="cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--danger)]">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {editable && <div className="mt-2 flex gap-2">
                  <input className="field flex-1" placeholder="Add a team note" value={draft} onChange={(e) => setDraft(e.target.value)} />
                  <Button
                    variant="primary"
                    disabled={!draft.trim()}
                    onClick={() => {
                      saveNotes(p.id, [...mine, draft.trim()], "Note saved");
                      setDraft("");
                    }}
                  >
                    <Plus className="h-4 w-4" /> Add note
                  </Button>
                </div>}
              </section>
            </div>
          </Modal>
        );
      })}
    </div>
  );
}
