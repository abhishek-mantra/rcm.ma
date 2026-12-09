import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { FileCheck2, Landmark, Phone, Trash2 } from "lucide-react";
import clsx from "clsx";
import { useApp } from "../context";
import { canEditPayers } from "../data/permissions";
import { useCases } from "../data/store";
import { PAYERS } from "../data/refdata";
import { PLAYBOOKS, payerNeedsPriorAuth } from "../data/playbooks";
import { PROFILE_NAME, checklistFor } from "../data/checklist";
import { useLocalState } from "../components/ui";
import { LinkedClaims } from "../components/shell/LinkedClaims";
import { visibleCases } from "../components/shell/access";
import type { ClaimCase } from "../data/types";
import {
  Badge, DrawerSaveButton, DrawerShell, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, MetricCapsuleRow, PageHeader, PageTopBar, SectionCard, TableComponent, toast,
  type TableColumn,
} from "../kit";

type Kind = "All" | "Insurer" | "TPA";
type Notes = Record<string, string[]>;
type Payer = (typeof PAYERS)[number];
interface Stat { open: number; total: number; rejected: number | null; avg: number | null }
interface Row extends Payer { s: Stat }

export default function Payers() {
  const [params, setParams] = useSearchParams();
  const all = useCases();
  const [filter, setFilter] = useState<Kind>("All");
  const [q, setQ] = useState("");
  const [notes, setNotes] = useLocalState<Notes>("rcm_ma_payer_notes_v1", {});
  const [draft, setDraft] = useState("");
  const { persona } = useApp();
  const editable = canEditPayers(persona);

  const selectedId = params.get("p");
  const close = () => { setParams({}); setDraft(""); };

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
            } as Stat,
          ];
        }),
      ) as Record<string, Stat>,
    [all],
  );

  const rows: Row[] = PAYERS.filter((p) => (filter === "All" || p.kind === filter) && `${p.name} ${p.channel} ${p.country}`.toLowerCase().includes(q.trim().toLowerCase())).map((p) => ({ ...p, s: stats[p.id] }));
  const noteList = (id: string) => notes[id] ?? PLAYBOOKS[id].notes;
  const totalOpen = PAYERS.reduce((n, p) => n + stats[p.id].open, 0);
  const avgTat = PAYERS.reduce((n, p) => n + p.tatDays, 0) / PAYERS.length;

  const saveNotes = (id: string, next: string[], msg: string) => {
    setNotes({ ...notes, [id]: next });
    toast(msg);
  };

  const columns: TableColumn<Row>[] = [
    { id: "name", header: "Payer / TPA", render: (p) => <span className="font-semibold text-[#1E293B]">{p.name}</span> },
    { id: "kind", header: "Kind", render: (p) => <Badge tone={p.kind === "TPA" ? "violet" : "blue"}>{p.kind}</Badge> },
    { id: "country", header: "Country", render: (p) => <span>{p.country}</span> },
    { id: "channel", header: "Channel", render: (p) => <span>{p.channel}</span> },
    { id: "tat", header: "TAT", render: (p) => <span className="font-mono">{p.tatDays}d</span> },
    { id: "open", header: "Open cases", render: (p) => <span className="tabular-nums">{p.s.open}</span> },
    { id: "rejection", header: "Rejection rate", render: (p) => <span className="font-mono">{p.s.rejected === null ? "—" : `${p.s.rejected}%`}</span> },
  ];

  const selected = PAYERS.find((p) => p.id === selectedId) ?? null;

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader title="Payers & TPAs" subtitle="The team's playbook for each payer. The required documents here drive each case's readiness score." />
        <MetricCapsuleRow
          items={[
            { label: "Payers and TPAs", value: PAYERS.length },
            { label: "Open cases across payers", value: totalOpen },
            { label: "Average usual turnaround", value: `${avgTat.toFixed(0)} days` },
            { label: "Showing", value: rows.length },
          ]}
        />
        <div>
          <PageTopBar
            isBottomPanelAttached
            searchQuery={q}
            onSearchChange={setQ}
            searchPlaceholder="Search payers, channels, countries"
            resultsCount={rows.length}
            filterPresets={(["All", "Insurer", "TPA"] as const).map((k) => ({
              id: k,
              label: k === "All" ? "All payers" : k === "TPA" ? "TPAs" : "Insurers",
              count: k === "All" ? PAYERS.length : PAYERS.filter((p) => p.kind === k).length,
              isActive: filter === k,
              onClick: () => setFilter(k),
            }))}
            presetsTitle="Kind"
          />
          <TableComponent<Row>
            className="border-t-0"
            data={rows}
            columns={columns}
            enableSelection={false}
            onRowClick={(p) => setParams({ p: p.id })}
            rowClassName={(p) => (p.id === selectedId ? "bg-[#E8F0FE]" : "")}
            emptyMessage="No payers match your search."
          />
        </div>

        {selected && (
          <PayerDrawer
            key={selected.id}
            payer={selected}
            s={stats[selected.id]}
            notes={noteList(selected.id)}
            editable={editable}
            linked={visibleCases(all, persona).filter((c) => c.payerId === selected.id)}
            draft={draft}
            setDraft={setDraft}
            onSaveNotes={(next, msg) => saveNotes(selected.id, next, msg)}
            onClose={close}
          />
        )}
      </div>
    </div>
  );
}

