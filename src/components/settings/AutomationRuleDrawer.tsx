import { useMemo, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  OPS, RULE_FIELDS, STEP_TYPES, TRIGGERS, addRule, testRule, updateRule, validateRule,
  type Condition, type Op, type Rule, type Step, type StepType, type TriggerKey,
} from "../../data/automations";
import { usePipeline } from "../../data/pipeline";
import { useCases } from "../../data/store";
import { useTeam } from "../../data/teamStore";
import { useSettings } from "../../data/settings";
import { CLINICS, PAYERS, STAFF, WORKERS } from "../../data/refdata";
import { DOC_KIND_LABEL } from "../../data/checklist";
import { uid } from "../../data/persist";
import { Badge, DrawerCancelButton, DrawerSaveButton, DrawerShell, DrawerTabs, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal, SectionCard, toast } from "../../kit";
import { AutomationRunLog } from "./AutomationRunLog";
import { ago } from "./AutomationSwitch";

type Unit = "minutes" | "hours" | "days";
interface Draft {
  name: string;
  description: string;
  trigger: TriggerKey;
  stageFilter: string;
  fieldFilter: string;
  conditions: Condition[];
  delayValue: number;
  delayUnit: Unit;
  steps: Step[];
  enabled: boolean;
}
const UNIT_MIN: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };
const PLACEHOLDERS = "{patient} {id} {stage} {service} {amount} {payer} {clinic} {doctor}";
const CLAIM_FIELD_KEYS = ["policyNo", "service", "amount", "eligibility", "preauthRef", "submissionRef", "payerClaimNo", "denialReason", "paidAmount", "paidDate", "codes"];

function toDraft(r: Rule | null): Draft {
  const m = r?.delayMinutes ?? 0;
  const unit: Unit = m && m % 1440 === 0 ? "days" : m && m % 60 === 0 ? "hours" : "minutes";
  return {
    name: r?.name ?? "",
    description: r?.description ?? "",
    trigger: r?.trigger ?? "claim.created",
    stageFilter: r?.stageFilter ?? "",
    fieldFilter: r?.fieldFilter ?? "",
    conditions: (r?.conditions ?? []).map((c) => ({ ...c, id: c.id ?? uid("cd") })),
    delayValue: m ? m / UNIT_MIN[unit] : 0,
    delayUnit: unit,
    steps: (r?.steps ?? []).map((s) => ({ ...s, params: { ...s.params } })),
    enabled: r?.enabled ?? false,
  };
}

function toRule(d: Draft, base: Rule | null): Rule {
  const now = Date.now();
  return {
    id: base?.id ?? "draft",
    name: d.name,
    description: d.description.trim() || undefined,
    trigger: d.trigger,
    stageFilter: d.stageFilter || undefined,
    fieldFilter: d.trigger === "field.updated" ? d.fieldFilter || undefined : undefined,
    conditions: d.conditions.map(({ id: _id, ...c }) => c),
    delayMinutes: d.delayValue > 0 ? Math.round(d.delayValue * UNIT_MIN[d.delayUnit]) : undefined,
    steps: d.steps,
    enabled: d.enabled,
    health: base?.health ?? "ok",
    healthMessage: base?.healthMessage,
    runs: base?.runs ?? 0,
    lastRunAt: base?.lastRunAt,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
    source: base?.source ?? "custom",
  };
}

