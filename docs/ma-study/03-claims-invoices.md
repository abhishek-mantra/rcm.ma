# MA study 03: Insurance & Claims and Invoices (main branch)

Read-only study of MantraAssist (MA) at `C:\MantraAssist\MantraAssist`, branch `main` (HEAD includes commit `797d518`, "raise claims to the claims team"). Goal: let RCM.MA behave exactly like MA's pages. Paths below are relative to `src/` in MA unless stated. Where MA has a quirk or bug, it is flagged **[quirk]** so RCM.MA can decide whether to copy it or fix it.

Contents
1. Claims module: files and what is original vs added by us
2. Claims page anatomy (every control)
3. Claim data model, statuses, stages, storage keys
4. Pipeline (stage bar), stage moves and their rules
5. Create Claim drawer (every field, section, validation, readiness)
6. Claim detail drawer (tabs, sections, actions, activity, documents, payer messages)
7. Line items, CPT, ICD, providers, place of service
8. Submission, clearinghouse, CMS-1500, status modal
9. Remittance / payment posting on main (and what is missing)
10. Raise-to-claims-team handoff and the MA/RCM.MA bridge
11. Documents (slots by region and claim type)
12. Claim links elsewhere in MA (appointment, client profile, overview)
13. Invoices module (page, drawers, payment, stages, storage)
14. Invoice-to-claim link
15. Export and print
16. Features present on other rcm branches but missing now
17. What the RCM.MA claims workspace is still missing compared to this module

---

## 1. Claims module: files

| File | Role | Origin |
|---|---|---|
| `app/pages/Claims.tsx` (851 lines) | The Insurance & Claims page: top bar, filters, table, modals host, stage changes with required-fields check | Original, edited by us (Needs you tab, deep links `?new=1`, `?claim=`, raised stage injection, Create drawer) |
| `app/components/claims/CreateClaimDrawer.tsx` (923) | Full-width "New insurance claim" drawer with readiness rail and Raise button | **Added by us** (replaced the old create flow; old create-in-drawer path still exists inside ClaimDetailDrawer, see 6.9) |
| `app/components/claims/ClaimDetailDrawer.tsx` (1230) | Right-side detail drawer: stage ribbon, Overview / Documents / CPT & Diagnoses tabs, activity sidebar | Original (commit 3eb0212), edited by us (ClaimTeamPanel, ClaimSentDocs) |
| `app/components/claims/ClaimTeamPanel.tsx` | Claims-team panel at the top of Overview (raise, needs-you requests, timeline/messages, demo controls) | **Added by us** |
| `app/components/claims/ClaimDocSlots.tsx` | Typed upload slots (create drawer) and "Sent to the claims team" list (Documents tab) | **Added by us** |
| `app/components/claims/ClaimsLinks.tsx` | `AppointmentClaimCard`, `ClaimsOverviewRow`, `ClientClaimsCard`, `StatusPill`, `plainStatus`, `useClaims` | **Added by us** |
| `app/components/claims/ClaimsBridge.tsx` | Mounted once in `App.tsx`; listens for RCM.MA postMessages | **Added by us** |
| `app/components/claims/ClaimProgressBar.tsx` | Wrapper around `SegmentedStageBar` (the compact bar in the table) | Original |
| `app/components/claims/ClaimSubmissionModal.tsx` | "Submit Claim": electronic 837P (mock) or manual CMS-1500 | Original |
| `app/components/claims/ClaimStatusModal.tsx` | "Clearinghouse Status" read-only modal | Original |
| `app/components/claims/CMS1500Modal.tsx` | Printable CMS-1500 (02/12) form, Export JSON | Original |
| `lib/claimsStore.ts` | Types, seed claims, payer lists, localStorage persistence, `submitClaimElectronically`, `moveClaimToStage`, `claimMoney` | Original, extended by us (region, claimType, preauth, raised fields, documents) |
| `lib/claimRaise.ts` | Raise logic, readiness, bridge payload, team sync, requests, messages, demo controls | **Added by us** |
| `lib/claimDocs.ts` | Doc kinds, doc profile per region/type, file to data URL, kind inference | **Added by us** |
| `lib/mantraBridge.ts` | postMessage link (`app: "mantra-bridge"`, `v: 1`) | **Added by us** |
| `lib/useProcessStore.ts` | Holds the default `insurance` process (stages) and `claim` process | Original |
| `app/context/FieldRegistryContext.tsx` | Field registry for module `claim` (system fields) | Original |

Page route is `/claims`. Sidebar/workspace links use `/claims?process=<name>&processId=<id>` (from `WorkflowGearDropdown`, `AddToSidebarModal`).

---

## 2. Claims page anatomy (`pages/Claims.tsx`)

Top to bottom:

### 2.1 Page header (`PageHeader`)
- Title: "Insurance & Claims". If the URL carries `process`, `processName` or `processId` (a "fixed" workflow), the title becomes the process name and the subtitle "Manage <process> lifecycle".
- Subtitle (default): "Create a claim from a visit, raise it to the claims team, and follow it through the stages below. Open any claim to see what the team needs from you."

### 2.2 Top bar (`PageTopBar`, attached to the table)
Left to right:
1. **Search box**. Placeholder "Search by Claim #, Patient Name, Insurance Payer, ICD-10 or CPT code...". Matches (case-insensitive substring) on: claim number, patient name, payer name, payer EDI id, any ICD code or description, any CPT code or line description. Resets page to 1.
2. **Filter preset chips** (with live counts):

| Chip | Filter | Count |
|---|---|---|
| All Claims | none | all claims |
| Needs you | claim has at least one open team request (`needsYou`) | claims with open requests |
| Ready to Submit | `status === "Ready to Submit"` | same |
| Submitted & Review | `status` in Submitted, Under Review | Submitted + Under Review + **Accepted** **[quirk: count includes Accepted, list does not]** |
| Paid Claims | `status === "Paid"` | same |
| Drafts | `status === "Draft"` | same |

   There is no chip for Accepted, Rejected or Denied. The state value `"accepted"` is handled by the filter but nothing sets it from the chips.
3. **Filter popover fields** (the "Filters" button of PageTopBar): text "Patient Name / Claim #" (same search state), select "Claim Status" (same options as the chips plus counts), select "Insurance Payer" (All Payers + every distinct `claim.payer.name` found in the data).
4. **Secondary actions** (inline): a status select (All / Ready / Submitted & Review / Paid / Drafts; no Needs you option **[quirk]**), a payer select, and a workflow select. If the page is "fixed" the workflow select is replaced by a read-only pill with the process name. Otherwise the workflow select shows only when more than one `insurance` process exists. Changing the workflow only changes which stages the stage bar uses, it does not filter claims.
5. **Create Claim** (primary button, plus icon). Opens `CreateClaimDrawer` with an empty seed.
6. **Export** icon button (tooltip "Export Claims"). Opens `DataExportModal` (see section 15).
7. **Workflow gear** (`WorkflowGearDropdown`, `entityType="insurance"`): Edit workflow, Add to workspace, Workflow automations.

### 2.3 Table (`TableComponent`)
Default 20 rows per page, pagination built in, column customizer ("Customize Columns" add/remove/reorder, handled by TableComponent), row checkboxes, select-all per page. Empty text: "No insurance claims found matching your filters."

| Column id | Header | Content |
|---|---|---|
| `claimNumber` | Claim ID | Monospace blue button, opens detail drawer. Tooltip "Click to view claim details, custom fields & activity" |
| `title` | Title | `"<Patient>_Claim_<serviceDate>"` (falls back to createdAt date) |
| `stage` | Stages | `ClaimProgressBar` (interactive segmented stage bar, see section 4) |
| `patientName` | Client | Blue link, opens detail drawer |
| `payer` | Insurance Payer | Payer name |
| `serviceDate` | Service Date | `YYYY-MM-DD` monospace |
| `totalCharge` | Billed Amount | Right aligned, `claimMoney` (₹ for region IN, $ otherwise) |

