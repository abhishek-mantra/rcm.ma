import { useState } from "react";
import { Button, FIELD_LABEL, INPUT_BOX, INPUT_TEXT, Modal } from "../../kit";
import { toast } from "../ui";
import { WORKERS, staffById, type Persona } from "../../data/refdata";
import { usePipeline, stageLabel } from "../../data/pipeline";
import { addActivity, addAsk, assignCases, getCase, moveStage } from "../../data/store";
import { ACTIONS } from "../../data/actions";
import { actionBlock } from "../../data/permissions";
import type { StageKey } from "../../data/types";
import { editBlock } from "./claimsLib";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/* ---------- Assign / reassign ---------- */

export function AssignModal({ ids, onClose, onDone, actor }: { ids: string[]; actor: string; onClose: () => void; onDone: () => void }) {
  const first = ids.length === 1 ? getCase(ids[0])?.assignedTo : null;
  const [to, setTo] = useState<string>(first ?? WORKERS[0]?.id ?? "");
  return (
    <Modal
      isOpen={ids.length > 0}
      onClose={onClose}
      title={ids.length === 1 ? "Reassign claim" : `Assign ${plural(ids.length, "claim")}`}
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              assignCases(ids, to || null, actor);
              const who = staffById(to || null)?.name;
              toast(who ? `${plural(ids.length, "claim")} assigned to ${who} ✓` : `${plural(ids.length, "claim")} unassigned ✓`);
              onDone();
            }}
          >
            {to ? "Assign" : "Unassign"}
          </Button>
        </>
      }
    >
      <label className="block">
        <span className={FIELD_LABEL}>Assign to</span>
        <div className={INPUT_BOX}>
          <select className={`${INPUT_TEXT} cursor-pointer`} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Assign to">
            {WORKERS.map((w) => (
              <option key={w.id} value={w.id}>{w.name} ({w.role})</option>
            ))}
            <option value="">Unassigned</option>
          </select>
        </div>
      </label>
    </Modal>
  );
}

/* ---------- Move to stage (bulk) ---------- */

export interface MoveSummary {
  stage: StageKey;
  moved: number;
  unchanged: number;
  skipped: { id: string; patient: string; missing: string[] }[];
  blocked: { id: string; patient: string; reason: string }[];
}

/** Runs moveStage for every id (manual cause). Rows lacking required fields or that the person may not move are reported, not changed. */
export function moveMany(ids: string[], stage: StageKey, persona: Persona, actor: string): MoveSummary {
  const out: MoveSummary = { stage, moved: 0, unchanged: 0, skipped: [], blocked: [] };
  for (const id of ids) {
    const c = getCase(id);
    if (!c) continue;
    const block = editBlock(persona, c);
    if (block) {
      out.blocked.push({ id, patient: c.patient, reason: block });
      continue;
    }
    const r = moveStage(id, stage, { actor, cause: "manual" });
    if (r.ok) r.moved ? out.moved++ : out.unchanged++;
    else if (r.error === "missing_required") out.skipped.push({ id, patient: c.patient, missing: (r.missing ?? []).map((m) => m.label) });
    else out.blocked.push({ id, patient: c.patient, reason: r.message });
  }
  return out;
}

export function MoveStageModal({ ids, persona, actor, onClose, onResult }: { ids: string[]; persona: Persona; actor: string; onClose: () => void; onResult: (s: MoveSummary) => void }) {
  const stages = usePipeline();
  const [stage, setStage] = useState<string>("");
  return (
    <Modal
      isOpen={ids.length > 0}
      onClose={onClose}
      title={`Move ${plural(ids.length, "claim")} to stage`}
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!stage}
            onClick={() => {
              const s = moveMany(ids, stage as StageKey, persona, actor);
              if (s.moved && !s.skipped.length && !s.blocked.length) toast(`${plural(s.moved, "claim")} moved to ${stageLabel(stage)} ✓`);
              else if (s.moved) toast(`${s.moved} moved to ${stageLabel(stage)}, ${s.skipped.length + s.blocked.length} skipped`, "info");
              onResult(s);
            }}
          >
            Move
          </Button>
        </>
      }
    >
      <label className="block">
        <span className={FIELD_LABEL}>Target stage</span>
        <div className={INPUT_BOX}>
          <select className={`${INPUT_TEXT} cursor-pointer`} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Target stage">
            <option value="">Select a stage...</option>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </label>
      <p className="mt-3 text-xs text-slate-500">Claims missing required fields for the target stage are skipped and listed afterwards.</p>
    </Modal>
  );
}

