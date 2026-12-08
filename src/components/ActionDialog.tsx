import { useEffect, useState, type ReactNode } from "react";
import { Zap } from "lucide-react";
import type { ClaimCase } from "../data/types";
import { actionDef, type ActionKey, type Payload } from "../data/actions";
import { clinicById, payerById } from "../data/refdata";
import { docFor } from "../data/documents";
import { itemDone, keyOf, profileOf } from "../data/checklist";
import { currencyOf, fmtMoney } from "../lib/format";
import { getSettings, renderTemplate } from "../data/settings";
import { Button, Modal, Segmented } from "./ui";

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-[var(--muted-foreground)]">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-[var(--muted-foreground)]">{hint}</span>}
    </label>
  );
}

const Note = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-[var(--muted)] p-4 text-sm">{children}</div>;

/** Fills a template from Settings with this case's details. */
function defaultMessage(template: string, item: string, c: ClaimCase): string {
  const text = getSettings().templates[template] ?? "";
  return renderTemplate(text, {
    patient: c.patient,
    id: c.id,
    item: item || "the missing document",
    doctor: c.doctor,
    amount: fmtMoney(c.amount, currencyOf(c)),
  });
}

/** What the team can ask the clinic about, from this case's own checklist: what is still missing (documents first), then optional documents. */
function askOptions(c: ClaimCase, extra?: string): string[] {
  const open = c.checklist.filter((i) => !i.done && !i.generated && keyOf(i) !== "elig" && keyOf(i) !== "preauth");
  const req = open.filter((i) => !i.optional).sort((a, b) => Number(b.kind === "doc") - Number(a.kind === "doc"));
  const opt = open.filter((i) => i.optional);
  const labels = [...req, ...opt].map((i) => i.label);
  return extra && !labels.includes(extra) ? [extra, ...labels] : labels;
}

function initial(action: ActionKey, c: ClaimCase, preset?: Record<string, string>): Record<string, string> {
  const firstMissing = preset?.item ?? askOptions(c)[0] ?? "";
  switch (action) {
    case "verify":
      return { result: "eligible", notes: "" };
    case "preauth":
      return { ref: "", approved: String(c.amount) };
    case "ask_clinic": {
      const first = Object.keys(getSettings().templates)[0] ?? "";
      return { template: first, item: firstMissing, message: preset?.message ?? defaultMessage(first, firstMissing, c), hours: "48" };
    }
    case "submit":
      return { channel: "Portal", ref: "", ack: "yes" };
    case "log_query":
      return { text: "", owner: "team" };
    case "reply_query":
      return { response: "" };
    case "log_decision":
      return { result: "approved", approved: String(c.amount), reason: "", patientOwes: "0" };
    case "appeal":
    case "write_off":
      return { reason: "" };
    case "log_payment":
      return { amount: String(c.decision?.approved ?? 0), ref: "" };
    default:
      return {};
  }
}

function valid(action: ActionKey, v: Record<string, string>): boolean {
  const filled = (k: string) => (v[k] ?? "").trim().length > 0;
  switch (action) {
    case "preauth":
      return filled("ref");
    case "ask_clinic":
      return filled("message");
    case "submit":
      return filled("ref");
    case "log_query":
      return filled("text");
    case "reply_query":
      return filled("response");
    case "log_decision":
      if (v.result === "rejected") return filled("reason");
      if (v.result === "partial") return Number(v.approved) > 0 && filled("reason");
      return true;
    case "appeal":
    case "write_off":
      return filled("reason");
    case "log_payment":
      return Number(v.amount) > 0;
    default:
      return true;
  }
}

const shortDate = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const DAY = 86_400_000;

