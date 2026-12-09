import { startNotificationListeners } from "./notifications";
import { runDueJobs, startAutomationEngine } from "./automations";
import { checkSla } from "./store";
import { resetDemo } from "./store";

/**
 * init.ts: starts the background parts of the data layer. Call `initDataLayer()` once at app start (main.tsx does).
 *
 *   - notification generators (stage change, clinic upload / reply, ask answered, SLA breach, assignment)
 *   - automation engine (event bus -> rules) and the delayed-run queue
 *   - 60 s tick: checkSla() (emits sla.breached once per case and stage) and runDueJobs()
 *
 * `resetAllDemoData()` resets every store (cases, moves, audit, notifications, automations, pipeline, required fields,
 * team, roles, settings, activity, SLA memory) and tells MA. Settings can call it from "Reset demo data".
 */
let started = false;
let timer: ReturnType<typeof setInterval> | undefined;

export function initDataLayer() {
  if (started) return;
  started = true;
  startNotificationListeners();
  startAutomationEngine();
  const tick = () => {
    checkSla();
    runDueJobs();
  };
  setTimeout(tick, 3000);
  timer = setInterval(tick, 60_000);
}

export function stopDataLayer() {
  if (timer) clearInterval(timer);
  started = false;
}

/** Reset the cases to the seed and every other store to its defaults. */
export function resetAllDemoData() {
  resetDemo(); // also runs every registered store reset
}
