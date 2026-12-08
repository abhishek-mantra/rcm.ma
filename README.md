# RCM.MA: claims team workspace

Standalone prototype of the claims team's workspace for MantraAssist. It is a separate app from MA (the clinic app in the repo root): its own package, build and data, and nothing imports from `../src`. It is meant to be deployed somewhere else.

Product plan: [`../MantraAssist/docs/rcm-product-plan-ma-and-rcm-ma.md`](../MantraAssist/docs/rcm-product-plan-ma-and-rcm-ma.md).

## Run

```
npm install
npm run dev      # http://localhost:5174
npm run build
```

`vercel.json` has the single-page-app rewrite if it goes on Vercel.

## Status

Built: shell, seed data, **Home**, **My queues**, **All claims**, the **claim workbench**, **Clinics**, **Payers & TPAs**, **Reports**, **Automations** and **Settings**. The other sections are placeholders that list what they will contain.

- **Seed data** (`src/data/`): 2 clinics (Eye Mantra, India, INR; Westside Eye Care, US, USD), 5 payers/TPAs, 5 staff, 30 claim cases across every stage. Deadlines are relative to load time; "Reset demo" in the header reloads them. State lives in `localStorage` (`rcm_ma_state_v2`) and refreshes itself after 8 hours.
- **Home**: money and health tiles (rupees and dollars kept separate), a panel that changes with the persona (My day / Team workload / Clinic health), queue counts, aging of open claims, ball in whose court.
- **My queues**: the 10 queues from the plan with SLA timers, All/Mine/Unassigned filter, per-row and bulk assignment.
- **All claims**: every case with search and stage / ball / payer filters.
- **Claim workbench** (`/claims/:id`): header with stage, ball in court, SLA and assignee; summary and readiness checklist; tabs for Overview, Documents, Codes & bill, Payer comms and Timeline; a "next best action" panel; all 13 manual actions as dialogs (each tagged "Auto soon" where it will later be automated). The whole lifecycle can be walked end to end: confirm file, verify, pre-auth, ask clinic, build pack, submit, log query or decision, appeal or write off, log payment, collect patient balance, close.
- **Demo controls** (workbench, bottom right): "Clinic responds in MA" stands in for what the clinic does in the other app, so a case waiting on the clinic can move on.

## Build order (from the plan)

1. ~~Seed data~~ done
2. ~~Home and Queues~~ done
3. ~~Claim workbench with the manual actions~~ done
4. ~~Payers & TPAs directory and Clinics page~~ done
   - **Payers & TPAs**: pick a payer; see turnaround, open cases, rejection rate and days to settle (live from the cases), how to submit, contacts, required documents, common rejection reasons, team notes. Playbook text lives in `src/data/playbooks.ts` and is placeholder content.
   - **Clinics**: one card per clinic with open cases, waiting-on-clinic (links to that queue), rejection rate, days to settle, onboarding checklist, enrolled payers (link to playbooks), contact, fee model (still to be decided) and account notes.
5. ~~Reports and Automations page~~ done
   - **Reports**: claimed / approved / patient-share totals (per currency), claims by stage, performance by payer and by clinic, team activity. Follows the clinic selector.
   - **Automations**: every manual step ranked by team time, a Manual / Assisted / Automated switch per step that recalculates hours freed per week for a chosen claim volume, and integration cards (eligibility API, clearinghouse, NHCX, payer-call voice AI, remittance feed). Minutes and frequencies are placeholder estimates in `src/pages/Automations.tsx`.
6. ~~Settings~~ done
   - **Settings**: team and roles (read-only), SLA targets per stage, clinic-request templates (add, edit, delete) and a read-only US / India region summary. SLA hours set each case's deadline when it enters a stage, and templates fill the Ask clinic message, so changes take effect on the next action. Stored in `localStorage` (`rcm_ma_settings_v1`); "Restore defaults" resets them.

All eight sections of RCM.MA are now built.

## Linked to MA

RCM.MA and MA (the clinic app, repo `ma-figma`) are two separate apps with no backend, so for the demo they talk through `window.postMessage` (`src/lib/bridge.ts`):

- In MA, a raised claim's drawer has **Open claims team view**. It opens this app in a new tab, and the header here shows **Linked to MA**.
- A claim raised in MA appears here as a new case (stage *New*, readiness taken from what the clinic filled in).
- **Ask clinic** here shows up in MA as a "Needs you" request (plus a toast). When the clinic uploads or replies in MA, the checklist ticks and the case moves on.
- Verify, pre-auth, submit, queries, decisions and payment move the claim through MA's pipeline.
- Messages are snapshots, so either side can reload and catch up. If the tab was not opened from MA, the badge says "Not linked" and the app works on its own demo data.
- MA finds this app at `http://localhost:5174` by default. Set `VITE_RCM_MA_URL` in MA's build (for example `https://rcm-ma.vercel.app`) once this is deployed.