/** A plain sentence saying what an action just did, for the toast shown after it runs. */
export function actionToast(c: ClaimCase, key: ActionKey, p: Payload, now = Date.now()): { text: string; kind: "ok" | "info" } {
  const payer = payerById(c.payerId);
  const m = (n: number) => fmtMoney(n, currencyOf(c));
  const n = (s?: string) => Number((s ?? "").replace(/,/g, "")) || 0;
  const ok = (text: string) => ({ text, kind: "ok" as const });
  switch (key) {
    case "accept": {
      const next = !itemDone(c.checklist, "elig") ? "To verify" : !itemDone(c.checklist, "preauth") ? "Pre-auth" : c.checklist.some((i) => !i.done && !i.optional && !i.generated) ? "Waiting on clinic" : "Ready to submit";
      return ok(`File accepted for ${c.patient}. Moved to ${next}`);
    }
    case "verify":
      if (p.result === "eligible") return ok(`Eligibility verified with ${payer.name}`);
      if (p.result === "not_covered") return { text: "Coverage not active. Case moved to Rejected", kind: "info" };
      return { text: "Marked as needing more information. Back in your queue in 4 hours", kind: "info" };
    case "preauth":
      return ok(`Pre-auth ${p.ref} approved for ${m(n(p.approved) || c.amount)}`);
    case "ask_clinic":
      return ok(`Request sent to ${clinicById(c.clinicId).name}. Reply due in ${n(p.hours) || 48} hours`);
    case "build_pack":
      return ok(`Claim pack built with ${c.checklist.filter((i) => i.kind === "doc" && i.done).length} documents`);
    case "submit":
      return ok(`Submitted to ${payer.name}. Follow-up set for ${shortDate(now + payer.tatDays * DAY)}`);
    case "log_query":
      return ok(p.owner === "clinic" ? "Query logged and passed to the clinic" : "Query logged. Case moved to Payer queries");
    case "reply_query":
      return ok(`Reply sent to ${payer.name}. Follow-up set for ${shortDate(now + Math.max(2, Math.round(payer.tatDays / 2)) * DAY)}`);
    case "log_decision":
      if (p.result === "rejected") return { text: "Rejection logged. Case moved to Rejected", kind: "info" };
      return ok(`${p.result === "approved" ? "Approved in full" : "Part-approved"}: ${m(p.result === "approved" ? c.amount : n(p.approved))}. Moved to Settlement`);
    case "appeal":
      return ok(`Appeal raised with ${payer.name}. Back with the payer`);
    case "write_off":
      return { text: "Written off. Case closed", kind: "info" };
    case "log_payment":
      return ok(`Payment of ${m(n(p.amount) || c.decision?.approved || 0)} logged. ${(c.decision?.patientOwes ?? 0) > 0 ? "Moved to Patient balance" : "Case closed"}`);
    case "close_balance":
      return ok("Patient balance collected. Case closed");
    case "simulate_clinic":
      return ok("Clinic responded. Documents received");
  }
}

