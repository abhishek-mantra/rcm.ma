import { useMemo, useState } from "react";
import clsx from "clsx";
import { RotateCcw } from "lucide-react";
import { useApp } from "../context";
import { canTuneAutomations } from "../data/permissions";
import { useCases } from "../data/store";
import { useLocalState } from "../components/ui";
import { Badge, Button, MetricCapsuleRow, PageHeader, PageTopBar, TableComponent, toast, type BadgeTone as Tone, type TableColumn } from "../kit";

type Level = "manual" | "assisted" | "automated";
const LEVELS: Level[] = ["manual", "assisted", "automated"];
const RANK: Record<Level, number> = { manual: 0, assisted: 1, automated: 2 };
const maxLevel = (a: Level, b: Level): Level => (RANK[a] >= RANK[b] ? a : b);

interface Step {
  key: string;
  label: string;
  /** How many times per claim this step happens, on average. */
  perClaim: number;
  /** Minutes of team time per run at each level. */
  minutes: Record<Level, number>;
  assisted: string;
  automated: string;
  /** Which integration makes the automated level possible. */
  needs: string;
}

/** Prototype estimates, to be replaced once the team's real time is measured. */
const STEPS: Step[] = [
  { key: "accept", label: "Check file arrived complete", perClaim: 1, minutes: { manual: 4, assisted: 1, automated: 0 }, assisted: "Readiness is pre-computed; team glances", automated: "Auto readiness check on Raise claim", needs: "MA data feed" },
  { key: "verify", label: "Verify eligibility", perClaim: 1, minutes: { manual: 12, assisted: 4, automated: 0 }, assisted: "Portal link and policy number pre-filled", automated: "Eligibility check by API", needs: "Eligibility API" },
  { key: "preauth", label: "Request pre-auth", perClaim: 0.8, minutes: { manual: 20, assisted: 8, automated: 1 }, assisted: "Form pre-filled from the case", automated: "Pre-auth sent and tracked electronically", needs: "NHCX / payer API" },
  { key: "ask_clinic", label: "Chase the clinic for documents", perClaim: 0.6, minutes: { manual: 6, assisted: 2, automated: 0 }, assisted: "Templated request, one click", automated: "Auto-chase on a schedule", needs: "MA task messaging" },
  { key: "build_pack", label: "Build the claim pack", perClaim: 1, minutes: { manual: 15, assisted: 4, automated: 0 }, assisted: "Documents gathered per payer checklist", automated: "Pack built automatically", needs: "Payer playbooks" },
  { key: "submit", label: "Submit to the payer", perClaim: 1, minutes: { manual: 10, assisted: 5, automated: 1 }, assisted: "Portal form pre-filled", automated: "Submitted through clearinghouse or NHCX", needs: "Clearinghouse / NHCX" },
  { key: "followup", label: "Chase payer status", perClaim: 1.5, minutes: { manual: 10, assisted: 5, automated: 1 }, assisted: "Call script and last status on screen", automated: "Status looked up or called by voice AI", needs: "Payer-call voice AI / status API" },
  { key: "decision", label: "Log decision and payment", perClaim: 1, minutes: { manual: 12, assisted: 4, automated: 0 }, assisted: "Remittance PDF read for you to confirm", automated: "Remittance posted automatically", needs: "Remittance feed" },
  { key: "appeal", label: "Draft an appeal", perClaim: 0.15, minutes: { manual: 45, assisted: 15, automated: 5 }, assisted: "AI drafts, team reviews", automated: "Drafted and sent for approval", needs: "AI drafting" },
];

interface Integration {
  name: string;
  region: string;
  does: string;
  status: "Planned" | "Later" | "Not started";
  enables: string[];
}

const INTEGRATIONS: Integration[] = [
  { name: "Eligibility API", region: "US and India", does: "Checks the policy and benefits before a visit or surgery", status: "Planned", enables: ["Verify eligibility"] },
  { name: "Clearinghouse", region: "US", does: "Sends claims and reads remittances through one connection", status: "Planned", enables: ["Submit to the payer", "Log decision and payment"] },
  { name: "NHCX", region: "India", does: "The national exchange for cashless pre-auth and claims", status: "Later", enables: ["Request pre-auth", "Submit to the payer"] },
  { name: "Payer-call voice AI", region: "US and India", does: "Phones payers for status and reads back what was said", status: "Not started", enables: ["Chase payer status"] },
  { name: "Remittance feed", region: "US and India", does: "Brings payment advice in as data, not PDFs", status: "Planned", enables: ["Log decision and payment"] },
];