**Row actions** (kebab): 
- "Edit Claim": opens the detail drawer (not the create drawer) **[quirk: `CreateClaimDrawer` supports `claimToEdit` but the page never passes it, so existing claims are edited only through the detail drawer's registry fields]**.
- "Submit / View Status": if status is Ready to Submit or Draft opens `ClaimSubmissionModal`, otherwise `ClaimStatusModal`.
- "View CMS-1500 Form": opens `CMS1500Modal`.

**Bulk actions:** selection state exists (`selectedClaimIds`) and TableComponent shows a "N rows selected" banner, but the page passes **no** `bulkActions`. So there are no bulk actions on claims today.

No column sorting is wired on the claims table. No assignee, priority, due date or SLA columns exist.

### 2.4 Hosted overlays
`ClaimSubmissionModal`, `ClaimStatusModal`, `CMS1500Modal`, `CreateClaimDrawer`, `ClaimDetailDrawer`, `DataExportModal`, `RequiredFieldsModal`.

### 2.5 Deep links (effects on mount / `location.search`)
- `?new=1[&appointmentId=&clientId=&invoiceId=]` opens Create Claim seeded with those ids, then replaces the URL with `/claims`.
- `?claim=<id>` opens the detail drawer for that claim, then replaces the URL.
- `?process=`, `?processName=`, `?processId=` pick the insurance workflow and "fix" it.

### 2.6 Create flow result routing
`CreateClaimDrawer.onClaimCreated(claim, autoOpenSubmit)`: refresh list; if "Or submit it yourself" was clicked, open `ClaimSubmissionModal`; otherwise open the new claim in the detail drawer (so the user lands on its pipeline stage).

---

## 3. Data model, statuses, storage

### 3.1 `Claim` (`lib/claimsStore.ts`)

Identity and patient: `id` (`clm-<timestamp>`), `claimNumber` (`CLM-<year>-<4 digits random>`), `patientId`, `patientName`, `patientDob`, `patientGender` ("Male"|"Female"|"Other"), `patientAddress`, `patientPhone`, `insuredId` (member/policy id), `groupNumber?`, `payer` (`ClaimPayer`).

`ClaimPayer`: `id`, `name`, `payerId` (EDI id), `type` ("Commercial"|"Medicare"|"Medicaid"|"Private"), `address?`, `contactPhone?`.

Links: `appointmentId?`, `appointmentTitle?`, `invoiceId?`, `invoiceNumber?`, `scribeSessionId?`, `serviceId?`.

Providers: `renderingProviderName`, `renderingProviderNpi`, `billingProviderName`, `billingProviderNpi`, `billingProviderTaxId?`, `billingProviderAddress?`, `placeOfService` (string like "11 - Office").

Coding: `serviceDate`, `diagnosisCodes: {pointer:"A"|"B"|"C"|"D", code, description}[]`, `lines: {id, serviceDate, cptCode, description, modifier?, diagnosisPointer ("A" or "A, B"), units, chargeAmount}[]`.

Money: `totalCharge`, `amountPaid`, `patientResponsibility?`, `contractualAdjustment?`.

Lifecycle: `status`, `currentStageId?`, `statusLabel?` (stage name shown), `submissionMethod?` ("clearinghouse"|"manual_cms1500"), `clearinghouseTrackingId?`, `clearinghouseBatchId?`, `clearinghouseResponseDate?`, `clearinghouseNotes?`, `rejectionReason?`, `ediControlNumber?`, `createdAt`, `submittedAt?`, `updatedAt`.

Added by us: `region?` ("IN"|"US"), `claimType?` ("Cashless"|"Reimbursement", India), `preauthRef?`, `packageName?`, `raisedAt?`, `teamRequests?`, `claimMessages?`, `claimActivity?`, `claimDocuments?`.

Sub-types:
- `ClaimTeamRequest {id,title,detail,docKind?,status:"open"|"done",createdAt,resolvedAt?,response?}`
- `ClaimMessage {id,from:"clinic"|"team",text,at}`
- `ClaimActivityItem {id,text,at}`
- `ClaimDocument` (tolerant stored form) and `BridgeDoc {id,name,kind,mime,size,dataUrl?,at:number}`
- `DocKind`: card, kyc, prescription, reports, discharge, bill, preauth_form, claim_form, consent, cheque, implant, referral, eob, other.

Not in the main model (exists on rcm-3, see section 16): payerClaimNumber, remittances, payments, denial fields, scrub issues, assignee, priority, timely filing, auth number/status, frequency code, appeal draft, status check, processId, missingData.

### 3.2 `ClaimStatus` (8 values on main)
`Draft`, `Ready to Submit`, `Submitted`, `Accepted`, `Under Review`, `Paid`, `Denied`, `Rejected`.

Badge colours in `getStatusBadge` (defined in the page but not used in the table; the stage bar is shown instead): Paid emerald, Accepted blue, Submitted indigo ("Submitted (837P)"), Ready to Submit amber, Under Review purple, Draft slate, Rejected red.

### 3.3 Default pipeline stages (process `process-insurance-default`, "Insurance and Claims")
Defined in `lib/useProcessStore.ts`; users can edit the workflow, so the page always reads stages from `getStoredProcesses()` (entityType `insurance`) and falls back to this default.

| id | Name | systemCategory | stageCategory | colour |
|---|---|---|---|---|
| ins-1 | Draft & Intake | draft (initial) | in_progress | #64748B |
| ins-2 | Coverage Verified | verified_coverage | in_progress | #06B6D4 |
| ins-3 | Submitted (837P) | submitted | in_progress | #3B82F6 |
| ins-4 | Under Review | in_review | in_progress | #F59E0B |
| ins-5 | Paid & Settled | paid (final) | success | #10B981 |
| ins-6 | Denied | failed (final) | lost | #EF4444 |
| ins-raised | With Claims Team | raised | in_progress | #8B5CF6 |

`ins-raised` ("With Claims Team") is **injected after the first stage** at read time by `withRaisedStage` if the saved process lacks it, so the displayed order is Draft & Intake, With Claims Team, Coverage Verified, Submitted (837P), Under Review, Paid & Settled, Denied. A second default process `process-claim-default` ("Claims Management": Draft, Submitted, In Review, Paid, Denied) exists but the main-branch Claims page does not use it.

### 3.4 Storage keys and events
| Key / event | Content |
|---|---|
| `mantra_claims_v1` | All claims (array). Seeded with 5 demo claims (clm-101..105, statuses Paid, Submitted, Accepted, Ready to Submit, Draft) when absent |
| `claims_<signup_org_id>` | Claims for a "fresh workspace" (`isFreshWorkspace()`); returns `[]` when empty, no seed |
| `mantra_claim_fieldvalues_<claimId>` | Per-claim registry/custom field values from the detail drawer and from the Required Fields modal |
| `mantra_claim_sections_<orgId>` | Layout of overview sections in the detail drawer |
| `mantra_claim_region` | Last chosen region in Create Claim (default "IN") |
| `mantra_appt_insurance_v1` | Per-appointment insurance captured before the visit (`{payerId,policyNo,region,status:"Verifying"|"Verified"}`) |
| `mantra_rcm_ma_url` | URL of RCM.MA (fallback `VITE_RCM_MA_URL`, then `https://rcmma.vercel.app`) |
| `mantra_claims_changed` (window event) | Fired by `saveClaim`/`deleteClaim`, drives list refresh |
| `PROCESS_STORE_EVENT` | Process/stage edits, refreshes the stage bar |

Behaviours of the store: `saveClaim` upserts (new claims are prepended; updates stamp `updatedAt`). If localStorage quota is hit, it retries without `dataUrl` of documents and returns `false` (UI toasts "Storage full in this demo, file name only"). `deleteClaim` exists but is not called by any UI and **[quirk]** always writes to `mantra_claims_v1` even in fresh workspaces. There is no delete/void/archive in the claims UI.

Money format: `claimMoney(claim, n)` = `₹` + `en-IN` grouping for region IN, else `$` with two decimals. The detail drawer, status modal and submission modal hard-code `$` **[quirk]**.

---

## 4. Pipeline (stage bar) and status transitions

### 4.1 Stage bar in the table (`ClaimProgressBar` over `SegmentedStageBar`)
- Segmented bar, one segment per in-progress stage; won/lost final stages are grouped behind an "outcome" popup (choose Won or Lost, then pick the stage; the bar uses `categorizeChevronStage`: `stageCategory`, `stagePosition`, `isFinal`).
- Current stage resolution: `currentStageId` (matched by id or name, case-insensitive), else by `status` matching stage name/id/systemCategory, else first stage.
- Clicking a stage calls `handleStageChange(claim, stage)`.

### 4.2 Stage change flow in the page (`handleStageChange` then `executeStageChange`)
1. Builds merged values: stored `mantra_claim_fieldvalues_<id>` plus `client_name, patient_name, claim_number, service_date, billed_amount, patient_phone, patient_dob, policy_number, group_number, payer_name` from the claim.
2. `getMissingRequiredProcessFields({module:"claim", currentStageName, allFields:getAllFields("claim"), fieldValues})`. Fields in the registry with `required` and a stage list (`requiredStages`, or required at all stages) are checked against the **target** stage name.
3. If anything is missing, `RequiredFieldsModal` opens (title uses client name, "Insurance Process", target stage); the user fills the values; on confirm they are merged into `mantra_claim_fieldvalues_<id>` and the move executes. Cancel leaves the claim where it is.
4. `executeStageChange` maps the stage **name** to a status by keyword, in this order (first match wins):

| Name contains | New status |
|---|---|
| paid | Paid |
| accept, verified | Accepted |
| submit | Submitted |
| review | Under Review |
| ready, pending | Ready to Submit |
| reject, fail, denied | Rejected |
| draft | Draft |
| (none) | status unchanged (e.g. "With Claims Team") |

   It saves `currentStageId`, `statusLabel` = stage name, `status`, `updatedAt`, then toast "Claim moved to <name> ✓".

### 4.3 Stage change in the detail drawer
`ChevronStageRibbon` (interactive chevrons, with the same won/lost handling) calls `handleStageSelect`: ignores the current stage, runs the same required-fields check, then `executeStageSelect`, which calls `moveClaimToStage(id, stageId, stageName)` (a **different** keyword map: paid/settled -> Paid; denied/reject/failed -> **Denied**; submit -> Submitted; draft/intake -> Draft; review/verified -> Ready to Submit **[quirk: "Coverage Verified" becomes Ready to Submit here but Accepted on the page; "denied" becomes Denied here but Rejected on the page]**), appends an activity entry (`stage_update`, "Claim stage updated to ..." / "Moved from ..."), and toasts `Claim moved to "<name>"`.

### 4.4 Transition rules (what is and is not enforced)
- Any stage to any stage is allowed (forward, backward, jump). No guard on final stages, no confirmation, no reason capture.
- Only gate: registry required-fields per target stage.
- Moving to "With Claims Team" via the bar does **not** raise the claim (no `raisedAt`); raise is a separate action.
- Other status writers: `submitClaimElectronically` (Submitted), manual CMS-1500 submit (Submitted), `raiseClaim` (Ready to Submit + `ins-raised`), `applyTeamSync` (from RCM.MA), `teamAdvance` demo buttons, and `handleStatusChange` in the page (defined, unused).
- Status vs stage are two fields that can drift (status is keyword-derived from the stage name; custom stage names that match no keyword leave the old status).

### 4.5 `applyTeamSync` mapping (RCM.MA stage to MA stage/status)
| RCM.MA `stage` | MA stage looked up by | MA status |
|---|---|---|
| new, to_verify, preauth, waiting_clinic, ready_to_submit | if `verified && stage !== "to_verify"`: systemCategory `verified_coverage` (else name contains "verified") ; else the `ins-raised` stage | Accepted if verified, else Ready to Submit |
| with_payer | category `submitted` | Submitted (sets `submittedAt` once) |
| payer_query | category `in_review` | Under Review |
| rejected | category `failed` or `denied` | Rejected |
| settlement, patient_balance, closed | `approved > 0`: category `paid`, else `failed`/`denied` | Paid (sets `amountPaid = approved`) or Rejected |

Also merges asks into `teamRequests` (id-based; `resolved` -> done), adds a team message for each **new** ask (`"<title>. <detail>"`), appends RCM.MA events (not `kind:"clinic"`) to `claimActivity` as ids `rc-<eventId>` sorted newest first, and returns the fresh asks so the bridge can toast "Claims team needs something".

---

## 5. Create Claim drawer (`CreateClaimDrawer.tsx`)

Layout: right-anchored drawer `min(1240px, 95vw)`, backdrop `z-[1000]`. Header: title "New insurance claim" (or "Edit claim <number>" when `claimToEdit`), subtitle "Pick the visit and we fill in the rest. Check it, then raise it to the claims team.", region switch (**India · ₹** / **US · $**, persisted in `mantra_claim_region`, default India; switching resets payer to the first payer of that region), close X.

Body = form column (max-w 3xl, numbered sections) + 360px "Claim" summary rail.

### Section 1: Visit ("Choosing the visit fills in the patient, codes and charges.")
Three selects:
- **Client**: all clients from `useClients()`, option `Name (id|phone)`. Choosing one fills name, id, phone, dob, gender, address if present, and auto-selects the client's first appointment.
- **Visit**: appointments from `appointments_v1` (local or session storage) or 4 built-in demo visits; filtered to the chosen client (falls back to all). Option text `title|serviceName|notes · date`. Choosing a visit: sets patient name/phone/id, `serviceDate` (and all lines' date), looks for an AI Scribe session (by client id, name or appointment id). If found and it has `extractedData`: attaches it (`scribeSessionId`), sets rendering provider from `doctorName`, estimates DOB from patient age (`year - age`-05-10), sets gender, and fills diagnoses: A = `icd10Code` (or a guess: cataract H25.11, bronchitis J20.9, else M17.0) with the short description from `lib/icdCodes`; B = secondary diagnosis guess (hypertension I10, diabetes E11.9, else F41.1). Then auto-links an invoice for the visit (by `inv.appointmentId` or `appt.invoiceId`) which copies its lines (see below); if no invoice, it creates one default line from the service catalogue (`loadServices()` by id or name: CPT = service `cptCode` or "99213", description from `lib/cptCodes`, charge = service price or 120).
- **Invoice**: "No invoice" or invoices of this visit first (prefixed "This visit: ") then other invoices of the client, label `invoiceNumber|id · <amount>`. Choosing one: copies line items into claim lines (see section 7).
- Info line under the selects: purple "AI scribe note attached" and green "N invoice lines copied".

### Section 2: Patient and cover
Grid of 3: **Patient name**, **Date of birth** (date), **Phone**; **Insurer / TPA** (India) or **Insurance carrier** (US) select (India: Star Health, HDFC Ergo, Medi Assist (TPA), ICICI Lombard, Niva Bupa, Care Health, Paramount (TPA), Ayushman Bharat (PM-JAY); US: BCBS 00060, Aetna 60054, UHC 87726, Cigna 62308, Medicare Part B 00400, State Medicaid MCD01, Humana 61101); **Policy / card number** (India, placeholder "e.g. SH-219922") or **Member ID** (US, "e.g. BCBS-9842100"); India: **Claim type** select Cashless / Reimbursement; US: **Group number** (optional); India + Cashless: **Pre-auth reference** ("If the insurer has approved one"). Gender and address are not editable fields in this form (set from the client/scribe; US readiness needs them).

### Section 3: Diagnosis ("ICD-10. Filled from the AI scribe note when there is one.")
Rows of: pointer badge A-D, `ICDCodeInput` (searchable ICD-10 combobox, width 12rem), description text input (auto-filled from `getICDCodeItem(code).shortDescription`, editable), remove button (only when more than one). "Add diagnosis" link (max 4 rows, pointers re-lettered A..D on delete).

### Section 4: "Treatment and charges" (India) / "Services and charges" (US)
India shows an extra **Package / procedure** field ("e.g. Cataract surgery (phaco + IOL)"). Table columns: **Item** (India, free text "Code (optional)") or **CPT code** (US, `CPTCodeInput` searchable), **Description**, **Qty** (number, min 1, int, default 1), **Rate (₹)** / **Charge ($)** (number, right aligned; per-unit rate), delete icon (only when more than one line). Footer: "Add line" and "Total <amount>". Total = sum of `chargeAmount * units`. Picking a CPT auto-fills the description from `lib/cptCodes`. Modifier, diagnosis pointer and per-line date are **not** editable in this drawer (lines default `modifier:""`, `diagnosisPointer:"A"`, `serviceDate` = visit date).

### Section 5: "Doctor and hospital" ("Filled from clinic settings.")
Treating doctor; Hospital (India) / Billing provider (US); India: Hospital registration no. (stored in `billingProviderTaxId`); US: Rendering NPI, Billing NPI (monospace), Place of service select (11 - Office, 02 - Telehealth, 22 - Outpatient Hospital, 12 - Home). Defaults: Dr. Priya Sharma, NPI 1487920194, "MantraCare Health Center LLC", NPI 1932840192, tax id "XX-XXX4912", address "100 Medical Center Way, Suite 400, Chicago, IL 60601", POS "11 - Office" (hard-coded demo clinic settings; the tax id and billing address have no input).

### Section 6: Documents ("What the claims team sends to the insurer with the claim.")
`ClaimDocSlots` (section 11).

### Summary rail
- Big total, patient name ("No patient yet"), "payer · member id".
- "Ready to raise" progress bar `done of total` and the checklist from `claimReadiness` (live from the form): check mark when ok, amber ring and hint when not.
- Footnote: "You can raise with items missing. The claims team will ask you for them, and you'll see it under Needs you."
- Buttons: **Raise to Claims Team** (primary; saves as Ready to Submit then raises), **Save draft** (status Draft), **Cancel**, and for US only a text link "Or submit it yourself (837P / CMS-1500)" (saves as Ready to Submit and opens the Submission modal).

### Validation
There is **no blocking validation**. Blank patient name saves as "Patient", blank member id as `INS-000000` (and the readiness check treats `INS-0+` as not filled), diagnosis rows with empty codes are dropped on save. Raising with missing items is allowed on purpose; the activity says "Raised to the claims team (N items still missing)". New claim defaults: `amountPaid 0`, `status` Draft or Ready to Submit, `region`, `claimType` only for India, `claimDocuments` = uploaded docs. Toast on raise: "Claim raised to the claims team".

### Readiness (`claimReadiness`, `lib/claimRaise.ts`)
US items: Patient demographics (name, DOB, sex, address), Member ID and group number (group required only when payer type is Commercial), Eligibility ready to verify (payer + valid member id), Visit linked (appointmentId), ICD-10 diagnosis codes (at least one), CPT procedure codes and charges (at least one line with CPT and charge > 0), Rendering provider. India items: Patient details (name, DOB), Policy number, Insurer/TPA and eligibility, Visit linked, Diagnosis added, Package/procedure and charges (a line with code or description and charge > 0), Treating doctor, and for Cashless a "Pre-auth reference (insurer approval)". Then the **required** document slots are appended (section 11). Typical totals: US 11 (12 in-patient), India Cashless 15 (16 for surgical services), India Reimbursement 15.

---

## 6. Claim detail drawer (`ClaimDetailDrawer.tsx`)

Right drawer, width 86vw (min 900px, max 1500px), floating dark close tab on the left edge ("Close (Esc)").

### 6.1 Header
Title `"<Patient>_Claim_<serviceDate>"` ("New Insurance Claim" in create mode), subline `#<claimNumber> · Insurance & Claims`. No action buttons in the header on main (no Actions menu; the rcm-3 version had Resubmit as replacement / Void).

### 6.2 Stage ribbon
`ChevronStageRibbon` with the (raised-stage-injected) insurance process stages; current stage resolved by `currentStageId`, then `statusLabel`, then status/systemCategory, then first. Clicking a stage runs the required-fields check then the move (4.3).

### 6.3 Tabs
**Overview**, **Documents**, **CPT & Diagnoses**. On Overview a "Configure Sections" dropdown: Add Registered Fields (`SelectFieldsModal`, only module `claim`), Create Custom Field (`CreateFieldModal`, locked to claim), Add New Section (`AdminSectionDrawer`). Fields get added to the first section; sections persist in `mantra_claim_sections_<orgId>`; custom/registered sections are merged from the field registry.

### 6.4 Overview tab
Left column (switches to 2 columns when the activity panel is collapsed):
1. `ClaimTeamPanel` (not shown in create mode), see 6.5.
2. `DraggableOverviewSections` (mode "claim"): default sections and field keys:
   - **Claim Details**: `claim_number` (Claim ID, required), `service_date` (Date of Service, required), `billed_amount` (Billed Charge Amount, money USD), `claim_type` (list: Professional (CMS-1500 / 837P), Institutional (UB-04 / 837I), Dental (ADA / 837D); value shown "Professional (837P)" for clearinghouse claims or "CMS-1500 Paper"), `place_of_service`.
   - **Patient & Policy Information**: `client_name` (required), `client_email` (synthesised `<patientid>@example.com`), `client_phone`, `patient_dob`, `payer_name` (required), `policy_number` (required), `group_number`.
   - **Billing & Diagnosis (ICD-10 / CPT)**: `diagnosis_codes` (comma list of ICD codes), `procedure_codes` (comma list of CPT codes), `provider_npi` (billing NPI), `prior_auth_number` (stored only in the field-values key), `allowed_amount` (initial value = 85% of billed, **[quirk: fabricated]**), `paid_amount`.
   Field edits are saved per keystroke to `mantra_claim_fieldvalues_<id>`; editing `client_name` or `billed_amount` also updates the in-memory claim, but **there is no Save button for existing claims** (the footer shows only in create mode) **[quirk: `handleSaveExistingChanges` exists but is never wired, so core claim fields edited here do not write back to `mantra_claims_v1`, except via the stage-change merge]**.
3. Right column: **Activity** (`ActivitySidebarShell` with `ActivityTab`, collapsible with a side handle). Data from `activityEngine` (`getActivity` filtered by patient id, claim id, claim number, appointment id; `appendActivity` for new). When the claim has no activity, three baseline entries are fabricated: "Claim <n> prepared for <patient>" (with payer and total), "Real-time 270/271 Eligibility Verified" (system, +3 min), and a stage_update. Stage moves add `stage_update` entries. The activity tab includes the shared comment/note/call features of the ActivityTab component (shared with appointments and invoices).

### 6.5 Claims-team panel (`ClaimTeamPanel.tsx`) (added by us)
- **Not raised yet** (and status is not Paid/Rejected/Submitted/Under Review): card "Not with the claims team yet", `N of M details complete. Raise it and the team takes over; they ask for anything missing.`, button **Raise to Claims Team** (`raiseClaim`, toast "Claim raised to the claims team"). For Paid/Rejected/Submitted/Under Review unraised claims the panel renders nothing.
- **Raised**: 
  - Headline card with tone by state: open requests -> amber "The claims team needs something from you / Answer below and they carry on."; Paid -> emerald "Insurer has paid / <amount> received."; Rejected/Denied -> red "Insurer rejected this claim / The claims team is deciding whether to appeal."; Submitted -> blue "With the insurer"; Under Review -> blue "Insurer is reviewing"; Accepted -> violet "Cover verified / The claims team is preparing to submit."; otherwise violet "With the claims team / They are checking the file. Nothing is needed from you right now." Footer line: `amount · payer · raised <date>`. Button **Open claims team view** / **Claims team view** (green dot when linked) opens or focuses RCM.MA (`window.open(rcmMaUrl(), "rcm-ma")`).
  - One amber card per open request: title, detail, **Upload** button (file picker; creates a `BridgeDoc` of the request's `docKind` or an inferred kind, sends `clinic.responded`, marks request done with `response = filename`, stores document, adds activity "You uploaded <file>") and a link "Mark as done without a file" (response "Done", activity "You replied to a request").
  - Tabs **timeline** (default; the `claimActivity` list, newest first) and **messages** (bubbles: team violet, clinic grey right; input "Message the claims team", Send; sends `clinic.message`, activity "You messaged the claims team"). Right side of tab bar shows `done/total details complete` while readiness is below 100%.
  - **Demo controls** (collapsed link "Show demo controls (stand in for the claims team app)"): "Team asks: Need the insurance card / discharge summary / Diagnosis code missing on the bill" and "Team submits / Insurer reviewing / Insurer pays / Insurer rejects" (`teamAsk`, `teamAdvance`; Pay sets `amountPaid = totalCharge`).

### 6.6 Documents tab
1. `ClaimSentDocs`: card "Sent to the claims team" (or "Claim documents" if not raised) with a document-type select (slot kinds for this claim + Other) and **Add document** (multi file). Each uploaded doc becomes a row with thumbnail chip (opens in new tab if a `dataUrl` exists), kind label, timestamp, "Open" or the note "preview not stored in this demo". Adding to a raised claim re-sends the payload to RCM.MA and adds activity "You sent <name>".
2. `DocumentsTab` (shared generic component, `entityType="claim"`, `claimData`, title "Claim Documents & EDI"): document templates/generation, CMS-1500, EOB templates, using `GenerateDocumentDrawer/Modal`, `pdfGenerator`.

### 6.7 "CPT & Diagnoses" tab
- Four tiles: Total Billed Charge, Allowed Amount (= billed x 0.85, **fake**), Amount Paid by Payer, Patient Responsibility (= max(0, billed x 0.85 - paid), **fake**). All hard-coded `$`.
- "Itemized Service Lines (CMS-1500 Box 24)" table: Date, CPT / HCPCS, Description, Diag Ptr, Units, Charge Amount; empty text "No service lines added yet. Enter procedure codes in Overview or CMS-1500 form." (charge shown per line, not multiplied by units).
- "Primary & Secondary Diagnoses (ICD-10)": cards with pointer badge, code, description.
- "Clearinghouse EDI 837P Electronic Gateway": Submission Method ("Electronic EDI 837P" / "Manual CMS-1500"), Tracking ID ("Pending Transmission"), EDI Control # (falls back to the placeholder 000049219), clearinghouse notes in a green box. `handleSubmitClearinghouse` exists but no button calls it.

### 6.8 Footer
Only in create mode: Save as Draft, Create Claim (status Ready to Submit).

### 6.9 Legacy create mode inside the detail drawer
With `isCreateMode` the drawer can build a claim from the registry fields only: ICD and CPT as comma separated strings (pointer A..D by position, description "ICD-10 Code X", "CPT Procedure X" with the billed amount split evenly), payer name free text with payerId `PAY-001`, type Commercial, `currentStageId` = first (Draft) or second stage (Ready). The page no longer opens this mode (Create Claim uses `CreateClaimDrawer`); it remains reachable only through code.

### 6.10 Required-fields modal
`RequiredFieldsModal` (shared with deals/appointments/invoices) shown on stage moves when registry fields marked required for the target stage are empty. Values saved to `mantra_claim_fieldvalues_<id>`.

---

## 7. Line items, CPT, ICD, diagnosis pointers, providers

- **Lines**: one `ClaimServiceLine` per row. `chargeAmount` is the **rate per unit** (comment says "rate per unit * units" but the create drawer stores the rate); total charge = Σ(`chargeAmount * units`). Seed claims store `chargeAmount` as the line total (units 2 = 160), so seed data and created data are inconsistent **[quirk]**. The CMS-1500 line table shows `chargeAmount` unmultiplied.
- **From an invoice**: each invoice line item becomes a claim line: `cptCode` = matching service's `cptCode` (service matched by name, case-insensitive) else a guess ("90834" if name contains "therapy", "99213" if "consult", else "99214"); description from the CPT catalogue (`lib/cptCodes.getCPTCodeOption`) else item name; `units = quantity`; `chargeAmount = rate || amount || 120`; pointer "A"; modifier blank; `serviceDate` = visit date, invoice issue date or today. Replaces all lines.
- **CPT** input: `components/ui/CPTCodeInput.tsx` (catalogue `lib/cptCodes`, includes ophthalmology codes on main: 92004, 92014, 76519, 92083, plus 99213/99214/99215, 71046, 97110, 90834 and others). **ICD** input: `components/ui/ICDCodeInput.tsx` (`lib/icdCodes`; short descriptions). Codes are free typed when not in the catalogue; description stays editable.
- **Diagnosis pointers**: up to 4 diagnoses lettered A to D. Lines carry `diagnosisPointer` ("A" or "A, B"), shown in the detail tab and CMS-1500 box 24E, but there is no UI on main to change a line's pointer or modifier.
- **Providers**: rendering = treating doctor (name + NPI); billing = clinic (name, NPI, tax id, address). In India mode the NPI inputs are hidden and "tax id" becomes "Hospital registration no.".
- **Place of service**: only 4 options; stored as "<code> - <label>"; `isInPatient` is a regex on `^21|inpatient|in-patient` (so no option in the dropdown triggers it).
- **Payer** is a snapshot object copied into the claim, not a reference.

---

## 8. Submission, clearinghouse, CMS-1500

### 8.1 `ClaimSubmissionModal` (row action "Submit / View Status" for Draft / Ready to Submit)
Header "Submit Claim <number>" with status pill and "Patient: ... Payer: ...". If the claim is already submitted (status in Submitted/Under Review/Accepted/Paid or has a tracking id) it shows a **transmission status screen** instead: "Claim Settled & Reimbursed ($...)" / "Electronic Claim Accepted by Payer" / "Claim Under Clearinghouse Adjudication" / "Electronic Claim Transmitted Successfully", a metadata card (Tracking Number, Batch ID, EDI Control #, Gateway Status "999 Ack Accepted") and buttons View CMS-1500 Copy, Close Status. Otherwise:
- **Pre-flight checklist**: four static green ticks (Active Member ID, Payer ID configured, `N` ICD-10 diagnosis mapped, `N` CPT lines). Not validated; always green.
- **Option 1, Mantra Clearinghouse (Recommended)**: "Transmit Electronic Claim". `submitClaimElectronically` waits 1.2 s then sets status Submitted, `submissionMethod: "clearinghouse"`, tracking `MTR-837P-<6 digits>-OK`, batch `BATCH-<yyyymmdd>-01`, EDI control `0000<5 digits>`, `submittedAt`, `clearinghouseResponseDate`, note "Claim accepted by Mantra Clearinghouse Gateway (EDI 837P ANSI ASC X12). 999 Functional Ack generated." It does **not** change `currentStageId`/`statusLabel`, so the pipeline bar can lag the status **[quirk]**. Errors show a red banner with the message.
- **Option 2, Manual CMS-1500**: "Submit & Print CMS-1500" (marks Submitted, `submissionMethod: "manual_cms1500"`, opens the CMS-1500 modal) and "Preview CMS-1500 only (Don't mark submitted)".

### 8.2 `ClaimStatusModal` (for any other status)
Header "Clearinghouse Status • <number>", status pill; hero banner by status (Paid: "Claim Settled & Paid in Full ($...)" + "Payment remitted via ERA 835 transaction to MantraCare Health Center LLC."; Accepted; Under Review; Rejected: "Claim Rejected by Clearinghouse Gateway" + `rejectionReason` or "Validation check failed: Missing active policy subscriber group alignment."; else Transmitted); gateway detail card (Tracking #, Batch Identifier, EDI Control #, Gateway Ack "999 Ack Accepted") with fallbacks to made-up ids; summary strip (Service Date, Total Billed, Amount Paid); footer "View CMS-1500 Form", "Close Status".

### 8.3 `CMS1500Modal`
Title "CMS-1500 Health Insurance Claim Form", chips "Form 02/12" and claim number, payer with EDI id. Buttons: **Export JSON** (downloads `<claimNumber>_CMS1500.json` of the whole claim object), **Print CMS-1500** (`window.print()`), close. Printable body: carrier box; "Patient and Insured Information (Boxes 1 - 13)": box 1 insurance type (Medicare/Medicaid/Tricare/Champva/Group/FECA/Other), 1a insured id, 2 patient name, 3 DOB and sex, 5 patient address/phone, 4 and 7 insured, 12 and 13 signatures; "Physician or Supplier Information (Boxes 14 - 33)": 21 diagnoses (A to D), 24 service lines table (date, POS, CPT, modifier, diagnosis pointer, charge, units, NPI), 25 tax id, 26 patient account no. (= patient id), 27 accept assignment (always "YES"), 28 total charge, 29 amount paid, 30 balance due (= total - paid - contractual adjustment, floored at 0), 31 physician signature (rendering name, date = service date), 32 service facility (billing name and POS), 33 billing provider (name, address, NPI). When `submissionMethod === "clearinghouse"` and tracking id exists, a green stamp "Mantra Clearinghouse Electronic Gateway ... EDI ACK 999 VALIDATED".

---

## 9. Remittance / payment posting on main

**There is none on the Claims page.** What exists:
- `amountPaid`, `contractualAdjustment`, `patientResponsibility` fields on the claim (seed claim clm-101: charge 405, paid 324, adjustment 81, patient 0).
- Setting Paid by stage move, by RCM.MA sync (`amountPaid = approved`), or demo "Insurer pays" (`amountPaid = totalCharge`); no allowed amount, no adjustment reasons (CARC/RARC), no per-line remit, no check/EFT trace, no ERA record, no denial reasons, no patient responsibility split, no underpayment tracking.
- The status modal's text mentions "ERA 835" only as copy.
- On the invoice side, `RecordPaymentModal` with payment type "Insurance" records an insurance payment as free text (see 13.6) with no claim id link.
- `Claim.rejectionReason` exists but nothing in the UI sets it.

---

## 10. Raise handoff and bridge (added by us)

### 10.1 Raise (`raiseClaim`)
Counts missing readiness items, then saves: `status: "Ready to Submit"`, `currentStageId: "ins-raised"`, `statusLabel: "With Claims Team"`, `raisedAt: now`, activity `"Raised to the claims team (N item(s) still missing)"` or `"Raised to the claims team, all details complete"`; then `sendRaise` (postMessage `claim.raise` with `buildRaisePayload`). If RCM.MA is not open (`!win || win.closed`) the message is silently dropped (returns false) and is replayed when RCM.MA says hello.

### 10.2 Bridge protocol (`lib/mantraBridge.ts`, `ClaimsBridge.tsx`)
All messages are `window.postMessage({app:"mantra-bridge", v:1, ...}, "*")`.
- RCM.MA to MA: `hello` (MA adopts the sender window, replies `{kind:"hello", from:"ma", reply:true}` and resends every raised claim via `sendAllRaised`); `team.sync` (a snapshot `{externalId, stage, verified, approved, asks[], events[]}` applied by `applyTeamSync`, with a toast per new ask: "Claims team needs something", description `<patient>: <ask title>`).
- MA to RCM.MA: `claim.raise` (payload below), `clinic.responded {externalId, requestId, file?, document?, text?}`, `clinic.message {externalId, text}`.
- `buildRaisePayload`: `externalId` (= MA claim id), `claimNumber`, `clinicName` (billing provider name), `country` ("India"|"US"), `claimType` (India only), `patient`, `doctor` (rendering provider), `service` (`packageName || appointmentTitle || first line description || "Consultation"`), `payerName`, `policyNo`, `amount` (= `totalCharge`), `raisedAt` (ms), `has{policy,card,note,bill,preauthForm,claimForm,consent,cheque,implant,referral,eob,codes,discharge,reports,kyc,prescription}` (note = scribe session linked; bill = invoice linked or bill doc; codes = at least one diagnosis and one line), `documents[]` (BridgeDocs with dataUrl when stored), `codes[]` (`{type:"Diagnosis"|"Procedure", code, label}`; procedure code falls back to "Package"), `billLines[]` (`{label, amount = chargeAmount * units}`), `preauthRef`.
- Linking: "Open claims team view" opens `rcmMaUrl()` in window name `rcm-ma`; `isLinked()` = held window not closed (drives the green dot and the "Linked: updates flow both ways" title).
- Documents: images are downscaled to 1200 px JPEG at 0.8 quality; PDFs up to 900 KB keep their data URL; other types/sizes keep name and size only ("preview not stored in this demo"). `saveClaim` strips data URLs if quota is exceeded.

### 10.3 Open requests and "Needs you"
`needsYou(claim)` = any `teamRequests` with `status:"open"`. Used for the Needs you chip, the Overview row, `StatusPill` ("Needs you" amber). Request answering and doc inference: `inferDocKind(title)` regexes map a request title to a `DocKind` (discharge, pre-auth form, claim form, consent/HIPAA/AOB, cheque/bank, implant/IOL, referral/prior auth, EOB, bill/invoice/receipt/superbill, card/insurance, ID/KYC/Aadhaar/PAN/passport, prescription/clinical note, report/scan/lab/OCT, else other).

---

## 11. Documents (slots)

`docProfile({region, claimType, inPatient, serviceText})` is the single source of truth for which documents a claim needs. Each slot: kind, label, hint, required.

**US**: Insurance card front and back (req), Photo ID (req), Signed assignment of benefits and HIPAA consent (req), Signed clinical / encounter note (req; counts as attached when a scribe note is linked), Referral or prior authorization (optional), Primary payer EOB for secondary claims (optional), Supporting reports (optional), Discharge summary (req only for in-patient POS).
**India Cashless**: Health e-card / TPA card, Photo ID (Aadhaar, PAN or passport), Doctor's admission advice or treatment note, Investigation reports (OCT, labs, scans), Pre-auth request form signed and stamped, Implant / IOL invoice and sticker (only when service text matches `surgery|cataract|iol|implant|vitrectomy|lasik`), Discharge summary, Final itemised bill (counts as attached when an invoice is linked in India mode). All required.
**India Reimbursement**: card, ID, Signed claim form, treatment note, reports, discharge summary, Original bills and payment receipts, Cancelled cheque or bank details for payout. All required.

UI: each slot is a card with a Required/Optional pill, a Check when covered (upload or generated), an amber "Missing" pill when required and uncovered, hint text, "Generated from the linked invoice." / "Covered by the attached scribe note.", an **Upload** button (multiple files; kind-specific `accept`), and file chips with remove. A top sentence says either "`N` required document(s) missing: ..." or "All required documents are attached." followed by "You can raise without them. The claims team will ask you for anything missing." Uploads outside the profile appear under "Other documents".

---

## 12. Claim links elsewhere in MA (`ClaimsLinks.tsx`)
- **`AppointmentClaimCard`** (in `AppointmentDetailDrawer`, Insurance card): if a claim exists for the appointment shows `claimNumber · payer · amount`, a `StatusPill` and "Open claim" (`/claims?claim=<id>`). Else lets the front desk **Add insurance** (India payer + policy number, stored in `mantra_appt_insurance_v1` with status "Verifying", a demo "Demo: team verifies" link flips to "Cover verified") and **Create claim** (opens `CreateClaimDrawer` with the appointment, patient name and insurance seeds).
- **`ClaimsOverviewRow`** (Overview page): "Money waiting on insurers" (Σ totalCharge - amountPaid for Submitted/Under Review/Accepted or raised-and-Ready claims; `$` hard-coded) and "Claims needing you" (count, amber when > 0). Both link to `/claims`.
- **`ClientClaimsCard`** (ClientProfile): "Insurance claims" list for claims matching the client name, with "All claims" link and StatusPill.
- **`plainStatus`** (clinic-facing words): Needs you, Settled, Rejected, With insurer (Submitted/Under Review/Accepted), With claims team (raised), Getting ready.

---

## 13. Invoices module

### 13.1 Files
`app/pages/Invoices.tsx`, `app/components/invoices/{CreateInvoiceDrawer, InvoiceDetailDrawer, InvoiceDocumentModal, InvoiceProgressBar, RecordPaymentModal, InvoiceFieldConfigModal, AddDocumentTemplateModal}.tsx`, `app/context/InvoiceContext.tsx`, `lib/invoiceService.ts`, `app/types/invoiceTypes.ts`.

### 13.2 Page anatomy
- Header: "Invoices" (or the fixed process name), subtitle "Manage client billing, view automated call-flow invoices, and collect payments", **How Invoices Works** help button (`HowItWorksModal`).
- **4 stat capsules**: TOTAL INVOICED (Σ total, count "N inv"), OUTSTANDING (Σ total - paid for statuses sent/viewed/partial/overdue, "N due"), PAID THIS MONTH (Σ amountPaid for paid or any amountPaid>0; despite the name it is not filtered by month, "N paid"), OVERDUE COUNT (red when > 0, "Needs action"/"All clear").
- Amber banner "Automated Invoicing is locked ... Build automation" with link `/automation` when `hasInvoiceAutomation()` is false. Creating invoices is blocked until an automation with an invoice-generating step exists (toast + navigate to `/automation`).
- **Top bar**: mode toggle **List / Kanban**; search "Search invoices..." (matches id, client name, appointment title); chips All Invoices / Paid Invoices / Overdue Invoices / Draft Invoices (counts; match on `currentStageId` or `status`); filter field "Invoice ID / Client Name"; **Record Payment** button; Export icon; **Create Invoice** button; workflow gear (`entityType="invoice"`). `clientFilter` state exists without UI.
- **List columns** (all togglable): Invoice ID (button opens detail drawer), Title (`<Client>_Invoice_<issueDate>`), Stage (`InvoiceProgressBar`, interactive; shows an amber "Please build the automation first" pill if no stage matches), Client (button), Amount (`$total`), Balance (0 if paid/void else total - paid), Due Date (red when overdue), Created (`YYYY-MM-DD HH:mm`), Activity (`TableActivityCell`, opens drawer), Responsible ("Automated Flow" when `createdBy === "system"`). 20 rows/page.
- **Row actions**: Add Payment (blocked for paid/void: toast "Invoice is already paid or void"), View Document, Edit (blocked for paid/void: "Paid or Void invoices can't be edited"), Delete / Void (danger).
- **Bulk**: selection state kept, no bulk actions.
- **Kanban**: one 235 px column per stage of the invoice process, header coloured with the stage colour, count badge, subtotal; cards show client (link), kebab (View, Add Payment, Edit, Delete), Amount, Status badge, Due Date, stage bar, Responsible; drag and drop with rules (13.4). Floating left/right scroll buttons.
- Overlays: `InvoiceDetailDrawer`, `CreateInvoiceDrawer`, `InvoiceDocumentModal`, `RecordPaymentModal`, `HowItWorksModal`, `RequiredFieldsModal`.

### 13.3 Data model (`ClientInvoice`)
`id` ("INV-CL-<1050+n>" for appointment/auto invoices, "INV-<6 digits>" for the create drawer path when it builds its own field value), `invoiceNumber?`, `clientId`, `clientName`, `clientEmail?`, `clientPhone?`, `appointmentId?`, `appointmentTitle?`, `processId?`, `currentStageId?`, `statusLabel?`, `status` (draft|sent|viewed|partial|paid|overdue|void), `currency` ("$"), `lineItems[] {id, source:"service"|"manual", serviceId?, description, quantity, unitPrice, discountAmount?, taxPercent?}`, `subtotal`, `discountType?`, `discountValue?`, `discountAmount`, `taxAmount`, `total`, `amountPaid`, `paymentType?` (self_pay|insurance|write_off), `createdAt`, `createdBy` ("system" or user), `dueDate` (default +14 days), `sentAt?`, `sentVia?`, `paidAt?`, `paymentLinkUrl?`, `paymentMode?`, `issueDate?`, `billingAddress?`, `notes?`.
`Payment`: `id`, `invoiceId` ("UNLINKED" for advance), `clientId`, `amount`, `method` (card_on_file|cash|check|external_terminal|payment_link|bank_transfer|credit_balance), `paymentType`, `paymentDate`, `note?`, `receiptNumber?`, `receiptFileName?`, `appliedCreditAmount?`, `isUnlinked?`, `insurancePayer?`, `claimRefNumber?`, `writeOffReason?`, `createdAt`.
Storage: `mantra_invoices_v1` (or `invoices_<signup_org_id>` in fresh workspaces), `mantra_payments_v1`, `mantra_inv_fields_<invoiceId>` (field values from drawers), `mantra_inv_sections_layout` (create drawer sections). Events: `mantra_invoices_changed`, `mantra_invoice_changed`, `mantra_payments_changed`, `AUTOMATION_STORE_EVENT`, `PROCESS_STORE_EVENT`.

### 13.4 Stages and status
Default invoice workflow (`createDefaultStagesForEntity("invoice","inv")`): **Draft** (draft, initial) -> **Payment recorded** (payment_recorded) -> **Paid** (paid, final) -> **Overdue** (overdue); the help text and Kanban code also expect Sent, Viewed, Partially paid and Void categories, so real workspaces usually carry a customised 6-stage process (Draft, Sent, Viewed, Paid, Overdue, Void). Stage categories mapped to status in `invoiceService.moveToStage`: paid, sent, viewed, partially_paid (to `partial`), overdue, void, else draft. Stage moves log to the stage-move log and emit `stage.entered`. Automation rules can drive stage moves on `invoice.created`, `invoice.sent`, `invoice.paid`, `invoice.partially_paid`, `invoice.overdue`, `invoice.voided`.

Moves from the table bar or drawer: required-fields check first (`getMissingRequiredProcessFields` with module `invoice`, merged values `client_name, email, total_amount, notes` plus `mantra_inv_fields_<id>`), then `invoiceService.moveToStage` and toast "Invoice moved to <stage> ✓".

Kanban drop rules: onto Overdue -> blocked ("Overdue status is system-derived from due date and cannot be set manually."); onto Sent -> `sendInvoice(id, "whatsapp")`; onto Paid -> records the remaining balance as a cash payment, note "Settled via Kanban drag-to-Paid"; onto Partially paid -> opens payment modal state for that invoice; onto Void -> `voidInvoice`; any other stage -> required-fields check then `moveToStage`.

Overdue is system-derived: `checkOverdueInvoices` (called from `InvoiceContext` on load) moves any invoice with `dueDate < today` that is not paid/void and not already in the overdue stage to Overdue, logging "Invoice Past Due Date (<date>)" and emitting `invoice.overdue`.

Delete/Void rule (`handleDeleteInvoice`): Draft -> hard delete ("Draft invoice <id> deleted"); anything else -> void ("voided (audit record preserved)").

### 13.5 Create / edit invoice (`CreateInvoiceDrawer`)
Side drawer (`max-w-4xl`), title "Create Standalone Invoice" or "Edit Invoice <id>", subtitle "Enter invoice details, client coordinates, and itemized services". Quick **Select Client** dropdown ("-- Choose Client --", from `useClients`) autofills name/email/phone. Body is `DraggableOverviewSections` with two sections: **Client Detail** (`client_name`, `client_email`, `client_phone`, `invoice_number`, `issue_date`, `due_date`, `payment_mode` default "Bank Transfer") and **Product** (`line_items_summary` table: product name, quantity, unit price, tax rate % default from service or 5). Computed totals (`subtotal`, `tax_amount`, `discount_applied`) are system fields excluded from the form; discount is an amount; total = max(0, subtotal - discount + tax). Footer: Cancel, Save as Draft, **Save & Send Invoice** (sets status `sent`); the two save buttons are disabled with title "Please build the automation first" when creating without automation. Validation: needs a selected client ("Please select a client") and at least one line ("Please add at least one line item"). Create path calls `createInvoiceFromAppointment({id, client..., title}, lineItems, {createdBy:"Admin User", discount..., dueDate, paymentMode})`; edit path calls `updateInvoice`. New invoice: first stage from the process (or the stage targeted by a matching "invoice creation" automation rule), `amountPaid 0`, `paymentLinkUrl https://pay.mantraassist.mock/inv-<n>`, auto-generates an invoice document when an automation has a Generate Document step, emits `invoice.created`, writes an activity entry. Tax in the service layer defaults to 8% when an item has no `taxPercent`.

### 13.6 Detail drawer (`InvoiceDetailDrawer`)
Right drawer 68vw. Header `<Client>_Invoice_<date>`, `#<id> · Billing & Invoicing`. `ChevronStageRibbon` (with Add stage button, amber "Stage not marked — please build the automation first" if no stage). Tabs: **Overview** (draggable registry sections + collapsible Activity sidebar; "Configure Sections" with Add Registered Fields / Create Custom Field / Add New Section; a populate-from-AI-Scribe action that fills line items from the scribe session's billing codes (fee per code or 120, ×1.05) and toasts "Invoice fields populated with AI Scribe clinical data!"), **Documents** (count; `DocumentsTab` scoped to the invoice, templates via `AddDocumentTemplateModal`, invoice documents), **Payments** (count). Payments tab: tiles TOTAL AMOUNT, AMOUNT PAID, BALANCE DUE, CLIENT CREDIT; "Settled & Applied Payments" table (Date, Method & Type, Receipt / Ref, Status "Settled", Amount +$) with **Record Payment** (hidden when paid) and an empty state with "Record First Payment". Other handlers: copy payment link ("Shareable payment link copied to clipboard", `https://pay.mantra-assist.mock/<id>`), send via email/sms/whatsapp, void ("Invoice <id> voided"). `InvoiceFieldConfigModal` configures a field's required-at-stage (draft|sent|viewed|paid|never), always-show, tooltip, visible-to users.

### 13.7 Record Payment modal (the payment-posting flow in MA)
Entry points: top-bar "Record Payment" (no preselected invoice), row/card "Add Payment", detail drawer Payments tab. Features:
1. **Client** picker at top right (locks to the invoice's client when opened from an invoice). Without a client: guidance text "Please choose a client...".
2. **Open invoices of the client** as a checklist with an editable **amount per invoice** (defaults to the balance; disabled until ticked); **Apply available client credit** checkbox (`Apply available client credit ($x)`); overpayment text "Excess overpayment will be automatically credited to client's account balance". If the client has no open invoices: "Record Unlinked / Advance Payment" with an amount, credited to the client's account balance (`addClientCredit`).
3. **Step 2 Payment type**: Self-Pay, **Insurance (Carrier EOB / ERA reimbursement)**, **Write-off (Contractual discount or bad debt adjustment)**.
4. **Self-pay method** radio cards: Cash, Card on File (card selection UI), Check (check number), Bank Transfer (reference), Terminal / POS (auth code); payment date; note; **receipt attachment** (file name only; toast "Receipt attached: <file>").
5. **Insurance fields**: Insurance payer (text, default "Blue Cross Blue Shield"), **Claim / EFT Reference #**, date, note, receipt. Stored as `insurancePayer`, `claimRefNumber`, method forced to `external_terminal`, note `Insurance (<payer>, Ref: <ref>) <note>`. This is the only place an invoice records an insurer payment, and it is **not linked to a Claim record**.
6. **Step 3 Write-off**: reason (Bad Debt / Uncollectible, Administrative Adjustment, Financial Hardship, Timely Filing Limit Exceeded, Charity Care), note, receipt; note text `Write-off [<reason>]: <note>`.
7. Footer buttons: "Send payment link" (WhatsApp; toast "Payment link sent via WhatsApp for N invoice(s)"), and a primary button labelled by type: "Save $x Write-off", "Record insurance payment", or "Record $x Payment" (disabled until a client is selected).
8. Validation toasts: "Please select at least one invoice or switch to Unlinked Advance Payment.", "Please enter an advance payment amount greater than $0.00", "Please enter a payment amount greater than $0.00", "No invoice amounts were entered to process."
9. Posting: per ticked invoice calls context `recordPayment` creating `Payment` rows (and `invoiceService.recordPayment` updates the invoice). `invoiceService.recordPayment`: `amountPaid += amount` (rounded); `isFullyPaid = amountPaid >= total` -> status `paid` + `paidAt` + move to the paid stage; else status `partial` (stage not changed here; stage movement for partial is driven by automation on `invoice.partially_paid`); writes receipt number `REC-<digits>-<2 digits>`, saves the payment, emits `invoice.paid` or `invoice.partially_paid`, adds activity "Payment of $x received for <id>". Toasts: "$x write-off recorded for <client>", "$x insurance payment recorded from <payer>!", or "Payment of $x recorded ($x settled, +$x credited to account)!". A history list of the client's payments is shown at the bottom.

### 13.8 Invoice document (`InvoiceDocumentModal`)
"Client-Facing Official Printable Document": status pill (Paid emerald, Partial amber, Sent blue, Viewed purple, Overdue rose, Void grey, Draft amber), title block "INVOICE", Bill To and invoice info grid (number, issue/due dates, Payment Mode), line items table (dark header), totals (subtotal, discount, tax, Total Amount, paid, balance), and footer "Payment Terms & Instructions ... due within 14 days". Button **Print / Download PDF** (`window.print()`).

---

## 14. Invoice-to-claim link (what exists)
- **Claim side**: `Claim.invoiceId` and `invoiceNumber` are set in Create Claim (Invoice select; auto-match by appointment). Selecting an invoice copies its lines into claim lines (section 7). `claimDocs.slotSatisfied` treats the **bill** document slot as covered (India) when `invoiceId` is set, and `buildRaisePayload.has.bill` is true when an invoice or bill doc exists.
- **Invoice side on main**: nothing. The invoice list, drawer and document have no claim column, no "Create claim" button and no claim reference; `?new=1&invoiceId=` deep link exists on the claims page but no screen in MA links to it. The only claim-ish thing on invoices is the Record Payment "Insurance" type with a free-text claim ref.
- **No reverse sync**: claim Paid does not update the invoice (no insurer-paid / patient-owes split, no `paymentType: "insurance"` payment posted).
- (rcm-3 had both, see 16.)

---

## 15. Export and print
- **Claims export** (`DataExportModal`, title "Export Claims", subtitle "Export 837P and CMS-1500 insurance claims with payer, diagnosis, and billing details"): format cards **Excel (.xlsx)** (styled) or **CSV** (UTF-8 BOM), date range on `serviceDate` ("Service Date"), status filter on `status` ("Claim Status", options Ready to Submit / Submitted / Paid / Draft; matching is on lower-cased status), field picker, filename `insurance_claims_export_<date>.<ext>`, toast "Exported N records successfully as XLSX". Fields: Claim #, Client / Patient, Insurance Payer, Policy #, Service Date, Total Billed (via `claimMoney`), Status, CPT Codes (`;` joined), ICD-10 Diagnoses (`;` joined). Exports **all** claims, not the filtered/selected ones.
- **Invoice export**: same modal, "Export Invoices", date field `createdAt`, status field with Paid/Overdue/Sent/Draft/Partial, fields Invoice Number, Client Name, Client Email, Status, Total Amount, Amount Paid, Balance Due, Due Date, Created Date, Paid Date.
- **Print**: CMS-1500 (`window.print()` of the modal, print CSS removes chrome) and Export JSON; Invoice document Print/Download PDF; `DocumentsTab` generates documents via `lib/pdfGenerator`.

---

## 16. Features present on other rcm branches but missing now

Branches: `rcm`, `rcm-2` (separate `/rcm/*` pages, `rcmStore`, `RcmContext`; per the product plan these cannot be merged), `rcm-3` (builds on main's Claims page; richest and the one the plan says to port deliberately), `rcm-ma-integration` (= main + our additions). `main` has none of the following.

### rcm-3 (Claims page, drawers, libs; `docs/rcm-progress.md` on that branch lists them)
- **Single "Insurance claim" pipeline with 25 stages and phases** (`lib/rcmPipelineR6.ts`): Eligibility phase (Run eligibility, Needs fix, Credentialing issue, Inconclusive, Pending review, Eligible), Prior auth phase (Auth required, Auth submitted, Auth approved, Auth denied, Auth expired, Cleared for visit), Charge capture (Awaiting note, Coding, Ready to bill), Claim phase (Draft, Scrub failed, Ready to submit, Submitted, Rejected, Accepted by payer), Closed/lost (Inactive coverage, Self-pay, Visit cancelled, Closed - not billable). Stages carry an editable `phase` property; eligibility/prior-auth phase records are excluded from claim counts, KPIs and A/R. Earlier (Slice 4) there were 5 separate claim workflows (Eligibility, Prior auth, Charge capture, Claim, Denial & appeal) with a workflow selector.
- **Claims page**: List / **Board** toggle (`ClaimBoard`, board grouped per workflow), top-bar filters for workflow, stage, payer, assignee, from/to date, Claims / **Payers** modes, **Receive ERA** button, mock-data banner, permission gating (`hasPermission` claims add/edit/export, rcmPayments).
- **`CompactPhaseBar`** in the drawer (phases collapse into a bar, click a phase to see stages; visited stages tracked).
- **Claim detail drawer**: 4th tab **Remittance** (`RemittancePanel`: per ERA record with check/trace number, payment date; service-line table Service/CPT, Billed, Allowed, Paid, Patient Resp., Adjustments (CARC + meaning), RARC, Status; totals Allowed/Adjustments); "Actions" menu with **Resubmit as replacement** (frequency code 7) and **Void claim** (frequency code 8) and a frequency badge; amber banner "Missing before this claim can be submitted: ..." from `missingData`; registry section **Revenue cycle** (assignee, priority, timely filing deadline, auth status, denial, appeal, scrub issues).
- **Claim model extras**: `payerClaimNumber`, `payerAssignedProviderId`, `billingLocationId`, `acceptAssignment`, `timelyFilingDays`/`timelyFilingDeadline`, `signatureOnFile`, `releaseOfInformation`, `processId`, `missingData`, `assignee`, `priority` (low/normal/high/urgent), `payments[]`, `remittances[]` (with line adjustments CO/PR/OA/PI + CARC/RARC), `underpaidBy`, `denialCategory/codes/summary/next`, `appealDeadline`, `appealRevision`, `appealDraft` (propose-only), `scrubIssues[]`, `scrubVersion`, `statusCheck`, `submissionCount`, `frequencyCode`, `authNumber/authStatus`, status `Unmapped`.
- **ERA staging and posting** (`lib/eraStore.ts`, `remittanceActions.ts`, `claimRemittanceMigration.ts`): receive (mock) ERA for claims out with the payer; match lines to claims by claim number then tracking id / payer claim number; paid-in-full, partial (60%, PR-2), denied (CO-97); unmatched lines raise `era.unmatched` with a Posting task; fully accounted claims count as paid.
- **Denials** (`lib/denialCodes.ts`): CARC/RARC categorisation (patient_responsibility, contractual, correctable, appealable, timely_filing, coverage, other), next action (appeal, correct and resubmit, bill patient, write off, review), appeal deadline, move to a Denial & appeal workflow, **draft_appeal** (propose-only letter).
- **Claim scrubber** (`ScrubRulesDrawer`, `scrubMigration`, `claimActions.scrubClaim`): condition-block rules over claim, claim line, patient, coverage, payer, rendering provider, appointment, authorization, organisation (operators is empty / not empty / is / is not / is one of / greater / less / contains; derived fields like duplicate claim, future DOS, days past filing; severity error/warning); built-in rule "claim has no service lines"; Scrub failed stage and a Claim fixes task.
- **Submit pipeline** (mock clearinghouse, `performSubmitClaim`): sequence numbers on resubmission, mock 277CA accept/reject with a settings store; **check_claim_status** (mock 276/277) and follow-up task after 30 days; claim events `claim.submitted/rejected/denied/paid`.
- **Eligibility and prior auth** (`lib/eligibility.ts`, `runEligibility.ts`, `priorAuthRulesStore.ts`, `coveragesStore.ts`, `clientInsurance.ts`, appointment Coverage tab/chip, kiosk insurance step): run_eligibility with mock payer, benefits, copay estimate, nightly re-check, Inconclusive -> mock payer call, check_auth_required, request_prior_auth, authorisation decision and renewal; client Insurance tab (primary and secondary coverage); schedule drawer coverage and **Verify now**.
- **Billing setup** (`BillingSetupTab`): billing entity/NPI/POS, **Payers** screen (`PayersView`, `PayerDetailDrawer`: payer name, id, type, phone, enrolment per transaction type, credentialing, prior-auth rules, active), **ClaimDefaultsDrawer**, provider credentials, notification toggles, voice toggle, fee schedule defaults.
- **Create from AI Scribe**: `CreateClaimModal` (searchable scribe sessions with Signed / Codes accepted / Note ready), `performCreateClaim` (dedupe key `claim:{sourceType}:{sourceId}:{workflow}`), "Sign and send to billing" in the scribe drawer, 14 ophthalmology CPTs, claim created at completion or at scribe signing.
- **Invoices**: **Claim column** (claim number + stage, matched by `Claim.invoiceId` or shared appointment) and **Statement column** + `InvoiceStatementDrawer` (insurer paid / adjustments / patient balance, payment link, payment plans, portal balance block), `update_invoice_from_claim`, invoice stages Sent / Reminder 1 / Reminder 2 / Overdue with reminder messages, 45-day balance call, 60-day Overdue task.
- **Overview**: `RcmOverviewRow` (queue counts, KPIs) and **Claims overview** slide (`ClaimsOverview`, `claimsOverviewData`: claims by stage, by workflow, denial rate by month, A/R aging, payer mix, first-pass acceptance by month, eligibility results, task queues; payer and date filters); RCM **report sources** (claims, denials, payments, ar_aging, eligibility).
- **Rules/automation sets** (Sets C, E, E2, M, R: A1..A30) creating tasks (Insurance fixes, Prior auth, Claim fixes, Denials and A/R, Posting, Patient balances), queue saved views, audit entries (module RCM), roles/permissions (`rcmReports`, `rcmPayments`, `claims`, `denials`, `eligibility`).

### rcm / rcm-2 (standalone `/rcm/*` area; do not merge)
Pages: **Revenue Overview**, **Claims Management & Adjudication** (`ClaimsList`: All / Workable / My claims, statuses Draft, Scrubbing, In Adjudication, Rejected, Denied, Paid, Urgent timely-filing <= 30d, defer-with-reason), **Denial Management Board** (CARC/RARC clusters, AI root cause, appeal packages, fault attribution), **Technical Rejections Worklist** (277CA clusters), **Payment Posting & Remittance Queue** (835 ERAs and manual EOB, Pending Review / Confirmed, `PostingActionModal`), **Pre-Visit Eligibility & Benefits** worklist (270/271), **Prior Authorizations & Utilization** (visit allowance counters, expiry warnings <= 14 / 30 d, exhausted), **Patient Balances & A/R Aging** (buckets 0-30 ... 366+, PR sequencing locks, blocked by active appeal), **Encounters & Charge Capture** (documentation lock before billable; Pending Documentation / Ready to Bill / Billed / Reconciled), **Pending Documentation Worklist**, **Insurance Intake Worklist** (rcm-2), **Fee Schedule** (charge master vs Medicare allowed), **Provider Credentialing** and EDI enrolment, **Billing Rules** (NCCI scrub rule engine), **Payer Performance**, **Revenue Analysis**, **Billing Hub**; `ClientInsuranceEditor` (rcm-2); specs `MantraAssist_RCM_Spec.md`, `..._Correction_Spec_v1.1.md`.

---

## 17. What the RCM.MA claims workspace is still missing compared to this module

Compared against `rcm-ma/src` as read (types in `data/types.ts`, `pages/Claims.tsx`, `components/claims/*`, `data/actions.ts`; README status). RCM.MA already covers: queues with SLA, ball-in-court, workbench tabs (Details, Documents, Checklist, Codes & bill, Payer comms, Timeline), 13 manual actions, asks to clinic, bridge, CSV export, configurable sections/custom fields, bulk assign. Concrete gaps versus MA's claims module:

**Page / table**
1. Stage **pipeline bar in the table** like MA's `SegmentedStageBar` (interactive, won/lost outcome popup) and an interactive stage move by clicking a stage; RCM.MA stages are action-driven only. Decide whether the team may jump stages (MA allows any jump).
2. MA columns missing in RCM.MA: **Title** (`<Patient>_Claim_<date>`), **Service Date**, Billed Amount shown in claim currency (RCM.MA shows amount but no service date), **Policy #**. Column customizer (add/remove/reorder) check parity.
3. **Needs you**-style chip from the clinic's view is not needed, but the team needs its inverse: "Waiting on clinic" exists as a queue; keep the MA wording for what the clinic sees (`plainStatus`: Getting ready, Needs you, With claims team, With insurer, Settled, Rejected).
4. Search coverage: MA searches **ICD code/description and CPT code/description** and payer EDI id; RCM.MA search should include them once codes carry real data.
5. **Export modal** parity: MA offers xlsx and csv, date range on service date, status filter, and a field picker; RCM.MA has a single fixed CSV button.
6. Deep links like `?claim=<id>` and `?new=1` and URL-fixed workflow views; RCM.MA has `/claims/:id`.

**Claim data the workbench does not hold** (RCM.MA `ClaimCase` only has patient, doctor, service, payerId, policyNo, amount, codes[{type,code,label}], billLines[{label,amount}])
7. Patient demographics: **DOB, sex, address, phone, patient id**; **group number**; member id vs policy distinction; subscriber/insured fields.
8. **Service lines**: per-line service date, CPT/HCPCS, **modifier**, **diagnosis pointer** (A to D), **units**, rate vs line total, line-level charge; total = Σ rate × units; currently only label + amount.
9. **Diagnosis list** with pointers A to D and descriptions from an ICD catalogue; **CPT catalogue** lookup (descriptions auto-fill).
10. **Billing provider** (name, NPI, tax id / registration no., address), **rendering provider NPI**, **place of service** (11 / 02 / 22 / 12) and the in-patient rule that adds a required discharge summary.
11. **Package / procedure name**, **claim type** is present, but **pre-auth reference** is only `preauth.ref` after the action; MA shows it as a field and as a readiness item for Cashless.
12. Links to **appointment, invoice, scribe session** (and showing the linked invoice lines, "AI scribe note attached"); readiness items "Visit linked" and "Eligibility ready to verify".
13. Financials: **amountPaid, contractualAdjustment, patientResponsibility, allowed amount**; RCM.MA only has `decision.approved` and `patientOwes`.
14. **Clearinghouse / submission record**: submission method (clearinghouse vs manual CMS-1500), tracking id, batch id, EDI control number, response date, notes, rejection reason. RCM.MA has `submission {channel, ref, at}` only.
15. Payer snapshot (EDI payer id, type Commercial/Medicare/Medicaid/Private, address, phone) on the claim.

**Documents / readiness**
16. Readiness item list parity: MA's US and India lists (section 5) include patient demographics, member/group, eligibility readiness, visit linked, diagnosis, lines, provider, pre-auth reference; RCM.MA checklist is stored per case (`checklist` with doc and check items) and was aligned for documents only. Verify the 7 data checks and the doc profile per region/type/in-patient/surgical (implant doc by service text) are identical (`claimDocs.docProfile` is the source of truth; `slotSatisfied` auto-covers bill with invoice in India and prescription with scribe note in US).
17. Document slot UI in MA offers typed upload with accept filters and a "Sent to the claims team" list with kind label and timestamp; RCM.MA has `Documents.tsx`; confirm "Add document" with type selector, open preview, and image downscale/PDF size rule (1200 px, 900 KB).

**Views and artefacts**
18. **CMS-1500 viewer/print** (boxes 1-33) and **Export JSON**; a US-claim "claim pack" preview (the plan says build pack previews the CMS-1500 for US).
19. **Clearinghouse status screen** (999/277CA style) and the Submission modal's two options (electronic 837P vs manual CMS-1500).
20. **CPT & Diagnoses tab** with itemised lines table (Date, CPT/HCPCS, Description, Diag Ptr, Units, Charge), diagnosis cards, and the financial tiles.
21. **Activity feed** like MA's `ActivityTab` (comments/notes/calls, filters, collapsible shutter, export) rather than a flat timeline; MA also fabricates baseline entries, which RCM.MA should not copy.
22. **Required-fields-at-stage modal** (registry fields with `requiredStages`) when moving a claim to a stage; RCM.MA has required custom fields but confirm the gate is applied on every stage move.
23. **Configurable workflow/stages** (gear: edit workflow, add to workspace, automations) and the "fixed workflow" URL mode; RCM.MA stages are a fixed enum.

**Money / post-adjudication (absent from MA main too, present on rcm-3; needed for a real team workspace)**
24. **Remittance / payment posting**: ERA record with trace/check number, payment date, per-line Billed/Allowed/Paid/Patient resp., adjustments with CARC/RARC and group (CO/PR/OA/PI), RARC, status; unmatched ERA lines worklist; underpayment tracking.
25. **Denial handling**: CARC/RARC categories and next action, appeal deadline, appeal draft and revision, denial reason on the claim (MA has `rejectionReason` unused).
26. **Scrubber**: rule list and per-claim scrub issues with severity; Scrub failed stage.
27. **Replacement (freq 7) and void (freq 8)** actions and badge; submission count/sequence; **status check** (276/277) result.
28. **Timely-filing deadline**, **assignee**, **priority** fields on the claim record (RCM.MA has assignee and SLA; no priority or timely-filing).
29. **Eligibility and prior-auth** records beyond a single result: coverage primary/secondary, benefits, copay estimate, authorization number/status/visits, renewal; RCM.MA records a verify decision and `preauth {ref, approved}`.
30. **Invoice split after settlement** (insurer paid / adjustment / patient owes) pushed back to MA, and a **claim reference on invoice payments** (the Record Payment "Insurance" type needs a claim id, not just free text).

**Bridge**
31. MA payload fields RCM.MA ignores or lacks a place for: `preauthRef` (payload sends it; check it is stored), `billLines` with units, `codes` with `Package` fallback, `claimType`, `has.*` map (RCM.MA derives checklist from documents; confirm `has.note`, `has.bill`, `has.codes` flags are honoured), `documents[].dataUrl`. For a sync back to MA, RCM.MA's `team.sync` must also send enough for MA's `applyTeamSync` (needs `stage`, `verified`, `approved`, `asks[]` with `resolved`, `events[]` with `kind`); `settlement` and `patient_balance` both map to Paid in MA, and a zero-approved closed case maps to Rejected, so RCM.MA should send `approved` accurately.

**Known MA behaviours worth fixing rather than copying in RCM.MA** (flagged **[quirk]** above): status/stage drift between the two keyword maps, fabricated allowed amount (85%), fabricated activity entries and fake gateway ids, hard-coded `$`, submit flow not updating the stage, "Submitted & Review" count including Accepted, no Save for edited claim fields, `deleteClaim` ignoring the fresh-workspace key, line `chargeAmount` meaning rate in one place and total in the seeds.
