import { useMemo, useState } from "react";
import { TRIGGERS, STEP_TYPES, useRunLog, type RunLogEntry } from "../../data/automations";
import { Badge, Modal, TableComponent, type BadgeTone, type TableColumn } from "../../kit";
import { fmtStamp } from "./AutomationSwitch";

export const RUN_STATUS: Record<RunLogEntry["status"], { label: string; tone: BadgeTone }> = {
  success: { label: "Success", tone: "green" },
  failed: { label: "Failed", tone: "red" },
  needs_attention: { label: "Needs attention", tone: "amber" },
  skipped: { label: "Skipped", tone: "gray" },
  scheduled: { label: "Scheduled", tone: "blue" },
};

const triggerLabel = (k: string) => TRIGGERS.find((t) => t.key === k)?.label ?? k;
const stepLabel = (k: string) => STEP_TYPES.find((t) => t.key === k)?.label ?? k;

/** Run history table. Pass `ruleId` for one rule (inside the rule drawer), or filters for the Run log tab. */
export function AutomationRunLog({ ruleId, q = "", status = "", className }: { ruleId?: string; q?: string; status?: string; className?: string }) {
  const all = useRunLog(ruleId);
  const [open, setOpen] = useState<RunLogEntry | null>(null);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((e) => (!status || e.status === status) && (!needle || `${e.ruleName} ${e.caseId ?? ""} ${e.message ?? ""} ${triggerLabel(e.trigger)}`.toLowerCase().includes(needle)));
  }, [all, q, status]);

  const cols: TableColumn<RunLogEntry>[] = [
    { id: "at", header: "Time", render: (e) => <span className="text-slate-600">{fmtStamp(e.at)}</span> },
    ...(ruleId ? [] : [{ id: "rule", header: "Rule", maxWidth: 260, render: (e: RunLogEntry) => <span className="block truncate font-semibold text-[#1E293B]">{e.ruleName}</span> }]),
    { id: "claim", header: "Claim", render: (e) => <span className="font-mono text-slate-600">{e.caseId ?? "-"}</span> },
    { id: "trigger", header: "Trigger", render: (e) => <span className="text-slate-600">{triggerLabel(e.trigger)}</span> },
    { id: "status", header: "Status", render: (e) => <Badge tone={RUN_STATUS[e.status].tone}>{RUN_STATUS[e.status].label}</Badge> },
    {
      id: "steps",
      header: "Steps",
      render: (e) => <span className="font-mono text-slate-600">{e.steps.filter((s) => s.status === "completed").length}/{e.steps.length}</span>,
    },
    { id: "message", header: "Message", maxWidth: 360, render: (e) => <span className="block truncate text-slate-500">{e.message ?? ""}</span> },
  ];

  return (
    <>
      <TableComponent<RunLogEntry>
        className={className}
        data={rows}
        columns={cols}
        enableSelection={false}
        enableColumnCustomization={false}
        onRowClick={setOpen}
        emptyMessage={all.length ? "No runs match these filters." : "No runs yet. Runs appear here when a rule fires."}
        defaultRowsPerPage={20}
      />
      <Modal isOpen={!!open} onClose={() => setOpen(null)} title={open ? `${open.ruleName}` : ""} maxWidth="lg">
        {open && (
          <div className="space-y-4 text-xs text-[#1E293B]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={RUN_STATUS[open.status].tone}>{RUN_STATUS[open.status].label}</Badge>
              <span className="text-slate-500">{fmtStamp(open.at)}</span>
              <span className="text-slate-500">Trigger: {triggerLabel(open.trigger)}</span>
              {open.caseId && <span className="font-mono text-slate-600">{open.caseId}</span>}
              {open.depth > 0 && <span className="text-slate-500">Cascade depth {open.depth}</span>}
            </div>
            {open.message && <p className="rounded-xl bg-slate-50 px-3 py-2 text-slate-600">{open.message}</p>}
            <div>
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#475569]">Steps</div>
              {open.steps.length === 0 ? (
                <p className="text-slate-400">No steps ran.</p>
              ) : (
                <ol className="space-y-1.5">
                  {open.steps.map((s, i) => (
                    <li key={s.stepId + i} className="flex items-start gap-2 rounded-xl border border-[#E2E8F0] px-3 py-2">
                      <span className="mt-0.5 font-mono text-slate-400">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{stepLabel(s.type)}</span>
                          <Badge tone={s.status === "completed" ? "green" : s.status === "failed" ? "red" : "gray"}>{s.status}</Badge>
                          <span className="text-slate-400">{s.durationMs} ms</span>
                        </div>
                        {(s.detail || s.error) && <p className={s.error ? "text-red-600" : "text-slate-500"}>{s.error ?? s.detail}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