const sel = clsx(INPUT_TEXT, "cursor-pointer");
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <label className={FIELD_LABEL}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}
function Select({ value, onChange, options, label, placeholder }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string; placeholder?: string }) {
  return (
    <div className={INPUT_BOX}>
      <select aria-label={label} className={sel} value={value} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}
function Text({ value, onChange, placeholder, label, list, type = "text" }: { value: string; onChange: (v: string) => void; placeholder?: string; label: string; list?: string; type?: string }) {
  return (
    <div className={INPUT_BOX}>
      <input aria-label={label} type={type} list={list} className={INPUT_TEXT} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
const iconBtn = "flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer";

export function AutomationRuleDrawer({ rule, canEdit, onClose }: { rule: Rule | null; canEdit: boolean; onClose: () => void }) {
  useTeam();
  const stages = usePipeline();
  const cases = useCases();
  const settings = useSettings();
  const initial = useMemo(() => JSON.stringify(toDraft(rule)), [rule]);
  const [draft, setDraft] = useState<Draft>(() => toDraft(rule));
  const [tab, setTab] = useState("rule");
  const [attempted, setAttempted] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [testCaseId, setTestCaseId] = useState("");
  const [ran, setRan] = useState(false);
  const readOnly = !canEdit;
  const dirty = JSON.stringify(draft) !== initial;
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const live = useMemo(() => toRule(draft, rule), [draft, rule]);
  const errors = useMemo(() => validateRule(live), [live]);
  const showErrors = attempted || dirty;
  const stageErrors = (i: number) => errors.filter((e) => e.startsWith(`Step ${i + 1}: `)).map((e) => e.replace(`Step ${i + 1}: `, ""));
  const ruleErrors = errors.filter((e) => !/^Step \d+: /.test(e));

  const trig = TRIGGERS.find((t) => t.key === draft.trigger)!;
  const stageOpts = stages.map((s) => ({ value: s.id, label: s.name }));
  const staffOpts = STAFF.map((s) => ({ value: s.id, label: s.name }));
  const workerOpts = [{ value: "least_loaded", label: "Least loaded worker" }, ...WORKERS.map((s) => ({ value: s.id, label: s.name }))];

  const valueOptions = (field: string): { value: string; label: string }[] | null => {
    switch (field) {
      case "stage": return stageOpts;
      case "ball": return ["team", "clinic", "payer", "patient", "none"].map((v) => ({ value: v, label: v }));
      case "country": return [{ value: "India", label: "India" }, { value: "US", label: "US" }];
      case "clinicId": return CLINICS.map((c) => ({ value: c.id, label: c.name }));
      case "payerId": return PAYERS.map((p) => ({ value: p.id, label: p.name }));
      case "payerKind": return [{ value: "Insurer", label: "Insurer" }, { value: "TPA", label: "TPA" }];
      case "claimType": return [{ value: "Cashless", label: "Cashless" }, { value: "Reimbursement", label: "Reimbursement" }];
      case "assignedTo": return staffOpts;
      case "docsComplete": return [{ value: "yes", label: "yes" }, { value: "no", label: "no" }];
      default: return null;
    }
  };

  const setCond = (i: number, p: Partial<Condition>) => set({ conditions: draft.conditions.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const setStep = (i: number, p: Partial<Step>) => set({ steps: draft.steps.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const setParam = (i: number, k: string, v: string) => setStep(i, { params: { ...draft.steps[i].params, [k]: v } });
  const move = (i: number, d: number) => {
    const next = [...draft.steps];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set({ steps: next });
  };
  const addStep = (type: StepType) => {
    const params: Record<string, string> = type === "notify" ? { to: "lead" } : type === "assign_to" ? { staffId: "least_loaded" } : type === "update_stage" ? { stageId: stages[0]?.id ?? "" } : {};
    set({ steps: [...draft.steps, { id: uid("st"), type, params }] });
  };

  const save = () => {
    setAttempted(true);
    if (errors.length) {
      toast(errors[0], "error");
      return;
    }
    const patch = { name: draft.name.trim(), description: draft.description.trim() || undefined, trigger: draft.trigger, stageFilter: live.stageFilter, fieldFilter: live.fieldFilter, conditions: live.conditions, delayMinutes: live.delayMinutes, steps: draft.steps };
    const res = rule ? updateRule(rule.id, patch) : addRule({ ...patch, enabled: draft.enabled });
    if (!res.ok) {
      toast(res.errors[0], "error");
      return;
    }
    toast(rule ? `"${patch.name}" saved` : `"${patch.name}" created (paused until you switch it on)`);
    onClose();
  };
  const tryClose = () => (dirty && !readOnly ? setConfirmClose(true) : onClose());

  const testCase = cases.find((c) => c.id === testCaseId);
  const result = useMemo(() => (ran && testCase ? testRule(live, testCase) : null), [ran, testCase, live]);

  const health = rule?.health ?? "ok";
  const healthBadge = rule ? <Badge tone={health === "ok" ? "green" : health === "failed" ? "red" : "amber"} dot>{health === "ok" ? "Healthy" : health === "failed" ? "Failed" : "Needs attention"}</Badge> : null;

  return (
    <>
      <DrawerShell
        isOpen
        onClose={tryClose}
        width="max-w-[75vw]"
        title={draft.name.trim() || (rule ? rule.name : "New rule")}
        subtitle={rule ? `Last updated ${ago(rule.updatedAt)} · ${rule.runs} runs` : "Trigger, conditions and steps"}
        headerRight={
          <>
            {healthBadge}
            {readOnly ? <Badge tone="gray">View only</Badge> : (
              <>
                <DrawerCancelButton onClick={tryClose} />
                <DrawerSaveButton onClick={save}>{rule ? "Save changes" : "Create rule"}</DrawerSaveButton>
              </>
            )}
          </>
        }
        tabs={<DrawerTabs tabs={[{ id: "rule", label: "Rule" }, { id: "test", label: "Test on a claim" }, ...(rule ? [{ id: "runs", label: "Runs", count: rule.runs }] : [])]} active={tab} onChange={setTab} />}
      >
        {tab === "rule" && (
          <fieldset disabled={readOnly} className="m-0 min-w-0 space-y-5 border-0 p-0">
            {rule && rule.health !== "ok" && rule.healthMessage && (
              <div className={clsx("rounded-2xl border px-4 py-3 text-xs", rule.health === "failed" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-700")}>{rule.healthMessage}</div>
            )}
            {showErrors && ruleErrors.length > 0 && (
              <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                <div className="mb-1 font-bold">Fix before saving</div>
                <ul className="list-disc space-y-0.5 pl-4">{ruleErrors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}

            <SectionCard title="1. Details">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Rule name *"><Text label="Rule name" value={draft.name} onChange={(v) => set({ name: v })} placeholder="e.g. Notify lead on rejection" /></Field>
                <Field label="Description"><Text label="Description" value={draft.description} onChange={(v) => set({ description: v })} placeholder="What this rule is for" /></Field>
              </div>
            </SectionCard>

            <SectionCard title="2. When this happens (trigger)">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Trigger" hint={trig.description}>
                  <Select label="Trigger" value={draft.trigger} onChange={(v) => set({ trigger: v as TriggerKey })} options={TRIGGERS.map((t) => ({ value: t.key, label: t.label }))} />
                </Field>
                <Field label={trig.usesStage ? "Stage" : "Only when the claim is in stage"} hint={trig.usesStage ? "Leave empty to fire for any stage." : "Optional."}>
                  <Select label="Stage filter" value={draft.stageFilter} onChange={(v) => set({ stageFilter: v })} options={stageOpts} placeholder="Any stage" />
                </Field>
                {draft.trigger === "field.updated" && (
                  <Field label="Field" hint="Leave empty to fire when any field changes.">
                    <Text label="Field" list="auto-field-keys" value={draft.fieldFilter} onChange={(v) => set({ fieldFilter: v })} placeholder="e.g. amount" />
                  </Field>
                )}
              </div>
              <datalist id="auto-field-keys">{CLAIM_FIELD_KEYS.map((k) => <option key={k} value={k} />)}</datalist>
            </SectionCard>

            <SectionCard title="3. Only if (conditions, all must match)">
              {draft.conditions.length === 0 && <p className="text-xs text-slate-400">No conditions: the rule runs every time the trigger fires.</p>}
              <div className="space-y-2">
                {draft.conditions.map((c, i) => {
                  const op = OPS.find((o) => o.key === c.op);
                  const opts = valueOptions(c.field);
                  const useSel = !!opts && (c.op === "equals" || c.op === "not_equals");
                  return (
                    <div key={c.id ?? i} className="grid grid-cols-[1fr_1fr_1.2fr_auto] items-end gap-2">
                      <Select label="Condition field" value={c.field} onChange={(v) => setCond(i, { field: v, value: "" })} options={RULE_FIELDS.map((f) => ({ value: f.key, label: f.label }))} />
                      <Select label="Operator" value={c.op} onChange={(v) => setCond(i, { op: v as Op })} options={OPS.map((o) => ({ value: o.key, label: o.label }))} />
                      {op?.needsValue === false ? <div className="text-xs text-slate-400">No value needed</div> : useSel ? (
                        <Select label="Value" value={c.value ?? ""} onChange={(v) => setCond(i, { value: v })} options={opts!} placeholder="Choose..." />
                      ) : <Text label="Value" value={c.value ?? ""} onChange={(v) => setCond(i, { value: v })} placeholder="Value" />}
                      <button type="button" aria-label="Remove condition" className={iconBtn} onClick={() => set({ conditions: draft.conditions.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  );
                })}
              </div>
              {!readOnly && (
                <button type="button" onClick={() => set({ conditions: [...draft.conditions, { id: uid("cd"), field: "stage", op: "equals", value: "" }] })} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#1E293B] cursor-pointer"><Plus className="h-3.5 w-3.5" /> Add condition</button>
              )}
            </SectionCard>

            <SectionCard title="4. Delay (optional)">
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-28"><Field label="Wait"><div className={INPUT_BOX}><input aria-label="Delay" type="number" min={0} className={INPUT_TEXT} value={draft.delayValue} onChange={(e) => set({ delayValue: Math.max(0, Number(e.target.value) || 0) })} /></div></Field></div>
                <div className="w-36"><Field label="Unit"><Select label="Delay unit" value={draft.delayUnit} onChange={(v) => set({ delayUnit: v as Unit })} options={[{ value: "minutes", label: "Minutes" }, { value: "hours", label: "Hours" }, { value: "days", label: "Days" }]} /></Field></div>
                <p className="pb-2 text-[11px] text-slate-400">{draft.delayValue > 0 ? `Steps run ${draft.delayValue} ${draft.delayUnit} after the trigger, if the claim still matches.` : "0 means the steps run immediately."}</p>
              </div>
            </SectionCard>

            <SectionCard title="5. Then do (steps run in order)">
              {draft.steps.length === 0 && <p className="text-xs text-slate-400">No steps yet. Add at least one.</p>}
              <ol className="space-y-3">
                {draft.steps.map((s, i) => {
                  const errs = stageErrors(i);
                  const def = STEP_TYPES.find((t) => t.key === s.type)!;
                  return (
                    <li key={s.id} className={clsx("rounded-xl border bg-white p-3", showErrors && errs.length ? "border-red-300" : "border-[#E2E8F0]")}>
                      <div className="mb-3 flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1E293B] text-[10px] font-bold text-white">{i + 1}</span>
                        <div className="w-56"><Select label={`Step ${i + 1} type`} value={s.type} onChange={(v) => setStep(i, { type: v as StepType, params: v === "notify" ? { to: "lead" } : v === "assign_to" ? { staffId: "least_loaded" } : {} })} options={STEP_TYPES.map((t) => ({ value: t.key, label: t.label }))} /></div>
                        <span className="flex-1 truncate text-[11px] text-slate-400">{def.description}</span>
                        {!readOnly && (
                          <>
                            <button type="button" aria-label="Move step up" className={iconBtn} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></button>
                            <button type="button" aria-label="Move step down" className={iconBtn} disabled={i === draft.steps.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></button>
                            <button type="button" aria-label="Remove step" className={iconBtn} onClick={() => set({ steps: draft.steps.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
                          </>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {s.type === "update_stage" && <Field label="Move to stage"><Select label="Stage" value={s.params.stageId ?? ""} onChange={(v) => setParam(i, "stageId", v)} options={stageOpts} placeholder="Choose stage..." /></Field>}
                        {s.type === "assign_to" && <Field label="Assign to"><Select label="Assign to" value={s.params.staffId ?? ""} onChange={(v) => setParam(i, "staffId", v)} options={workerOpts} placeholder="Choose person..." /></Field>}
                        {s.type === "notify" && (
                          <>
                            <Field label="Send to"><Select label="Send to" value={s.params.to ?? "assignee"} onChange={(v) => setParam(i, "to", v)} options={[{ value: "assignee", label: "The assignee" }, { value: "lead", label: "The team lead" }, { value: "all", label: "Everyone" }, ...staffOpts]} /></Field>
                            <Field label="Title"><Text label="Title" value={s.params.title ?? ""} onChange={(v) => setParam(i, "title", v)} placeholder="SLA breached: {id}" /></Field>
                            <div className="md:col-span-2"><Field label="Message" hint={`Placeholders: ${PLACEHOLDERS}`}><Text label="Message" value={s.params.message ?? ""} onChange={(v) => setParam(i, "message", v)} placeholder="{patient} ({id}) needs attention" /></Field></div>
                          </>
                        )}
                        {s.type === "ask_clinic" && (
                          <>
                            <Field label="Template"><Select label="Template" value={s.params.template ?? ""} onChange={(v) => setParam(i, "template", v)} options={Object.keys(settings.templates).map((t) => ({ value: t, label: t }))} placeholder="No template" /></Field>
                            <Field label="Document wanted (optional)"><Select label="Document kind" value={s.params.docKind ?? ""} onChange={(v) => setParam(i, "docKind", v)} options={Object.entries(DOC_KIND_LABEL).map(([k, l]) => ({ value: k, label: l }))} placeholder="Any" /></Field>
                            <div className="md:col-span-2"><Field label="Message (overrides the template)" hint={`Placeholders: ${PLACEHOLDERS}`}><Text label="Message" value={s.params.message ?? ""} onChange={(v) => setParam(i, "message", v)} placeholder="Please share ... for {patient} ({id})" /></Field></div>
                          </>
                        )}
                        {s.type === "add_note" && <div className="md:col-span-2"><Field label="Note" hint={`Placeholders: ${PLACEHOLDERS}`}><Text label="Note" value={s.params.text ?? ""} onChange={(v) => setParam(i, "text", v)} placeholder="Note shown in the claim activity" /></Field></div>}
                        {s.type === "set_field" && (
                          <>
                            <Field label="Field"><Text label="Field" list="auto-field-keys" value={s.params.field ?? ""} onChange={(v) => setParam(i, "field", v)} placeholder="e.g. denialReason" /></Field>
                            <Field label="Value" hint={`Placeholders: ${PLACEHOLDERS}`}><Text label="Value" value={s.params.value ?? ""} onChange={(v) => setParam(i, "value", v)} /></Field>
                          </>
                        )}
                      </div>
                      {showErrors && errs.map((e) => <p key={e} role="alert" className="mt-2 text-[11px] font-medium text-red-600">{e}</p>)}
                    </li>
                  );
                })}
              </ol>
              {!readOnly && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {STEP_TYPES.map((t) => (
                    <button key={t.key} type="button" onClick={() => addStep(t.key)} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-500 hover:border-slate-400 hover:text-[#1E293B] cursor-pointer"><Plus className="h-3 w-3" /> {t.label}</button>
                  ))}
                </div>
              )}
            </SectionCard>
          </fieldset>
        )}

        {tab === "test" && (
          <>
            <SectionCard title="Test on a claim">
              <p className="mb-3 text-xs text-slate-500">A dry run: shows whether the rule would fire for a claim and what each step would do. Nothing is changed. Uses the rule as currently edited, saved or not.</p>
              <div className="flex items-end gap-3">
                <div className="min-w-0 flex-1"><Field label="Claim"><Select label="Claim to test" value={testCaseId} onChange={(v) => { setTestCaseId(v); setRan(false); }} options={cases.map((c) => ({ value: c.id, label: `${c.id} · ${c.patient} · ${stages.find((s) => s.id === c.stage)?.name ?? c.stage}` }))} placeholder="Pick a claim..." /></Field></div>
                <button type="button" disabled={!testCaseId} onClick={() => setRan(true)} className="mb-px h-8 rounded-xl bg-[#1E293B] px-4 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer">Run test</button>
              </div>
            </SectionCard>
            {result && (
              <SectionCard title="Result" actions={<Badge tone={result.wouldRun ? "green" : "amber"}>{result.wouldRun ? "Would run" : "Would not run"}</Badge>}>
                <div className="space-y-4 text-xs text-[#1E293B]">
                  <div className="flex items-center gap-2"><Badge tone={result.stageMatch ? "green" : "red"}>{result.stageMatch ? "Match" : "No match"}</Badge> Stage filter</div>
                  <div>
                    <div className={FIELD_LABEL}>Conditions</div>
                    {result.conditions.length === 0 ? <p className="text-slate-400">None.</p> : (
                      <ul className="space-y-1">
                        {result.conditions.map((c, i) => (
                          <li key={i} className="flex items-center gap-2"><Badge tone={c.pass ? "green" : "red"}>{c.pass ? "Pass" : "Fail"}</Badge><span>{RULE_FIELDS.find((f) => f.key === c.condition.field)?.label ?? c.condition.field} {OPS.find((o) => o.key === c.condition.op)?.label} {c.condition.value}</span><span className="text-slate-400">(claim has: {String(c.actual ?? "empty")})</span></li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <div className={FIELD_LABEL}>{result.wouldRun ? "What would happen" : "Steps (would not run)"}</div>
                    <ol className="space-y-1">{result.steps.map((s, i) => <li key={i} className={clsx("flex gap-2", !result.wouldRun && "text-slate-400")}><span className="font-mono text-slate-400">{i + 1}</span>{s.description}</li>)}</ol>
                  </div>
                  {result.issues.length > 0 && <ul className="list-disc space-y-0.5 pl-4 text-red-600">{result.issues.map((e) => <li key={e}>{e}</li>)}</ul>}
                </div>
              </SectionCard>
            )}
          </>
        )}

        {tab === "runs" && rule && <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white"><AutomationRunLog ruleId={rule.id} /></div>}
      </DrawerShell>

      <Modal
        isOpen={confirmClose}
        onClose={() => setConfirmClose(false)}
        title="Discard unsaved changes?"
        zIndex={10010}
        footer={<><DrawerCancelButton onClick={() => setConfirmClose(false)}>Keep editing</DrawerCancelButton><DrawerSaveButton onClick={onClose}>Discard changes</DrawerSaveButton></>}
      >
        <p className="text-xs text-[#1E293B]">Your edits to this rule have not been saved.</p>
      </Modal>
    </>
  );
}
