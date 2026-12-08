import { useMemo, useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import { useApp } from "../context";
import { canTuneAutomations } from "../data/permissions";
import { useCases } from "../data/store";
import { Bar, Button, Card, Chip, CountUp, PageHeader, Reveal, Segmented, SPRING, Tile, toast, useLocalState, type Tone } from "../components/ui";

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
const LEVEL_COLOR: Record<Level, string> = { manual: "var(--muted-foreground)", assisted: "var(--primary)", automated: "var(--success)" };

export default function Automations() {
  const cases = useCases();
  const [perWeek, setPerWeek] = useLocalState<number>("rcm_ma_auto_volume_v1", 200);
  const [stepLevels, setStepLevels] = useLocalState<Record<string, Level>>("rcm_ma_auto_steps_v1", {});
  const [intLevels, setIntLevels] = useLocalState<Record<string, Level>>("rcm_ma_auto_integrations_v1", {});
  const [view, setView] = useState<"steps" | "integrations">("steps");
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
  const maxH = Math.max(...STEPS.map((s) => hours(s, "manual")));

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

  return (
    <fieldset disabled={!editable} className="contents">
    <div className="mx-auto max-w-6xl space-y-6">
      {!editable && <div className="rounded-2xl bg-[var(--muted)] px-5 py-3 text-sm text-[var(--muted-foreground)]"><Chip>View only</Chip> Only the team lead can tune automations.</div>}
      <Reveal>
        <PageHeader
          title="Automations"
          subtitle="The roadmap made visible. Every step starts manual; each can move to assisted and then automated as integrations arrive."
          actions={<Button size="sm" onClick={() => { setStepLevels({}); setIntLevels({}); toast("Automation levels reset", "info"); }}><RotateCcw className="h-3.5 w-3.5" /> Reset</Button>}
        />
      </Reveal>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Tile i={1} label="Claims per week" sub="Change it to size the team">
          <input type="number" min={10} value={perWeek} onChange={(e) => setPerWeek(Math.max(10, Number(e.target.value) || 10))} className="field w-28 text-xl font-semibold" />
        </Tile>
        <Tile i={2} label="Team hours per week, all manual"><CountUp value={baseline} format={(n) => `${Math.round(n)}h`} className="text-3xl font-semibold" /></Tile>
        <Tile i={3} label="With current levels"><CountUp value={now} format={(n) => `${Math.round(n)}h`} className="text-3xl font-semibold" /></Tile>
        <Tile i={4} label="Estimated hours saved" accent="var(--success)" sub={`${Math.round(baseline ? (saved / baseline) * 100 : 0)}% of manual effort`}>
          <CountUp value={saved} format={(n) => `${Math.round(n)}h/wk`} className="text-3xl font-semibold text-[var(--success)]" />
        </Tile>
      </div>

      <Reveal i={5} className="flex flex-wrap items-center justify-between gap-3">
        <Segmented id="auto-view" value={view} onChange={setView} options={[{ value: "steps", label: "Roadmap steps" }, { value: "integrations", label: "Integrations", count: INTEGRATIONS.length }]} />
        <div className="flex gap-2">
          {LEVELS.map((l) => <Button key={l} size="sm" onClick={() => setAll(l)}>All {l}</Button>)}
        </div>
      </Reveal>

      {view === "steps" && (
        <div className="grid gap-4 md:grid-cols-2">
          {ranked.map((s, idx) => {
            const l = levelOf(s);
            const locked = RANK[l] > RANK[stepLevels[s.key] ?? "manual"];
            return (
              <Reveal key={s.key} i={idx + 6}>
                <div className="glass lift h-full rounded-3xl p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-[var(--muted-foreground)]">#{idx + 1} by team time</div>
                      <h3 className="font-semibold">{s.label}</h3>
                    </div>
                    <div className="text-right">
                      <div className="font-[var(--font-display)] text-xl font-semibold">{hours(s, l).toFixed(1)}h</div>
                      <div className="text-xs text-[var(--muted-foreground)]">per week now</div>
                    </div>
                  </div>
                  <div className="mt-3"><Bar pct={(hours(s, l) / maxH) * 100} tone={LEVEL_COLOR[l]} delay={idx * 0.04} /></div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <Segmented size="sm" id={`step-${s.key}`} value={l} onChange={(v) => setStep(s, v)} options={LEVELS.map((x) => ({ value: x, label: LEVEL_LABEL[x] }))} />
                    <span className="text-xs text-[var(--muted-foreground)]">{seen[s.key]} seen in cases</span>
                  </div>
                  <p className="mt-3 text-xs text-[var(--muted-foreground)]">
                    {l === "manual" ? "Team does it by hand" : l === "assisted" ? s.assisted : s.automated}
                    {l !== "manual" && <span className="ml-1 text-[var(--success)]">· saves {(hours(s, "manual") - hours(s, l)).toFixed(1)}h/week</span>}
                    {locked && <span className="ml-1">(raised by an integration)</span>}
                  </p>
                  <p className="mt-1 text-xs">Needs: <span className={l === "automated" ? "font-medium" : "text-[var(--muted-foreground)]"}>{s.needs}</span></p>
                </div>
              </Reveal>
            );
          })}
        </div>
      )}

      {view === "integrations" && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {INTEGRATIONS.map((i, idx) => {
            const l = intLevels[i.name] ?? "manual";
            const on = l !== "manual";
            return (
              <Reveal key={i.name} i={idx + 6}>
                <Card className="lift h-full">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold">{i.name}</h3>
                    <Chip tone={on ? (l === "automated" ? "green" : "blue") : STATUS_TONE[i.status]} dot={on}>{on ? LEVEL_LABEL[l] : i.status}</Chip>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{i.region}</p>
                  <p className="mt-2 text-sm">{i.does}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">{i.enables.map((e) => <Chip key={e} tone="blue">{e}</Chip>)}</div>

                  <div className="mt-4">
                    <div className="mb-1.5 flex justify-between text-[11px] text-[var(--muted-foreground)]">
                      {LEVELS.map((x) => <span key={x} className={clsx(RANK[x] <= RANK[l] && "font-medium text-[var(--foreground)]")}>{LEVEL_LABEL[x]}</span>)}
                    </div>
                    <Bar pct={(RANK[l] / 2) * 100} tone={LEVEL_COLOR[l]} />
                  </div>
                  <p className="mt-2 text-xs text-[var(--muted-foreground)]">Frees about <b className="text-[var(--success)]">{freed(i, l).toFixed(0)}h</b> a week now, up to {freed(i, "automated").toFixed(0)}h when automated.</p>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    <button
                      role="switch"
                      aria-checked={on}
                      aria-label={`Enable ${i.name}`}
                      onClick={() => {
                        setIntLevels({ ...intLevels, [i.name]: on ? "manual" : "assisted" });
                        toast(on ? `${i.name} switched off` : `Requested: ${i.name} is now assisted`, on ? "info" : "ok");
                      }}
                      className={clsx("relative h-7 w-12 cursor-pointer rounded-full transition-colors", on ? "bg-[var(--primary)]" : "bg-[var(--muted)]")}
                    >
                      <motion.span layout transition={SPRING} className={clsx("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow", on ? "right-0.5" : "left-0.5")} />
                    </button>
                    <Button size="sm" variant={on ? "ghost" : "primary"} disabled={l === "automated"} onClick={() => advance(i)}>
                      {l === "manual" ? "Request" : l === "assisted" ? "Move to automated" : "Fully automated"} {l !== "automated" && <ArrowUpRight className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </Card>
              </Reveal>
            );
          })}
        </div>
      )}

      <p className="text-xs text-[var(--muted-foreground)]">Minutes and frequencies are prototype estimates, to be replaced with measured time once the team is working real cases. "Seen in cases" counts real events in the current data.</p>
    </div>
    </fieldset>
  );
}