const STATUS_TONE: Record<Integration["status"], Tone> = { Planned: "blue", Later: "gray", "Not started": "gray" };
const LEVEL_LABEL: Record<Level, string> = { manual: "Manual", assisted: "Assisted", automated: "Automated" };
const LEVEL_COLOR: Record<Level, string> = { manual: "#94a3b8", assisted: "#1456f0", automated: "#16a34a" };


interface StepRow { id: string; s: Step; l: Level; locked: boolean; now: number; saved: number; manualH: number; seen: number }
interface IntRow { id: string; i: Integration; l: Level; freed: number; max: number }

function LevelControl({ value, onChange, disabled }: { value: Level; onChange: (l: Level) => void; disabled?: boolean }) {
  return (
    <div className="inline-flex rounded-full bg-slate-100 p-0.5" onClick={(e) => e.stopPropagation()}>
      {LEVELS.map((x) => (
        <button
          key={x}
          type="button"
          disabled={disabled}
          onClick={() => onChange(x)}
          className={clsx("px-2.5 h-5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer disabled:cursor-default", value === x ? "bg-[#1E293B] text-white" : "text-slate-500 enabled:hover:text-slate-800")}
        >
          {LEVEL_LABEL[x]}
        </button>
      ))}
    </div>
  );
}

export default function Automations() {
  const cases = useCases();
  const [perWeek, setPerWeek] = useLocalState<number>("rcm_ma_auto_volume_v1", 200);
  const [stepLevels, setStepLevels] = useLocalState<Record<string, Level>>("rcm_ma_auto_steps_v1", {});
  const [intLevels, setIntLevels] = useLocalState<Record<string, Level>>("rcm_ma_auto_integrations_v1", {});
  const [view, setView] = useState<"steps" | "integrations">("steps");
  const [q, setQ] = useState("");
  const { persona } = useApp();
  const editable = canTuneAutomations(persona);

  const stepLabelToKey = Object.fromEntries(STEPS.map((s) => [s.label, s.key]));

  /** Effective level: the higher of the team's own choice and what live integrations unlock. */
  const levelOf = (s: Step): Level => {
    let l: Level = stepLevels[s.key] ?? "manual";
    for (const i of INTEGRATIONS) if (i.enables.some((e) => stepLabelToKey[e] === s.key)) l = maxLevel(l, intLevels[i.name] ?? "manual");
    return l;
  };

  /** Real signals from case events and fields, used as evidence of how often each step happens. */
  const seen = useMemo(() => {
    const ev = (pred: (t: string) => boolean) => cases.reduce((n, c) => n + c.events.filter((e) => pred(e.text.toLowerCase())).length, 0);
    return {
      accept: cases.length,
      verify: ev((t) => t.includes("eligib") || t.includes("verif")),
      preauth: cases.filter((c) => c.preauth).length,
      ask_clinic: cases.reduce((n, c) => n + (c.asks?.length ?? 0), 0),
      build_pack: cases.filter((c) => c.packBuilt).length,
      submit: cases.filter((c) => c.submission).length,
      followup: cases.reduce((n, c) => n + c.events.filter((e) => e.payerComm).length, 0),
      decision: cases.filter((c) => c.decision).length,
      appeal: cases.filter((c) => c.hadQuery || (c.decision && c.decision.approved === 0)).length,
    } as Record<string, number>;
  }, [cases]);

  const hours = (s: Step, l: Level) => (perWeek * s.perClaim * s.minutes[l]) / 60;
  const baseline = STEPS.reduce((n, s) => n + hours(s, "manual"), 0);
  const now = STEPS.reduce((n, s) => n + hours(s, levelOf(s)), 0);
  const saved = baseline - now;
  const ranked = [...STEPS].sort((a, b) => hours(b, "manual") - hours(a, "manual"));

  const setStep = (s: Step, l: Level) => {
    setStepLevels({ ...stepLevels, [s.key]: l });
    toast(`${s.label}: ${LEVEL_LABEL[l].toLowerCase()}`);
  };
  const setAll = (l: Level) => {
    setStepLevels(Object.fromEntries(STEPS.map((s) => [s.key, l])));
    setIntLevels(Object.fromEntries(INTEGRATIONS.map((i) => [i.name, l])));
    toast(`All steps set to ${l}`);
  };

  /** Hours an integration frees on its own (its steps lifted to `l`). */
  const freed = (i: Integration, l: Level) =>
    i.enables.reduce((n, e) => {
      const s = STEPS.find((x) => x.label === e);
      return s ? n + hours(s, "manual") - hours(s, l) : n;
    }, 0);

  const advance = (i: Integration) => {
    const cur = intLevels[i.name] ?? "manual";
    const next = LEVELS[Math.min(2, RANK[cur] + 1)];
    setIntLevels({ ...intLevels, [i.name]: next });
    toast(cur === "manual" ? `Requested: ${i.name} is now assisted` : `${i.name} is now ${next}`);
  };
  const toggle = (i: Integration) => {
    const on = (intLevels[i.name] ?? "manual") !== "manual";
    setIntLevels({ ...intLevels, [i.name]: on ? "manual" : "assisted" });
    toast(on ? `${i.name} switched off` : `Requested: ${i.name} is now assisted`, on ? "info" : "ok");
  };

  const needle = q.trim().toLowerCase();
  const stepRows: StepRow[] = ranked
    .map((s) => {
      const l = levelOf(s);
      return { id: s.key, s, l, locked: RANK[l] > RANK[stepLevels[s.key] ?? "manual"], now: hours(s, l), saved: hours(s, "manual") - hours(s, l), manualH: hours(s, "manual"), seen: seen[s.key] };
    })
    .filter((r) => `${r.s.label} ${r.s.needs}`.toLowerCase().includes(needle));
  const intRows: IntRow[] = INTEGRATIONS.map((i) => {
    const l: Level = intLevels[i.name] ?? "manual";
    return { id: i.name, i, l, freed: freed(i, l), max: freed(i, "automated") };
  }).filter((r) => `${r.i.name} ${r.i.region} ${r.i.does}`.toLowerCase().includes(needle));

  const stepCols: TableColumn<StepRow>[] = [
    { id: "rank", header: "#", width: 40, render: (_r, idx) => <span className="font-mono text-slate-400">{idx + 1}</span> },
    { id: "step", header: "Step", render: (r) => <span className="font-semibold text-[#1E293B]">{r.s.label}</span> },
    { id: "manual", header: "Manual hours/wk", render: (r) => <span className="font-mono">{r.manualH.toFixed(1)}h</span> },
    { id: "level", header: "Level", render: (r) => <LevelControl value={r.l} disabled={!editable} onChange={(l) => setStep(r.s, l)} /> },
    { id: "now", header: "Hours/wk now", render: (r) => <span className="inline-flex items-center gap-1.5 font-mono"><span className="h-2 w-2 rounded-full" style={{ background: LEVEL_COLOR[r.l] }} />{r.now.toFixed(1)}h</span> },
    { id: "saved", header: "Saved/wk", render: (r) => <span className={clsx("font-mono", r.saved > 0 ? "text-emerald-600" : "text-slate-400")}>{r.saved > 0 ? `${r.saved.toFixed(1)}h` : "—"}{r.locked && <span className="ml-1 text-[11px] text-slate-400">via integration</span>}</span> },
    { id: "seen", header: "Seen in cases", render: (r) => <span className="font-mono">{r.seen}</span> },
    { id: "needs", header: "Needs", render: (r) => <span className={r.l === "automated" ? "font-medium text-[#1E293B]" : "text-slate-500"}>{r.s.needs}</span> },
  ];

  const intCols: TableColumn<IntRow>[] = [
    { id: "name", header: "Integration", render: (r) => <span className="font-semibold text-[#1E293B]">{r.i.name}</span> },
    { id: "region", header: "Region", render: (r) => <span>{r.i.region}</span> },
    { id: "status", header: "Status", render: (r) => <Badge tone={r.l !== "manual" ? (r.l === "automated" ? "green" : "blue") : STATUS_TONE[r.i.status]} dot={r.l !== "manual"}>{r.l !== "manual" ? LEVEL_LABEL[r.l] : r.i.status}</Badge> },
    { id: "does", header: "What it does", render: (r) => <span className="text-slate-600">{r.i.does}</span> },
    { id: "enables", header: "Enables", render: (r) => <span className="text-slate-500">{r.i.enables.join(", ")}</span> },
    { id: "freed", header: "Frees/wk", render: (r) => <span className="font-mono">{r.freed.toFixed(0)}h<span className="text-slate-400"> / {r.max.toFixed(0)}h</span></span> },
    {
      id: "toggle",
      header: "Enabled",
      align: "center",
      render: (r) => {
        const on = r.l !== "manual";
        return (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`Enable ${r.i.name}`}
            disabled={!editable}
            onClick={(e) => { e.stopPropagation(); toggle(r.i); }}
            className={clsx("relative h-5 w-9 rounded-full transition-colors cursor-pointer disabled:cursor-default disabled:opacity-60", on ? "bg-[#1E293B]" : "bg-slate-200")}
          >
            <span className={clsx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
          </button>
        );
      },
    },
    {
      id: "action",
      header: "Request",
      render: (r) => (
        <Button size="sm" variant={r.l === "manual" ? "primary" : "outline"} className="!h-6 !px-3" disabled={!editable || r.l === "automated"} onClick={(e) => { e.stopPropagation(); advance(r.i); }}>
          {r.l === "manual" ? "Request" : r.l === "assisted" ? "Move to automated" : "Fully automated"}
        </Button>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader
          title="Automations"
          subtitle="The roadmap made visible. Every step starts manual; each can move to assisted and then automated as integrations arrive."
          actions={
            <Button size="sm" variant="outline" disabled={!editable} onClick={() => { setStepLevels({}); setIntLevels({}); toast("Automation levels reset", "info"); }}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          }
        />
        {!editable && (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3 text-xs text-slate-600 flex items-center gap-2"><Badge tone="gray">View only</Badge> Only the team lead can tune automations.</div>
        )}

        <MetricCapsuleRow
          items={[
            { label: "Team hours/wk, all manual", value: `${Math.round(baseline)}h` },
            { label: "With current levels", value: `${Math.round(now)}h` },
            { label: "Estimated hours saved", value: `${Math.round(saved)}h/wk`, subLabel: `${Math.round(baseline ? (saved / baseline) * 100 : 0)}% of manual effort`, valueColor: "#16a34a" },
            { label: "Claims per week", value: perWeek, subLabel: "set below to size the team" },
          ]}
        />

        <div>
          <PageTopBar
            isBottomPanelAttached
            modes={[{ id: "steps", label: "Roadmap steps", badge: STEPS.length }, { id: "integrations", label: "Integrations", badge: INTEGRATIONS.length }]}
            activeMode={view}
            onModeChange={(m) => setView(m as "steps" | "integrations")}
            searchQuery={q}
            onSearchChange={setQ}
            searchPlaceholder={view === "steps" ? "Search steps or integrations needed" : "Search integrations"}
            secondaryActions={
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#475569]" style={{ fontFamily: "Outfit, sans-serif" }}>
                  Claims / week
                  <input
                    type="number"
                    min={10}
                    disabled={!editable}
                    value={perWeek}
                    onChange={(e) => setPerWeek(Math.max(10, Number(e.target.value) || 10))}
                    className="w-20 h-8 rounded-xl border border-[#E2E8F0] bg-white px-2 text-xs font-mono text-[#1E293B] outline-none focus:border-blue-500"
                  />
                </label>
                {LEVELS.map((l) => <Button key={l} size="sm" variant="outline" disabled={!editable} onClick={() => setAll(l)}>All {l}</Button>)}
              </div>
            }
          />
          {view === "steps" ? (
            <TableComponent<StepRow> key="steps" className="border-t-0" data={stepRows} columns={stepCols} enableSelection={false} pagination={false} emptyMessage="No steps match your search." />
          ) : (
            <TableComponent<IntRow> key="ints" className="border-t-0" data={intRows} columns={intCols} enableSelection={false} pagination={false} emptyMessage="No integrations match your search." />
          )}
        </div>

        <p className="text-xs text-slate-400">Minutes and frequencies are prototype estimates, to be replaced with measured time once the team is working real cases. "Seen in cases" counts real events in the current data.</p>
      </div>
    </div>
  );
}