function PayerDrawer({ payer: p, s, notes, editable, linked, draft, setDraft, onSaveNotes, onClose }: {
  payer: Payer; s: Stat; notes: string[]; editable: boolean; linked: ClaimCase[]; draft: string; setDraft: (v: string) => void; onSaveNotes: (next: string[], msg: string) => void; onClose: () => void;
}) {
  const pb = PLAYBOOKS[p.id];
  const groups =
    p.country === "India"
      ? (["Cashless", "Reimbursement"] as const).map((t) => ({ name: PROFILE_NAME[t === "Cashless" ? "india_cashless" : "india_reimbursement"], items: checklistFor({ country: "India", claimType: t, service: "surgery" }) }))
      : [{ name: PROFILE_NAME.us, items: checklistFor({ country: "US", service: "", payerPriorAuth: payerNeedsPriorAuth(p.id) }) }];
  const add = () => { onSaveNotes([...notes, draft.trim()], "Note saved"); setDraft(""); };

  return (
    <DrawerShell
      isOpen
      onClose={onClose}
      icon={<Landmark className="w-4 h-4" />}
      title={p.name}
      subtitle={`${p.kind} · ${p.country} · ${p.channel}`}
      headerRight={<>{!editable && <Badge tone="gray">View only</Badge>}<Badge tone={p.kind === "TPA" ? "violet" : "blue"}>{p.kind}</Badge></>}
    >
      <SectionCard title="Performance">
        <div className="grid grid-cols-4 gap-3">
          {[["Usual turnaround", `${p.tatDays} days`], ["Open cases", `${s.open} of ${s.total}`], ["Rejection rate", s.rejected === null ? "—" : `${s.rejected}%`], ["Avg days to settle", s.avg === null ? "—" : s.avg.toFixed(1)]].map(([k, v]) => (
            <div key={k}>
              <div className={FIELD_LABEL}>{k}</div>
              <div className="text-sm font-semibold text-[#1E293B] font-mono">{v}</div>
            </div>
          ))}
        </div>
      </SectionCard>

      <LinkedClaims cases={linked} viewAll={`/claims?payer=${p.id}`} onNavigate={onClose} />

      <SectionCard title="How to submit">
        <p className="text-xs text-[#1E293B]">{pb.submit}</p>
      </SectionCard>

      <SectionCard title="Contacts">
        <ul className="space-y-1.5">
          {pb.contacts.map((k) => (
            <li key={k.name} className="flex items-center gap-2 text-xs text-[#1E293B]">
              <Phone className="h-3.5 w-3.5 text-[#1456f0]" />
              <b>{k.name}</b> · {k.role} · <span className="text-slate-400">{k.via}</span>
            </li>
          ))}
        </ul>
      </SectionCard>

      <SectionCard title="Required documents">
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.name}>
              <div className={FIELD_LABEL}>{g.name}</div>
              <ul className="grid gap-1.5 text-xs text-[#1E293B] sm:grid-cols-2">
                {g.items
                  .filter((i) => i.kind === "doc" || i.key === "preauth")
                  .map((i) => (
                    <li key={g.name + i.label} className="flex items-center gap-2">
                      <FileCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                      {i.label}
                      {i.optional && <span className="text-slate-400">(optional)</span>}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {pb.extraDocs.length > 0 && (
            <div>
              <div className={FIELD_LABEL}>Payer specific</div>
              <ul className="grid gap-1.5 text-xs text-[#1456f0] sm:grid-cols-2">
                {pb.extraDocs.map((d) => <li key={d} className="flex items-center gap-2"><FileCheck2 className="h-3.5 w-3.5" />{d}</li>)}
              </ul>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Common rejection reasons">
        <div className="flex flex-wrap gap-1.5">{pb.rejectionReasons.map((r) => <Badge key={r} tone="red">{r}</Badge>)}</div>
      </SectionCard>

      <SectionCard title="Team notes">
        <ul className="space-y-1.5">
          {notes.map((n, idx) => (
            <li key={`${idx}-${n}`} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-[#1E293B]">
              <span>{n}</span>
              {editable && (
                <button type="button" aria-label="Remove note" onClick={() => onSaveNotes(notes.filter((_, j) => j !== idx), "Note removed")} className="cursor-pointer text-slate-400 hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
          {notes.length === 0 && <li className="text-xs text-slate-400">No team notes yet.</li>}
        </ul>
        {editable && (
          <div className="mt-3 flex gap-2">
            <div className={clsx(INPUT_BOX, "flex-1")}>
              <input className={INPUT_TEXT} placeholder="Add a team note" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && draft.trim() && add()} />
            </div>
            <DrawerSaveButton disabled={!draft.trim()} onClick={add}>Add note</DrawerSaveButton>
          </div>
        )}
      </SectionCard>
    </DrawerShell>
  );
}