export default function ActionDialog({
  c,
  action,
  onClose,
  onConfirm,
  preset,
}: {
  c: ClaimCase;
  /** Starting values for the form, e.g. the checklist item an "Ask clinic" button was pressed for. */
  preset?: Record<string, string>;
  /** Null closes the dialog (it animates out). Mount with a fresh `key` each time it opens so the form resets. */
  action: ActionKey | null;
  onClose: () => void;
  onConfirm: (payload: Payload) => void;
}) {
  const [shown] = useState<ActionKey>(action ?? "accept");
  const def = actionDef(shown);
  const payer = payerById(c.payerId);
  const cur = currencyOf(c);
  const [v, setV] = useState<Record<string, string>>(() => initial(shown, c, preset));
  const [owesTouched, setOwesTouched] = useState(false);
  const set = (k: string, val: string) => setV((s) => ({ ...s, [k]: val }));

  // Keep the pre-written clinic message in step with the template and item until it is edited by hand.
  const [edited, setEdited] = useState(!!preset?.message);
  useEffect(() => {
    if (shown === "ask_clinic" && !edited) set("message", defaultMessage(v.template, v.item, c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.template, v.item]);

  // For a part-approval, the patient's share defaults to what the payer did not approve.
  useEffect(() => {
    if (shown === "log_decision" && !owesTouched) {
      const owes = v.result === "partial" ? Math.max(0, c.amount - (Number(v.approved) || 0)) : 0;
      set("patientOwes", String(owes));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.result, v.approved]);

  const docs = c.checklist.filter((i) => i.kind === "doc");
  const ok = valid(shown, v);

  return (
    <Modal
      open={action !== null}
      onClose={onClose}
      title={def.label}
      subtitle={`${c.id} · ${c.patient} · ${payer.name}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ok} onClick={() => onConfirm(v)}>
            Confirm
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onConfirm(v);
        }}
      >
        <p className="text-sm text-[var(--muted-foreground)]">
          {def.hint}.
          {def.automation && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--primary)]">
              <Zap className="h-3 w-3" /> Auto soon: {def.automation}
            </span>
          )}
        </p>

        {shown === "accept" && (
          <Note>
            Readiness {c.readiness.done} of {c.readiness.total}.{" "}
            {c.readiness.missing.length ? (
              <>
                Still missing: <b>{c.readiness.missing.join(", ")}</b>. The case will go to the right queue for each.
              </>
            ) : (
              "The file is complete."
            )}
          </Note>
        )}

        {shown === "verify" && (
          <>
            <Field label="Result">
              <select className="field" value={v.result} onChange={(e) => set("result", e.target.value)}>
                <option value="eligible">Eligible, policy active</option>
                <option value="not_covered">Not covered / policy inactive</option>
                <option value="needs_info">Needs more information</option>
              </select>
            </Field>
            <Field label="Notes (optional)">
              <textarea className="field" rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </>
        )}

        {shown === "preauth" && (
          <>
            <Field label="Pre-auth reference">
              <input className="field" value={v.ref} onChange={(e) => set("ref", e.target.value)} placeholder="e.g. PA-4821" autoFocus />
            </Field>
            <Field label={`Approved amount (${cur})`}>
              <input className="field" inputMode="numeric" value={v.approved} onChange={(e) => set("approved", e.target.value)} />
            </Field>
          </>
        )}

        {shown === "ask_clinic" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Template">
                <select className="field" value={v.template} onChange={(e) => { setEdited(false); set("template", e.target.value); }}>
                  {Object.keys(getSettings().templates).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="About">
                <select className="field" value={v.item} onChange={(e) => { setEdited(false); set("item", e.target.value); }}>
                  <option value="">Nothing specific</option>
                  {askOptions(c, v.item).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Message to the clinic" hint="This becomes a task in MA for the right person.">
              <textarea className="field" rows={4} value={v.message} onChange={(e) => { setEdited(true); set("message", e.target.value); }} />
            </Field>
            <Field label="Needed within">
              <select className="field" value={v.hours} onChange={(e) => set("hours", e.target.value)}>
                <option value="24">24 hours</option>
                <option value="48">48 hours</option>
                <option value="72">72 hours</option>
              </select>
            </Field>
          </>
        )}

        {shown === "build_pack" && (
          <div className="space-y-3 text-sm">
            <Note>
              <div className="mb-1.5 text-xs font-medium text-[var(--muted-foreground)]">Included in the pack</div>
              <ul className="space-y-1">
                {docs.filter((d) => d.done).map((d) => {
                  const f = docFor(c, d);
                  return (
                    <li key={d.label}>
                      ✓ {d.label}
                      {f ? <span className="text-[var(--muted-foreground)]"> · {f.name}</span> : <span className="text-[var(--muted-foreground)]"> · marked received, no file</span>}
                    </li>
                  );
                })}
                <li>✓ {profileOf(c) === "us" ? "CMS-1500 claim with CPT / ICD-10 codes (from the superbill)" : "Claim form with codes and itemized bill"}</li>
              </ul>
            </Note>
            {docs.some((d) => !d.done && !d.optional) && <p className="text-[var(--warning)]">Not available yet: {docs.filter((d) => !d.done && !d.optional).map((d) => d.label).join(", ")}</p>}
            <p className="text-xs text-[var(--muted-foreground)]">
              Checklist follows {payer.name}'s requirements ({payer.channel.toLowerCase()} submission).
            </p>
          </div>
        )}

        {shown === "submit" && (
          <>
            <Field label="Submitted through">
              <select className="field" value={v.channel} onChange={(e) => set("channel", e.target.value)}>
                <option>Portal</option>
                <option>Email</option>
                <option>Courier</option>
                <option disabled>API (coming soon)</option>
              </select>
            </Field>
            <Field label="Reference number">
              <input className="field" value={v.ref} onChange={(e) => set("ref", e.target.value)} placeholder="From the portal or acknowledgement" autoFocus />
            </Field>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={v.ack === "yes"} onChange={(e) => set("ack", e.target.checked ? "yes" : "")} />
              Acknowledgement attached
            </label>
            <p className="text-xs text-[var(--muted-foreground)]">
              {payer.name} usually takes {payer.tatDays} days. A follow-up reminder is set for then.
            </p>
          </>
        )}

        {shown === "log_query" && (
          <>
            <Field label="What did the payer ask?">
              <textarea className="field" rows={3} value={v.text} onChange={(e) => set("text", e.target.value)} autoFocus />
            </Field>
            <Field label="Who answers?">
              <Segmented
                id="query-owner"
                size="sm"
                value={v.owner}
                onChange={(o) => set("owner", o)}
                options={[
                  { value: "team", label: "Claims team" },
                  { value: "clinic", label: "Clinic (as a task)" },
                ]}
              />
            </Field>
          </>
        )}

        {shown === "reply_query" && (
          <Field label="Your reply to the payer">
            <textarea className="field" rows={4} value={v.response} onChange={(e) => set("response", e.target.value)} autoFocus />
          </Field>
        )}

        {shown === "log_decision" && (
          <>
            <Field label="Decision">
              <Segmented
                id="decision"
                size="sm"
                value={v.result}
                onChange={(r) => set("result", r)}
                options={[
                  { value: "approved", label: "Approved in full" },
                  { value: "partial", label: "Part-approved" },
                  { value: "rejected", label: "Rejected" },
                ]}
              />
            </Field>
            {v.result === "partial" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={`Approved amount (${cur})`}>
                  <input className="field" inputMode="numeric" value={v.approved} onChange={(e) => set("approved", e.target.value)} />
                </Field>
                <Field label={`Patient owes (${cur})`} hint="Defaults to what was not approved">
                  <input
                    className="field"
                    inputMode="numeric"
                    value={v.patientOwes}
                    onChange={(e) => {
                      setOwesTouched(true);
                      set("patientOwes", e.target.value);
                    }}
                  />
                </Field>
              </div>
            )}
            {v.result !== "approved" && (
              <Field label={v.result === "rejected" ? "Rejection reason" : "Deduction reasons"}>
                <textarea className="field" rows={2} value={v.reason} onChange={(e) => set("reason", e.target.value)} />
              </Field>
            )}
          </>
        )}

        {shown === "appeal" && (
          <Field label="Grounds for the appeal" hint="Mention the evidence you will attach.">
            <textarea className="field" rows={3} value={v.reason} onChange={(e) => set("reason", e.target.value)} autoFocus />
          </Field>
        )}

        {shown === "write_off" && (
          <Field label="Reason for writing off" hint="The case closes with no payment from the payer.">
            <textarea className="field" rows={2} value={v.reason} onChange={(e) => set("reason", e.target.value)} autoFocus />
          </Field>
        )}

        {shown === "log_payment" && (
          <>
            <Field label={`Amount received (${cur})`}>
              <input className="field" inputMode="numeric" value={v.amount} onChange={(e) => set("amount", e.target.value)} autoFocus />
            </Field>
            <Field label="Payment reference (optional)">
              <input className="field" value={v.ref} onChange={(e) => set("ref", e.target.value)} />
            </Field>
            {(c.decision?.patientOwes ?? 0) > 0 && (
              <p className="text-xs text-[var(--muted-foreground)]">The patient still owes {fmtMoney(c.decision!.patientOwes!, cur)}, so the case moves to Patient balance.</p>
            )}
          </>
        )}

        {shown === "close_balance" && <Note>Confirm that the patient's share of {fmtMoney(c.decision?.patientOwes ?? 0, cur)} has been collected. The case will close.</Note>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