export function MoveResultModal({ summary, onClose, onOpen }: { summary: MoveSummary | null; onClose: () => void; onOpen: (id: string) => void }) {
  const s = summary;
  const nothingToShow = !s || (!s.skipped.length && !s.blocked.length);
  return (
    <Modal isOpen={!!s && !nothingToShow} onClose={onClose} title="Move to stage: result" maxWidth="lg" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      {s && (
        <div className="space-y-4 text-xs">
          <p className="text-slate-700">
            <b>{s.moved}</b> moved to <b>{stageLabel(s.stage)}</b>
            {s.unchanged ? `, ${s.unchanged} already there` : ""}, <b>{s.skipped.length + s.blocked.length}</b> skipped.
          </p>
          {s.skipped.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <p className="mb-2 font-bold text-amber-700">Missing required fields</p>
              <ul className="space-y-1">
                {s.skipped.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3">
                    <button type="button" onClick={() => onOpen(r.id)} className="cursor-pointer font-mono text-[#1456f0] hover:underline">{r.id}</button>
                    <span className="flex-1 text-slate-600">{r.patient}: needs {r.missing.join(", ")}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-slate-500">Fill them from the Alert column or by moving the claim one at a time.</p>
            </div>
          )}
          {s.blocked.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="mb-2 font-bold text-slate-700">Not allowed</p>
              <ul className="space-y-1">
                {s.blocked.map((r) => (
                  <li key={r.id} className="text-slate-600"><span className="font-mono">{r.id}</span> {r.patient}: {r.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ---------- Ask clinic (bulk or single, without changing the stage) ---------- */

export function AskClinicModal({ ids, persona, actor, onClose, onDone }: { ids: string[]; persona: Persona; actor: string; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState("Additional information");
  const [detail, setDetail] = useState("");
  const def = ACTIONS.find((a) => a.key === "ask_clinic")!;
  return (
    <Modal
      isOpen={ids.length > 0}
      onClose={onClose}
      title={`Ask clinic (${plural(ids.length, "claim")})`}
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!title.trim() || !detail.trim()}
            onClick={() => {
              let sent = 0;
              let skipped = 0;
              for (const id of ids) {
                const c = getCase(id);
                if (!c || actionBlock(persona, c, "ask_clinic") || !def.stages.includes(c.stage)) {
                  skipped++;
                  continue;
                }
                if (addAsk(id, { title: title.trim(), detail: detail.trim() }, actor)) sent++;
              }
              toast(sent ? `Request sent to the clinic for ${plural(sent, "claim")} ✓${skipped ? ` (${skipped} skipped)` : ""}` : "No claims could be asked at their current stage or by your role", sent ? "ok" : "error");
              onDone();
            }}
          >
            Send request
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className={FIELD_LABEL}>What do you need?</span>
          <div className={INPUT_BOX}><input className={INPUT_TEXT} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Discharge summary" /></div>
        </label>
        <label className="block">
          <span className={FIELD_LABEL}>Message to the clinic</span>
          <div className={`${INPUT_BOX} items-start`}>
            <textarea rows={4} className={`${INPUT_TEXT} resize-none`} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Tell the clinic what is missing and why." />
          </div>
        </label>
        <p className="text-[11px] text-slate-400">The request appears as a task in MA. Claim stages do not change.</p>
      </div>
    </Modal>
  );
}

/* ---------- Add note ---------- */

export function AddNoteModal({ ids, persona, actor, onClose, onDone }: { ids: string[]; persona: Persona; actor: string; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState("");
  return (
    <Modal
      isOpen={ids.length > 0}
      onClose={onClose}
      title={ids.length === 1 ? "Add note" : `Add note to ${plural(ids.length, "claim")}`}
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!text.trim()}
            onClick={() => {
              let n = 0;
              for (const id of ids) {
                const c = getCase(id);
                if (!c || editBlock(persona, c)) continue;
                if (addActivity(id, { type: "note", text, author: actor })) n++;
              }
              toast(n ? `Note added to ${plural(n, "claim")} ✓` : "You cannot add notes to these claims", n ? "ok" : "error");
              onDone();
            }}
          >
            Save note
          </Button>
        </>
      }
    >
      <label className="block">
        <span className={FIELD_LABEL}>Note</span>
        <div className={`${INPUT_BOX} items-start`}>
          <textarea rows={4} autoFocus className={`${INPUT_TEXT} resize-none`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Internal note for the team..." />
        </div>
      </label>
    </Modal>
  );
}
