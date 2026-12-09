import { useSyncExternalStore } from "react";
import type { StageKey } from "./types";
import { getActor, recordAudit } from "./audit";
import { onDemoReset } from "./persist";
import { stageLabel } from "./pipeline";

/** Settings the team can change. SLAs drive case deadlines; templates drive "Ask clinic" messages. */
export interface Settings {
  /** Hours the team has to act, per stage. */
  slaHours: Partial<Record<StageKey, number>>;
  /** Clinic-request templates. Placeholders: {patient} {id} {item} {doctor} {amount}. */
  templates: Record<string, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  slaHours: { new: 4, to_verify: 4, preauth: 1, ready_to_submit: 24, payer_query: 24, settlement: 24, waiting_clinic: 48, rejected: 48, patient_balance: 168 },
  templates: {
    "Missing document": "Please upload: {item} for {patient} ({id}).",
    "Doctor signature needed": "{doctor} needs to sign the clinical note for {patient} ({id}).",
    "Bill mismatch": "The itemized bill does not match the claimed amount of {amount} for {patient}. Please share a corrected bill.",
    "KYC / ID issue": "The ID proof does not match the policy details for {patient}. Please share a valid ID.",
    "Clarify diagnosis": "The payer asked for clarification on the diagnosis for {patient}. Please confirm: ",
  },
};

export const SLA_LABELS: [StageKey, string][] = [
  ["new", "New cases to check"],
  ["to_verify", "To verify"],
  ["preauth", "Pre-auth to request"],
  ["ready_to_submit", "Ready to submit"],
  ["waiting_clinic", "Waiting on clinic (escalate after)"],
  ["payer_query", "Payer queries"],
  ["rejected", "Rejected / denied"],
  ["settlement", "Settlement to log"],
  ["patient_balance", "Patient balance (cadence)"],
];

const KEY = "rcm_ma_settings_v1";

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      return { slaHours: { ...DEFAULT_SETTINGS.slaHours, ...s.slaHours }, templates: s.templates ?? DEFAULT_SETTINGS.templates };
    }
  } catch {
    /* use defaults */
  }
  return structuredClone(DEFAULT_SETTINGS);
}

let state = load();
const listeners = new Set<() => void>();

function commit(next: Settings) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}

export const useSettings = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

export const getSettings = () => state;

/** Settings saves are audited (module "Settings"). */
export const setSla = (stage: StageKey, hours: number, actor = getActor()) => {
  const before = state.slaHours[stage];
  const h = Math.max(1, hours);
  commit({ ...state, slaHours: { ...state.slaHours, [stage]: h } });
  recordAudit({ module: "Settings", action: "updated", target: `SLA: ${stageLabel(stage)}`, summary: `SLA for "${stageLabel(stage)}" set to ${h}h`, before, after: h, actor });
};
export const setTemplate = (name: string, text: string, actor = getActor()) => {
  const before = state.templates[name];
  commit({ ...state, templates: { ...state.templates, [name]: text } });
  recordAudit({ module: "Settings", action: before === undefined ? "created" : "updated", target: `Template: ${name}`, summary: `${before === undefined ? "Added" : "Edited"} clinic-request template "${name}"`, before, after: text, actor });
};
export const removeTemplate = (name: string, actor = getActor()) => {
  const { [name]: gone, ...rest } = state.templates;
  commit({ ...state, templates: rest });
  recordAudit({ module: "Settings", action: "deleted", target: `Template: ${name}`, summary: `Deleted clinic-request template "${name}"`, before: gone, actor });
};
export const resetSettings = (actor = getActor()) => {
  commit(structuredClone(DEFAULT_SETTINGS));
  recordAudit({ module: "Settings", action: "reset", target: "Settings", summary: "SLA targets and templates restored to defaults", actor });
};
onDemoReset(() => commit(structuredClone(DEFAULT_SETTINGS)));

export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}
