# MA study 01: Deals / Process pipeline (behaviour spec)

Source: `C:\MantraAssist\MantraAssist` (read-only study). Paths are relative to `src/` unless noted. Line numbers refer to the files as read on 2026-12-09.

Abbreviations: **D** = `app/pages/Deals.tsx` (4176 lines), **PDD** = `app/components/deals/ProcessDetailDrawer.tsx`, **RFM** = `app/components/deals/RequiredFieldsModal.tsx`, **SSB** = `app/components/common/SegmentedStageBar.tsx`, **CSR** = `app/components/common/ChevronStageRibbon.tsx`, **TC** = `app/components/ui/TableComponent.tsx`, **PTB** = `app/components/layout/PageTopBar.tsx`, **PH** = `app/components/layout/PageHeader.tsx`, **PLS** = `lib/processLogsStore.ts`.

## 0. Read this first: what MA's Deals page really is (and is not)

The route `/deals` (sidebar label "Deals/Process", page title "Process") is NOT a classic deals CRM. Three facts drive everything:

1. **Table rows are "process records", not deals.** Row type is `CallLog` (D:46, PLS:8) stored under localStorage `callLogs`. There is exactly one row per (client, process) pair, id `PRC-CL-xxx` (PLS:120-150, 168-243). Rows are **auto-created** from `client.processes[]` the first time `getStoredCallLogs()` runs. There is **no "New deal / New process" button, no create drawer, no import/export button on this page**: D:2067-2167 passes only `leftElement`, search props, `secondaryActions` and `customFilterModalContent` to PageTopBar (no `primaryAction`, `onImport`, `onExport`). The Import drawer (D:3304-3856), `handleExport` (D:1571), `handleImport` (D:1267), `MetricTile/MetricGroup` (D:194-303), the quick-deal state (D:651-659) and the Custom Date Range modal are **dead code**: nothing reachable uses them. Replicate what is reachable.
2. **The Kanban view uses a different data set** (`Deal[]`, localStorage `deals`, D:84-124, 568-611) than the list (`callLogs`). They are cross-synced only by stage-name writes (section 5.1). Kanban cards are drag-only: **clicking a card does nothing** (no onClick, D:2962-2976); card menu Edit/Call are no-ops (D:3007-3017).
3. **The stage lives in the table cell as a tiny segmented bar**, not as a page-level ribbon. There are no stage counts at the top of the page and no page-level Won/Lost collapse. The chevron ribbon exists only inside the drawer. Won/Lost collapsing is a *stage-component* behaviour (SSB in the row, CSR in the drawer): in-progress stages are individual segments, all Won-type and Lost-type stages collapse into ONE final "Won / Lost" segment with a two-step popup.

What creates the "works like MA" feel: instant stage change from the row, the required-fields interception, the drawer (ribbon + autosave sections + activity composer), and live cross-view sync.

## 1. Page anatomy (top to bottom) and every control

Outer wrapper `min-h-screen bg-[#fafafa]`; inner `px-10 sm:px-12 py-7.5 sm:py-8 w-full space-y-7` (D:2024-2025).

### 1.1 Page header (portaled into the global top bar)
- `PageHeader` does NOT render in the page body. It `createPortal`s into DOM node `#topbar-page-header` of the app top bar (PH:36-39; returns null if the node is missing).
- Title `"Process"` (or the process name when the URL has `?process=`/`processName`/`processId`, D:2027). H1 15px bold Outfit. Subtitle `"View and manage process pipeline"` (or `View and manage {name} pipeline`) is shown only as an `InfoTooltip` i-icon (placement bottom) next to the title and as the h1 `title` attr (PH:62-74).
- The `badge` prop ("Pipeline" pill, D:2029-2033) is accepted but ignored by PageHeader (PH:35).
- Right cluster (PH:77-91): `TopBarGlobalSearch`, then children = `HowItWorksButton` labelled **"How Process Works"** (D:2035) opening `HowItWorksModal` (D:4149-4161): title "How Process Works"; summary "Process is your pipeline view. Track every client's journey from first contact to closed deal, across whichever processes your team runs."; bullets "Switch between table and Kanban views" / "Drag clients between stages in Kanban view" / "Filter by process, stage, status, or responsible person" / "Bulk-trigger calls or move multiple clients at once"; guideUrl `/guide/deals`. (Some bullets promise features that do not exist.)

### 1.2 Active client filter banner (conditional, D:2038-2064)
Only when navigated with `location.state {clientId, clientName}` (D:1226-1235). Primary-tint box: filter icon, text `Showing deals for **{name}**`, sub `Click the button to view all deals`, outline button **"Clear Filter"** (X icon). Filter matches `log.clientId === activeClientId` (fallback by name, D:1516-1520).

### 1.3 PageTopBar (D:2067-2540; PTB)
Container `bg-card p-2.5 px-3 border rounded-xl shadow-xs`, flex-wrap, gap 2.5 (PTB:200-205). Left to right:

1. **Left element: Process selector** (D:2071-2123).
   - Normal: pill button `bg-gray-50 border rounded-lg text-xs`, selected process name (truncate 140px) + chevron-down. Click toggles a dropdown (w-60, `rounded-xl shadow-xl`, transparent full-screen click-away layer z-40, menu z-50). Option rows show the name; the selected one is `bg-primary/10 text-primary font-semibold` with a Check icon. Selecting sets `selectedProcessFilter` and closes.
   - **Fixed mode** (URL has `process`, `processName` or `processId`): non-interactive grey badge with the name, `cursor-default`, title `Fixed workflow: {name}` (D:2072-2079). This is how per-process sidebar items open the page.
   - Options = stored processes whose `entityType` is empty or `"client"`, union defaults `["Client Intake","Client Reactivation"]` (D:765-777). **No "All Processes"**; exactly one process is always selected (D:806-815, forced to first if invalid).
   - Default selection: URL param > `sessionStorage.deals_selected_process` > `"Client Intake"` (D:548-559); persisted to sessionStorage on change (D:561-565). URL sync effect D:780-804 (also resolves by `processId`).
2. **Search** (flex-1, min 240px): 36px input, search icon left, placeholder **"Search processes..."**. Matches only `log.client` substring, case-insensitive (D:1513). Focusing/typing opens the advanced-filter popover (PTB:256-258, 302-304). Escape in the input closes it. "✕ Clear all" appears inside the field at the right when text exists (PTB:317-330). No filter chips (`activeFilters` not passed), no results-count line.
3. **Advanced filter popover** (720px wide, absolute below search, `rounded-xl shadow-2xl`, `animate-in fade-in slide-in-from-top-2 150ms`, dim click-away `bg-black/5`), custom content D:2168-2538. **It is a visual mock; none of it filters the table.**
   - Left 224px rail of "saved searches": static buttons **Process in progress** (highlighted), **Test process**, **Closed process**, **MC EAP**, and "+ Save filter". All inert.
   - Right: fields toggled by `visibleFields` (defaults name/responsiblePerson/stageGroup/comment/createdOn on; callType/status/duration/client/phone/email/notes off, D:749-762): **Name** (text "Enter client name"), **Responsible person** (checkbox multi-select of 8 team members, removable chips), **Stage group** (checkbox multi-select of Initial Contact, Contacted, Interested, Call Back Later, Not Interested, Outreach, Reactivated, Lost; default chip "Deal in progress"), **Comment**, **Created on** (select: Any date / Today / Yesterday / Last 7 days / Last 30 days / Custom range; Custom reveals From/To date inputs), optional Call type (All types/Outbound/Inbound), Status (All statuses/Completed/Failed/Pending), Duration (min/max seconds), Client name, Phone, Email, Notes.
   - Links **Add field** (opens "Filter field settings" modal D:2543-2670: "Find field" search, checkboxes in 4 columns under Call / Client / Details, footer "select all", "↻ default", CANCEL, APPLY) and **Restore default fields**; buttons **Reset** (outline) and **Search** (primary, magnifier) which only closes the popover (`// Apply filters here`, D:2530).
4. **Secondary actions** (D:2131-2167):
   - **List / Kanban pill toggle**: wrapper `p-0.5 bg-gray-100 rounded-lg border`; buttons "List" and "Kanban"; active = `bg-white text-blue-600 shadow-2xs font-semibold`. `viewMode` is in-memory only (resets to List on reload).
   - **Gear dropdown** `WorkflowGearDropdown entityType="process"` (icon button, `title="Configure {name} workflow"`). Menu (w-52, rounded-xl, fade/zoom 100ms): **Edit workflow** (navigates `/process?processId=..&processName=..`) and **Add to sidebar** (modal: item name, section select, icon grid; toast `"{label}" added to {section}`) or, if pinned, **Remove from sidebar** (rose; toast `"{label}" removed from sidebar`). `app/components/workflow/WorkflowGearDropdown.tsx:240-365`.
5. Not present on this page although PTB supports them (PTB:610-700): icon view toggles, Filters button, import/export circle buttons, primary "+ New" pill.

### 1.4 Body
List view (default) or Kanban. Sections 2 and 3.

### 1.5 Overlays mounted at page level
CallDetailDrawer (from activity entries of type call), TeamMemberDrawer (z 99999, from the responsible person in the drawer), ProcessDetailDrawer, RequiredFieldsModal, HowItWorksModal, Trigger Calls modal, Cancel Scheduled Calls modal. (NewConsultationDrawer / Import drawer / Custom Date modal are mounted but unreachable.)

## 2. List (table) view

### 2.1 Columns (D:1809-1979) in default order
Two fixed leading columns precede them (TC:470-612): select-all checkbox, and a gear column (column customizer in the header, row action menu in the body).

| # | key / header | Content |
|---|---|---|
| 1 | `id` "Process ID" | Blue mono link `font-mono text-xs font-semibold text-[#1456f0]`, hover underline, `title="Open process details"`. Format `PRC-CL-###` (clientId match `CL-\d+`; `CALL-n` becomes `PRC-n`; D:1813-1820). Click (stopPropagation) opens the drawer, Overview. |
| 2 | `title` "Title" | `{client}_Process_{date}` e.g. `Sarah Johnson_Process_2026-10-12 10:15` (D:1843-1856), Outfit 12px medium. |
| 3 | `currentStage` "Stage" | `SegmentedStageBar` (4.1). Segment click calls `handleUpdateLogStage` (5.1). Bar stops propagation so the row does not open. |
| 4 | `client` "Client" | Bold `#1A73E8` link, hover underline, title "Click to view Client Profile", navigates `/clients/{clientId}`. |
| 5 | `date` "Created" | Raw `log.date` (`YYYY-MM-DD HH:mm`), slate-500 12px. (Actually "last stage change": `updateProcessCallLogStage` rewrites it, PLS:312.) |
| 6 | `activity` "Activity" | `TableActivityCell` (below). |
| 7 | `responsible` "Responsible" | Client's `responsible` or "Unassigned" (D:1916-1919). |
| 8 | `alert` "Alert" | Missing-required-fields badge (below). |

**Activity cell** (`app/components/activity/TableActivityCell.tsx`): reads `getActivity(clientId, processName)` and live-subscribes. No entries: blue link with plus icon **"Add activity"**. Else one line (min 300 / max 420px): `dd.mm.yyyy HH:mm` (blue, dashed underline, tabular-nums, click opens drawer) + summary (reminder note / note title / `details.primary` / type with underscores replaced; truncates) + `for {assignee}` (blue name, `+N` when several). Click opens the drawer.

**Alert cell**: missing required fields for the row's *current* stage (5.2). None: grey "—". Else red pill button `bg-red-50 border-red-200 text-red-600 text-xs font-semibold` with AlertTriangle + count, title `Click to fill {n} missing required field(s)`. Click opens RequiredFieldsModal with `targetStageName = current stage`; on confirm saves values WITHOUT moving stage; toast `Required fields updated successfully ✓` (D:1949-1968).

### 2.2 Row, selection, row click
- Row `h-[32px]`, `border-b border-border/60`, hover `#F1F5F9`, selected `#E8F0FE`, `cursor-pointer` (TC:688-693). Cells `px-3.5 py-1 text-xs whitespace-nowrap`. Auto alignment: "status" centered; headers/keys containing amount/price/total/balance/cost/fee/rate right-aligned; else left (TC:354-380).
- **Row click** opens the drawer on Overview (D:2684-2689). Checkbox and action cells stop propagation.
- Selection = Set of row ids lifted to the page (D:1204, 2679-2680). Header checkbox selects/deselects the **current page only**, with indeterminate state (TC:187-198). Selection persists across pages and filter changes.
- Banner above the table when >=1 selected: `bg-[#E8F0FE]`, text **`{n} row(s) selected`** (singular "row" for 1), underlined **"Clear selection"**, bulk buttons on the right (TC:385-421).

### 2.3 Bulk actions (D:2009-2021)
1. **Trigger Calls** (Play, emerald): modal "Trigger Calls" (D:3096-3189): `You are about to trigger calls for {n} item(s)`; radio cards **Start Immediately** ("Calls will be triggered right away") and **Schedule for Later** ("Choose a specific date and time", reveals Date + Time inputs); Cancel / **Confirm** (disabled while scheduled and date or time empty). Confirm only toasts (`{n} call(s) triggered successfully` / `{n} call(s) scheduled for {date} at {time}`), clears selection, resets modal. No data change.
2. **Cancel Scheduled Calls** (StopCircle, red `isDanger`): listed only if any selected row has `hasScheduledCall` (D:1505-1508, 2015). Modal "Cancel Scheduled Calls": `You are about to cancel {n} scheduled call(s)`, red box "Warning / This action cannot be undone", Cancel / Confirm (destructive). Confirm sets `hasScheduledCall=false` on selected logs (page state only), toast `{n} scheduled call(s) cancelled successfully`, clears selection.
No bulk move-stage, assign or delete (the help text claims otherwise).

### 2.4 Row action menu (D:1981-2007; TC:711-760, 897-946)
Hamburger (Menu icon) opens a portaled menu (`fixed`, z-1050, rounded-xl, min-w 190, `animate-in fade-in zoom-in-95 100ms`), flips upward when it would overflow, left clamped to `innerWidth-220`; closes on window click, scroll, resize, Escape. Items: **View** (Eye; opens drawer), **Edit** (Pencil; `toast.info("Edit coming soon")`), **Delete** (Trash, red; `toast.error("Delete coming soon")`).

### 2.5 Column customizer (TC:488-612)
Gear in the header (title "Customize Columns (Add / Remove / Reorder)"). Popover `w-64`, square corners: header "Customize Columns / Toggle visibility and reorder" + X; list of all data columns each with checkbox and up/down chevrons (disabled at ends); unchecking the last visible column blocked with `toast.error("At least one column must be visible")`; footer **Reset** (underlined, rotate icon; resets order + default visibility, but keys by `c.id` so for `key`-only columns visibility resets to undefined, a latent bug) and **Done** (dark). Outside click / Esc closes.
**Not persisted**: state is component-local and D re-creates the `columns` array each render, so the sync effect (TC:105-115) re-initialises order on every parent render. Persisting is an improvement, not parity.

### 2.6 Sorting, filter model, saved views, pagination
- **Sorting: none** (static headers, no arrows). Order = store order (new logs unshifted on top).
- **Applied filters** (D:1511-1528), AND: client-name substring search; client filter from navigation; selected process equality. No operators, no working multi-select, no date range.
- **Saved views: none** (static labels). Per-section layouts exist only inside the drawer (4.4).
- **Pagination** is internal to TC (TC:172-180, 819-896); the page's own `currentPage/rowsPerPage/totalRecords = 5380` (D:911-914, 1531-1534) is unused mock. Footer: `Rows per page:` select [20, 50, 100] default 20; `Showing {a}–{b} of {total}`; tooltips "First Page / Previous Page / Next Page / Last Page" on double/single chevrons; `Page {n} of {N}`; page resets to 1 when page size changes; current page clamps when data shrinks.
- **Horizontal scroll helpers**: 18x36px translucent edge chevrons appear only when the table overflows; hover starts eased continuous scroll (140 to 340 px/s over a 180ms ramp), click does a 240ms cubic-ease 240px step (TC:236-352, 426-460).

### 2.7 Empty / loading / error
- Empty: one centered row `py-12 text-xs text-gray-500`: **"No deals or processes found matching your filters."** (D:2683). No illustration or CTA.
- Loading (`isLoading`, unused by D): `animate-spin` ring + "Loading...". Storage reads are synchronous so there is no skeleton.
- Errors: none surfaced; reads are try/catch returning `[]` or seeds.

## 3. Kanban view (D:2693-3093)

- Container `bg-card rounded-xl border shadow-sm p-4 relative`; clicking its background closes an open card menu.
- **Columns = stages of the selected process** from `stagePipeline` filtered by `category === selectedProcessFilter` (D:2787-2790). `stagePipeline` = stored client-entity processes' stages, with fallback seed for "Client Intake" (Initial Contact, Contacted, Interested, Not Interested, Call Back Later) and "Client Reactivation" (Outreach, Contacted, Reactivated, Call Back Later, Lost) (D:951-985). Colour fallback `CHEVRON_PALETTE` cycling by index: #3B82F6, #06B6D4, #10B981, #EF4444, #F59E0B, #8B5CF6, #EC4899, #2563EB. **No Won/Lost collapse**: each stage is its own column.
- **Column**: width 245px fixed, `rounded-lg`, transparent 1px border that becomes **dashed `#1A73E8`** on dragover and reverts on leave/drop. Header: bg `#1C2B4A`, `border-top: 3px solid {stage colour}`, 8px colour dot, stage name (white bold 14px, truncate), count pill in the stage colour (min-width 20px), 10px subtitle = process name (`#94A3B8`). Body: `#F8FAFC`, `p-3`, max-height 560px own vertical scroll, cards `space-y-3`. **No per-column totals rendered** (computed, unused), no quick-add form, no empty-column placeholder.
- **Horizontal scroll**: hidden scrollbar; two 40x112px glass half-pill arrows (`rgba(255,255,255,.5)` + `backdrop-blur(8px)`, outer corners flat) pinned at vertical centre. Dimmed to 0.2 opacity and non-interactive when nothing to scroll; hover brightens (`.65` white), adds shadow, scales chevron 1.1, and starts accelerating rAF scroll (+0.15 px/frame velocity up to 3) until leave/edge (D:1368-1424, 2700-2773). Arrow state recomputed on scroll, resize and filter change (D:1542-1568).
- **Card** (D:2956-3084): white, radius 8, padding 12, border `#E2E8F0`, `cursor-move`, `hover:shadow-md`; while dragged: shadow `0 8px 24px rgba(0,0,0,.15)` and **`rotate(2deg)`**. Content: client name (bold 13px blue link to `/clients/{id}`, stopPropagation) + kebab (appears only on card hover: `opacity-0 group-hover:opacity-100`); label/value rows **Process**, **Status** (pill: In Progress `#EFF6FF`/`#2563EB`, Won `#DCFCE7`/`#16A34A`, Lost `#FEE2E2`/`#DC2626`), **Created** (`MMM D`), **Activity** (static italic "No activities"); footer with top divider: **Responsible** (first name only). Kebab menu (min 130px): **Edit** (no-op), **Call** (closes), **Delete** (red; removes from `deals`; toast `Deal deleted`).
- **Drag and drop** = native HTML5 (`draggable`, `onDragStart` sets `draggedDealId`, `onDragEnd` clears). Drop on a column (D:2809-2927):
  1. `procName = stage.category`, `stageClean = stage.label`, client id by name (fallback `CL-001`), matching log by (client name, process).
  2. Run the **same required-fields check** for the target stage. If missing: open RequiredFieldsModal; on confirm move + toast `Deal moved to {Process}: {Stage} with required fields saved ✓`.
  3. Else move immediately: deal `stage = "{Process}: {Stage}"`, `updateProcessCallLogStage`, update `clients[].stage/processes`, update matching log, `triggerStageMoveAutomation`, toast `Deal moved to {Process}: {Stage} ✓`.
  - Dropping on the same stage is not guarded (re-logs a move). No ordering within a column, no drop indicator between cards, no edge auto-scroll during drag. A drop does NOT change deal `status` (In Progress/Won/Lost).

## 4. Stage components and the drawer

### 4.1 `SegmentedStageBar` (table cell; SSB:25-556)
- Segments `18px x 8px`, square, `-space-x-px`, centered. Active = stage colour + `1.5px solid #0F172A` border, opacity 1; completed (index < active, or all in-progress when a Won outcome is active) = stage colour, 0.9; future = `#E2E8F0` with `#CBD5E1` border. `transition: all .2s`. Hover raises z-index and shows a tooltip above (bg `#1A2B4A`, white 12px Outfit, colour dot + name + `(Current)` blue-300 / `(Completed)` emerald-300).
- Categorisation `categorizeChevronStage` (CSR:53-133), in order: explicit `stageCategory` (success/lost); `systemCategory` (won set: completed, paid, closed_won, won, settled, success; lost set: cancelled, canceled, void, overdue, denied, failed, rescheduled, reschedule, no_show, noshow, no show, closed_lost, lost, abandoned); name heuristics (lost if contains "closed lost", "lost", "denied", "void", "cancel", "abandon", "no show", "no-show", "not interested", "not_interested", "reschedule"; won if contains "closed won" / equals "won", "completed", "paid", "interested" / contains "payment done", "paid & settled", "qualified"); final flag (red-ish colour => lost, green-ish => won, else last stage won and other finals lost); else in-progress.
- **No outcome stages**: all stages render as segments. **With outcomes**: in-progress segments + ONE trailing "Won / Lost" segment (grey until an outcome stage is active, then its colour with the dark border). Hover text `Won / Lost (Click to set outcome)` or `{stage} (Won|Lost)`.
- Click an in-progress segment: `onStageSelect(stage)` immediately (no confirm). Click the outcome segment: a **portaled popup** (w-270, z 99999, `animate-in fade-in zoom-in-95 150ms`, below or above depending on space, clamped to viewport, re-positions on scroll/resize, closes on outside mousedown or Esc):
  - Step 1 "Select Outcome / Was this Won or Lost?" with close X and two cards: **Won** (trophy, emerald, `{n} stage(s) available`, "Current" chip when active) and **Lost** (x-circle, rose, same), each with a chevron that nudges right on hover.
  - Step 2: back arrow + "Won Stages" / "Lost Stages" + close; list rows with colour dot, name, check and ring on the current one; empty "No Won stages configured" / "No Lost stages configured". Picking calls `onStageSelect` and closes.
- Matching: by id then case-insensitive name; `"Process: Stage"` is split on the colon (SSB:63-65).

### 4.2 `ChevronStageRibbon` (drawer; CSR:135-721)
- Full-width chevron row (`clip-path` polygon, 14px point, -14px overlap, 40px high, each `flex-1`); first has flat left edge + `rounded-l-md`. Content: 14px icon slot (GripVertical pending/active, white Check when completed), centered bold 12px Outfit name (truncate), white SVG arrow divider on the right edge.
- States: **active** = stage colour, `ring-2 ring-blue-500/80`, `brightness-105`, `shadow-md`, `scale-[1.01]`, z-20; **completed** = stage colour, 90% opacity, check icon; **pending** = `#E2E8F0`, slate text, hover `bg-slate-300/80`. Title `Stage: {name} (Active|Completed)`.
- Last block = "Won / Lost" outcome chevron (min 130px, flat right edge, sparkles icon -> check/X when set, rotating chevron-down). Same two-step popup (w-280). Local optimistic `selectedOutcomeStage` updates instantly.
- Empty: dashed box "No stages defined for this process" (+ "Add Stage" when `showAddButton && onAddStage`; PDD passes `showAddButton` but no `onAddStage`, so no + button shows).

### 4.3 ProcessDetailDrawer shell (PDD)
- Backdrop `bg-slate-900/40 backdrop-blur-xs` z 500, click closes. Panel z 501, right-docked, `100vh`, width `68vw` (min 780, max 1150), bg `#F8FAFC`, **slide-in `translateX(100%) -> 0`, 280ms, `cubic-bezier(.16,1,.3,1)`** (PDD:1077, 1093-1097). A floating dark close tab (`#1E293B`, 40x40, `rounded-l-full`, X, title "Close (Esc)") hangs off the left outside edge at top-4 (PDD:1083-1091). Esc closes via the page (D:1238-1247): TeamMemberDrawer first, then drawer. Panel pointer-events are disabled while TeamMemberDrawer is open.
- Header (PDD:1114-1126): H1 17px bold = `log.title || dealName || "{client}_{process}"`; sub `{Process} · #{log.id}` slate-400. No status badge, no action buttons, no Save button.
- Ribbon strip (PDD:1129-1142): `ChevronStageRibbon` of the process's stages (stored process; else `getStagesForProcess`; else generic "New / Can't Contact / Follow-up Later / Interested / Close Deal").
- Tab bar (PDD:1145-1182): **Overview**, **History**, **Documents** (+ `({n})` from client documents). Active `#1456f0` semibold + 2px blue underline; inactive slate-400, hover slate-700. (The "activity" tab value exists in types but renders nothing; activity is the Overview side panel.)
- Content `flex-1 overflow-y-auto`.

### 4.4 Overview tab
Two columns (stacked below `lg`):
- **Left**: `DraggableOverviewSections` (mode "process"; `app/components/profile/DraggableOverviewSections.tsx`). Default sections **Contact Details** (`client_name, contact_type, phone, email, source`) and **Process Information** (`responsible, created_at`), plus registry custom sections/fields scoped to the process (custom visible keys appended to Process Information, PDD:289-332). Per-section: drag handle (toast "Sections reordered"), rename (Enter saves, Esc cancels; "Section renamed"), "Customize layout & fields" (columns, field widths, required keys, hidden keys; "Layout saved successfully" / "Layout reset to default"), delete (`Section "x" deleted`), draggable fields ("Field reordered"), per-field remove ("Field removed from section"), per-field cog (rotates 45deg on hover): marked as required + per-stage picker, AI Scribe autofill, visibility (All Users / By Department / By User), hide field. Bottom right: **ChooseLayoutControl** (current layout name + up-chevron; popup "Choose Layouts" with "Standard Layout", org/user layouts; create flow with audience "Only for Me / Organization / Choose Users"; editing mode swaps to **Cancel** and **Save Layout**; toasts "Edit sections & fields, then click Save Layout when ready", `Saved layout "{name}"`, `Applied "{name}"`, `Switched to "Standard Layout"`) and **+ Add Section** (grey text, no pill, per DESIGN.md section 5). 1 column normally, 2 when Activity is collapsed.
- Field rendering: label 11px uppercase semibold slate-600; red `*` when required; **missing-required highlight** = amber tint + amber border + "Required" chip (driven by `highlightRequiredKeys = missingFieldKeys` for the CURRENT stage); `fx` badge for formula fields; info tooltip; copy buttons on email/phone (`{label} copied to clipboard`); client name is a link that closes the drawer and routes to `/clients/{id}`; responsible shows avatar and opens TeamMemberDrawer; Processes field supports add/remove (`{proc} added`); half/full widths by type.
- **Edit/save model = inline autosave. No Save button, no dirty state, no unsaved-changes prompt.** Inputs call `setVal` on every change -> `handleFieldChangeInternal` (PDD:585-594) -> local state + `updateProcessCallLogFields(clientId, process, {key:value})` (writes `callLogs`, broadcasts) + parent `onFieldSave` (adds to `editedValues`, writes `callLogs`, toast **"Saved ✓"** 2000ms, D:4072-4092) + `ma_record_data_changed` event. Per-keystroke firing causes a toast storm; the sibling should commit on blur/debounce but keep the "Saved ✓" cue.
- **Right (58% width, animated)**: `ActivitySidebarShell`. Expanded: width/opacity/x animation 350ms `[.22,1,.36,1]`; two round 28px buttons straddle its left border (collapse chevron, settings cog; hover scale 1.05, active .95). Collapsed: 24x32 edge tab "Expand Activity" + 24x28 cog tab, sticky `top-6`; left column gains two-column layout (`motion layout`). Modal "Configure Collapsible View": **Lock collapsible view** ("Prevent expanding or collapsing the activity panel"; arrows disabled, lock icon) and **Set as default collapsed** ("Always start with the activity panel collapsed when opening a detail view"); Cancel / **Save Settings** (toast "Collapsible view settings saved"); key `ma_activity_collapsible_config`.
- **Activity card** = `ActivityTab` (`activity/ActivityTab.tsx`). Top: horizontally scrollable pills (hover-edge auto-scroll + chevrons) **Activity, Comment, WhatsApp, Call, SMS, Email, Appointment, Note, Scribe** (active = `#1F2937` white pill; Note opens SessionNoteEditorDrawer; Scribe opens NewConsultationDrawer; others switch the composer). Composers:
  - **Activity** ("ADD ACTIVITY", bell): "Select team member" pill (assignee picker, User/Department modes; choosing a department also creates one Task per member), mention textarea (`Things to do for {client}...`, `@` mentions), date-time popover (defaults today + default time), **Save Activity**. Validation toasts: "Please enter activity notes", "Please select a date", "Please select a time", "Couldn't save this activity — client context missing". Success: `Activity scheduled for {names}` / `Activity added successfully` / `Activity & {n} tasks created for {dept}`; form resets.
  - **Comment** ("ADD COMMENT / NOTE"): `Add an internal comment or note for {client}...`; "Please enter a comment or note"; "Comment added successfully".
  - **WhatsApp** (template send, attach, settings, campaign enrol; `Template "{name}" sent to {client}`, `WhatsApp message sent to {client}`, `Attached {file}`, `Client {name} enrolled in Intake Onboarding Campaign`), **Call** (`Outbound call initiated to {client}`), **SMS** (`SMS sent to {client}`), **Email** (subject + body; `Email sent to {email}`), **Appointment** ("Book Appointment" card, "Create New Appointment" opens ScheduleAppointmentDrawer).
  - **Timeline**: reverse-chronological cards with a vertical connector, WhatsApp/SMS threads grouped with a conversation drawer, status chip colours (Completed/Done/Success/Confirmed/Read/Opened green `#DCFCE7/#16A34A`; Delivered `#DBF8FF/#0891B2`; Scheduled `#DBEAFE/#2563EB`; Pending/Partial/No Answer/Voicemail amber `#FEF3C7/#D97706`; Overdue/Failed/Bounced red `#FEE2E2/#DC2626`; Cancelled `#F1F5F9/#64748B`; No Show `#FFF7ED/#C2410C`; ActivityTab:174-193), per-type actions (Reply, Call Again, Schedule Follow-Up Call, Reschedule, Cancel Appointment, Resend Form, Mark as Done, Fill with AI, View Scribe). Reminder cards have a comment thread with `@` mentions (toasts "Reminder marked as done" / "Reminder reopened", "Comment added to reminder", "Please enter a comment"). Empty: italic centered **"No activity yet for this process"**.
  - Entry click routing from the host (D:3970-4026): call -> CallDetailDrawer; whatsapp/sms/email -> `/chats` with state; process_entry/stage_update/process_completed/field_update -> History tab; appointment_booked -> `/appointments`; webhook_trigger -> toast `Webhook fired: {step}`.
- When a process has no real activity the page injects 7 **mock timeline entries** (D:3866-3969). Do not copy fake data; seed realistic demo data instead.

### 4.5 History tab
Search input "Search audit trail & history logs..." (unwired), **Filter** button (toggles popup state; blue dot when active; popup not rendered), then a `TableComponent` (10 rows/page, no selection, customizer on): **Date & Time**, **User / Actor** (initial avatar), **Event Type** (pill: Stage changed blue, Activity created green, View grey), **Description**; empty "No history records found". Data is a hard-coded 5-row mock (PDD:964-985).

### 4.6 Documents tab
`DocumentsTab` (client documents from `lib/clientDocumentsStore`) inside a `rounded-xl border p-5` white card; count in the tab label.

### 4.7 Moving stage from the drawer (PDD:866-891)
1. Click a ribbon chevron (or an outcome stage in the popup).
2. Compute missing required fields for the TARGET stage.
3. If any: open RequiredFieldsModal (z 1000, with `targetStageIdx`); nothing changes until "Save & Move Stage".
4. Else: `updateProcessCallLogStage`, `runStageAutomation` (stage-move log + activity), parent `onStageChange` (toast `Stage updated to {stage} ✓`, updates log/deals/clients, runs `triggerStageMoveAutomation`).
No confirm for forward/backward/outcome moves. Clicking the already-active stage is not guarded (logs again). Ribbon updates immediately (optimistic).

### 4.8 Unsaved-changes handling
None. No draft/dirty concept; backdrop click and Esc close immediately. Only pending flows: RequiredFieldsModal (cancel discards) and layout edit mode (Cancel restores a snapshot).

### 4.9 Process handoff
`handleExecuteHandoff` (PDD:765-783) updates the stage in the target process, appends activity `Transferred across partition to {proc}`, toast `Contact transferred to "{proc}: {stage}" ✓`, closes the drawer. No rendered UI calls it.

## 5. Behaviour behind the controls

### 5.1 `handleUpdateLogStage(log, stageName)` (D:1710-1807), the canonical stage move
1. `currentValues` = placeholder phone/email + client record + log (log wins).
2. Load process-field definitions for org/process and compute missing required fields for the **target** stage.
3. Missing > 0: set `requiredFieldsModalState` and stop. On confirm: merge filled values into the log, set `currentStage`, do step 4, toast **`Stage moved to {Stage} with required fields saved ✓`**.
4. Else: update `callLogs` state + `saveCallLogs` (broadcast) + `updateProcessCallLogStage` (rewrites log `date`; writes `clients[].processStagesMap[process]`, `stage`, `lastUpdatedProcess`; writes `deals[].stage = "{process}: {stage}"`; dispatches `clientsStore_updated`, `deals_updated`, `patient_portal_client_changed`; PLS:300-396) + `clients[].stage/processes` + `deals` by client name + the open drawer log + `triggerStageMoveAutomation` (5.4). Toast **`Stage moved to {Stage} ✓`**.

### 5.2 Required-field logic (`lib/processFieldValidation.ts`)
- Field applies when `module === "process"` and scoped to the process (`processIds` empty/"all"/matches id or name).
- Required for a stage if `field.required` and (`requiredStages` empty, or contains "all", or contains the target stage, case-insensitive). Evaluated on the TARGET stage for moves, on the CURRENT stage for the Alert column and drawer highlight.
- Empty = undefined/null, string trimming to "", "—" or "-", empty array, empty object. Section-level required was removed; per field only.

### 5.3 `RequiredFieldsModal` (RFM)
Centered `max-w-lg`, `max-h-[90vh]`, `rounded-2xl`; backdrop `bg-slate-900/60 backdrop-blur-xs`; enter animation fade 200ms + zoom-in-95 200ms; z default 9999 (1000 in drawer). Esc and backdrop click close. Header: amber gradient, 40px amber icon square (AlertCircle), title **"Required Fields Needed"**, amber chip **`{n} field(s) required`**, sentence "To move **{client}** to stage `[{stage}]` in {process}, please complete the required fields below." Body, one control per missing field with label + red `*` + info icon (tooltip): select-like (`select, list_select, list, multiselect`) -> `<select>` with "Select an option..."; `yes_no` -> two buttons Yes (emerald) / No (rose) with check; `textarea/richtext` -> 3-row textarea; `date/date_time` -> date input + calendar icon; `money` -> number (step any) + $ icon, placeholder "0.00"; `number` ("Enter number..."); `email` ("example@email.com"); `tel` ("+1 (555) 000-0000"); default text (`Enter {label}...`). Submit validates every field; error `{label} is required.` in red under the field with red ring; typing clears that error. Footer **Cancel** (ghost) and **Save & Move Stage →** (blue-600 with blue shadow). The caller then saves values and moves the stage.

### 5.4 Stage-move side effects (`triggerStageMoveAutomation`, D:1108-1166)
`logStageMove` (lib/useAutomationStore:554-597) prepends a `StageMove` (`id sm-{ts}-{rand}`, orgId, recordType from process entityType, recordId = clientId, from/to stage id+name, process id/name, `cause {type:"manual", ruleName:"Stage changed to {x} from /deals"}`, `at` ISO) to `mantra_stage_moves_log_v1` (newest 500), fires `STAGE_MOVES_STORE_EVENT`, and emits eventBus `stage.entered`, `{recordType}.entered_stage`, `stage.exited` (these run the target stage's on-entry automations). `appendActivity({type:"stage_change", fromStage, toStage, createdBy:"user", details:{primary:"Stage moved to X", secondary:"From A → B"}})` adds the timeline entry. `undoStageMove(moveId)` exists in the store (no UI here).

### 5.5 Live sync model
D re-reads on `processLogs_updated`, `clientsStore_updated`, `deals_updated`, `organizationChanged`, `mantra_organization_changed`, `storage`, window `focus`, tab `visibilitychange`, and BroadcastChannels `process_logs_broadcast_channel` and `deals_broadcast_channel` (D:318-363, 613-650). Process definitions re-read on `processStore_updated`. Activity cell and drawer use `subscribeToActivity` (`activityEngine_updated`, channel `mantra_activity_channel`). Result: changes from another tab, the client profile, automations or the drawer appear in the table without reload.

## 6. Create flow
**None on this page.** Process records come into existence through: assigning a client to a process (client profile Processes field, import, webhook, call/AI intake) -> `getStoredCallLogs` pass 2 creates the log (status "In Progress", type "Inbound", `currentStage` = process `isInitial` stage, else first stage, else stored `processStagesMap[process]`, date = now, responsible from client; PLS:206-240); `addProcessCallLog` (PLS:290-326); `updateProcessCallLogStage` when no log exists (PLS:342-366); `updateProcessCallLogFields` (PLS:455-478, id `CALL-{PROCESS}`, stage "Initial Stage"). New-row defaults: status "In Progress", duration "0:00", `hasTranscript true`. Kanban deal seed shape (D:96-124): `{id, dealName, clientName, amount, currency "₹", createdDate, status "In Progress"|"Won"|"Lost", responsible, stage "Process: Stage"}`. The unused quick-add state (D:651-659: name, amount, currency ₹, contact, company, assign) hints at a planned inline Kanban quick-deal that was never rendered.
Dead Import drawer for reference (unreachable): "Import Process"; tabs CSV / Webhook; CSV dropzone ("Click to upload or drag and drop", "CSV files only"), template box "Need a template? Download our sample CSV file"; webhook cards (label, field multi-select with search/Select all/Clear all, `sk_live_...` API key generator with copy/regenerate, "Generate Webhook" -> `https://app.mantraassist.com/api/webhooks/import/deals?api_key=...&field={FIELD}`, "Add another webhook"); footer Cancel / Import.

## 7. Data model and storage keys

| Key (localStorage unless noted) | Shape / use |
|---|---|
| `callLogs` (+ sessionStorage, `callLogs_{activeOrgId}`, `callLogs_signup`, `callLogs_demo`) | `CallLog[]` process records: `{id "PRC-CL-001", processId, client, clientId, type, status "In Progress", process, lastStage?, currentStage, duration, date "YYYY-MM-DD HH:mm", hasRecording, hasTranscript, hasScheduledCall, parentCallId?, childCallIds?, relationshipReason?, responsible?, visibleFieldKeys?, ...custom field values by key}` |
| `deals` (+ session, `deals_{signupOrgId}` in fresh workspaces) | Kanban `Deal[]` |
| `clients` | client store; stage sync writes `stage`, `processStagesMap{process:stage}`, `processes[]`, `lastUpdatedProcess` |
| `process_store_processes` | `Process[]` with `stages[]` (`id, name, description, status, color, isInitial, isFinal/isFinalStage, stagePosition initial/intermediate/final, stageCategory in_progress/success/lost, systemCategory, intentTrigger, nextProcessTransitions, workflowSteps...`) and `entityType` client/appointment/invoice/insurance/claim/task |
| `mantra_stage_moves_log_v1` | `StageMove[]` (max 500) |
| `activityEngine_v1` (+ session) | entries `{id, timestamp ISO, seq, clientId, processId/Name, type, createdBy system/ai/user, details{primary,secondary}, typed payloads}` |
| `ma_activity_collapsible_config` | `{locked, defaultCollapsed}` |
| `overview_section_layout_{sectionId}` ; `ma_org_layout_templates_v1` ; `ma_user_layout_prefs_v1` | drawer layout prefs / templates |
| sessionStorage `deals_selected_process` | last selected process |
| Events / channels | `processLogs_updated`, `clientsStore_updated`, `deals_updated`, `processStore_updated`, `activityEngine_updated`, `ma_record_data_changed`, BroadcastChannels in 5.5 |

Id `PRC-CL-###`; one record per client+process (duplicates deleted by the normaliser, PLS:168-243); stage names not present in the process are reset to the initial stage on read (PLS:154-166).

## 8. States, toasts, confirmations, keyboard

- **Toasts** (`sonner`): `Stage moved to {S} ✓`; `Stage moved to {S} with required fields saved ✓`; `Stage updated to {S} ✓` (drawer); `Deal moved to {P}: {S} ✓` (+ `with required fields saved ✓`); `Required fields updated successfully ✓`; `Saved ✓` (2s); `Deal deleted`; `Edit coming soon`; `Delete coming soon`; `{n} call(s) triggered successfully`; `{n} call(s) scheduled for {date} at {time}`; `{n} scheduled call(s) cancelled successfully`; `At least one column must be visible`; `Contact transferred to "..." ✓`; `✨ Process fields populated with AI Scribe clinical data!`; copy/layout/section/field toasts (4.4). Style: sentence case, trailing ✓ on stage success, no undo button.
- **Confirmations**: only Cancel Scheduled Calls (red Warning). Stage moves, Kanban delete, drawer close, section delete: no confirmation.
- **Keyboard**: Esc closes, in the order the layers stack: outcome popups, RequiredFieldsModal, TeamMemberDrawer, ProcessDetailDrawer, row menu, column menu, filter popover (when search is focused). Enter commits section rename and `+ Type and press Enter` list fields. No page shortcuts (`/`, j/k) besides the global top-bar search.
- **Empty states**: table "No deals or processes found matching your filters."; ribbon "No stages defined for this process"; activity "No activity yet for this process"; history "No history records found"; outcome popup "No Won stages configured" / "No Lost stages configured"; Kanban card "No activities". No empty-column state.
- **Loading / error**: none (synchronous localStorage, silent try/catch).

## 9. What makes it feel "alive"

- Instant stage change from the row with a toast, no spinner; segments/ribbon recolour (200ms transition).
- Segment hover tooltips (dark navy bubble, colour dot, (Current)/(Completed)).
- Drawer: blur backdrop, 280ms expo-out slide, floating close tab at the left edge, ribbon active ring + scale, Activity shutter animation, field cog rotates 45deg on hover, required-missing fields glow amber with a "Required" chip, amber modal interrupts rather than silently blocking.
- Kanban: card lift + 2deg tilt while dragging, dashed blue drop outline, kebab shown on hover, glass scroll arrows with accelerating hover-scroll, colour count pills.
- Table: hover/selected row tints, eased edge-scroll chevrons, portaled action menu that flips upward, popovers `animate-in fade-in zoom-in-95 100ms`.
- Live sync (5.5): Activity cell, stage bar, Alert badge and drawer update without refresh.
- Tooltips: `InfoTooltip` on titles/fields, `Tooltip` on icon buttons and pagination, native `title` on segments, ID link, client link, Alert badge, gear.
- Type and palette: Outfit (labels, headers), DM Sans (body/inputs), JetBrains Mono (IDs); header gradient `#181e25 → #2c3e50`; primary blue `#1456f0`; primary dark `#1E293B`; canvas `#fafafa` (DESIGN.md 1.1, 1.2, 3.x).

## 10. How RCM.MA claims pipeline should map

Context: MA's own `pages/Claims.tsx` already follows this pattern (PageTopBar with `filterPresets` "All Claims / Needs you / ...", search placeholder "Search by Claim #, Patient Name, Insurance Payer, ICD-10 or CPT code...", a "Stages" column using a segmented progress bar with `onStatusChange -> handleStageChange`, the same RequiredFieldsModal intercept, and a drawer). RCM.MA already vendors `kit/ChevronStageRibbon`, `kit/SegmentedStageBar`, `kit/TableComponent`, `kit/PageTopBar`, `kit/DrawerShell` (line counts 746/558/954/709, close to MA's 723/558/951/710): diff them against MA first, then wire behaviour as below.

**Copy 1:1 (behaviour, labels, timings)**
1. **Stage in the row**: Claims table "Stage" column with `SegmentedStageBar` (18x8 segments, `(Current)/(Completed)` hover tooltip, Won/Lost collapse into one outcome segment with the two-step popup). Map terminal claim stages explicitly with `stageCategory`/`systemCategory` (Paid/Settled = success; Denied/Void/Written off/Appeal lost = lost) so the name heuristics (CSR:53-133; e.g. "qualified", "interested", "reschedule") never mis-bucket a claim stage.
2. **Click-to-move with interception**: segment click = immediate move + toast `Stage moved to {Stage} ✓`, EXCEPT when the target stage has missing required fields: open `RequiredFieldsModal` ("Required Fields Needed", "{n} field(s) required", "Save & Move Stage"), save, then move, toast `Stage moved to {Stage} with required fields saved ✓`. Identical required semantics (`required` + `requiredStages` incl. "all"; empty = "", "—", "-", [], {}). Claims examples: Denied needs denial code + reason; Submitted needs payer claim # and CPT; Paid needs paid amount + date. Add the **Alert** column (red `⚠ n` pill; opens the modal for the CURRENT stage without moving; "—" when none).
3. **Row and table**: `h-[32px]`, hover `#F1F5F9`, selected `#E8F0FE`, row click opens drawer, blue mono ID link (`CLM-xxxx`), patient/client link, activity cell ("Add activity" or `dd.mm.yyyy HH:mm · summary · for {assignee}`), responsible, selection banner `{n} row(s) selected` + "Clear selection" with dark action buttons (red for danger), header-checkbox = current page only with indeterminate, hamburger row menu (make items real: View, Reassign, Add note, Resubmit, Appeal...), pagination footer exactly (20/50/100, "Showing a–b of n", First/Previous/Next/Last tooltips, "Page n of N"), column customizer (gear, "Customize Columns / Toggle visibility and reorder", up/down, "At least one column must be visible", Reset, Done), eased edge-scroll chevrons, empty "No claims found matching your filters."
4. **Drawer**: 68vw (min 780 / max 1150), blur backdrop, 280ms `cubic-bezier(.16,1,.3,1)` slide, floating left close tab "Close (Esc)", header title + `{Pipeline} · #{id}`, `ChevronStageRibbon` (active ring/scale, completed checks, Won/Lost block), tabs Overview / History / Documents(n) with 2px blue underline, Overview = draggable sections (Claim details, Patient & Payer, Coding, Amounts) with **inline autosave** (toast "Saved ✓" 2s, debounced on blur) and amber "Required" highlight for fields missing in the current stage, right 58% collapsible Activity panel (shutter animation, lock + default-collapsed config) with composer pills (Activity, Comment, Call, Email, Note, Document) and a reverse-chronological timeline using the status-chip colour map, History table (Date & Time / User / Event Type / Description). Esc closes; no unsaved-changes prompt (autosave model).
5. **Stage-move side effects**: write a stage-move log row (id, from/to, cause "manual", `at`), append a `stage_change` activity ("Stage moved to X" / "From A → B"), emit entered/exited-stage events (on-entry automations), update `currentStageId`/status, and propagate to every list, board and dashboard through the event + BroadcastChannel pattern (5.5) so all views update live.
6. **Filtering**: same search-field-opens-popover pattern, but make it WORK (MA's is inert): preset rail with counts (All claims, Needs you, Ready to submit, Denied, Appeals due...), field grid (payer, clinic, stage multi-select, assignee multi-select, DOS/created date presets Today/Yesterday/Last 7/Last 30/Custom range, amount range, text fields), "Restore default fields", "Save filter" (named views), blue chips inside the search field (`label: values`, x to remove), "✕ Clear all", "{n} results found".
7. **List / Board toggle** (`List | Kanban` pill: `p-0.5 bg-gray-100 rounded-lg`, active white + blue). Board: 245px columns, `#1C2B4A` header with 3px stage-colour top border + dot + count pill + subtitle, `#F8FAFC` body (max-height 560, own scroll), HTML5 DnD with tilted (2deg) shadowed dragging card, dashed `#1A73E8` drop outline, glass scroll arrows with accelerating hover-scroll, drop runs the same required-fields interception and move pipeline, toast `Claim moved to {Stage} ✓`. Card: claim #, payer, amount, status pill, DOS/created, last activity, responsible first name, kebab on hover.
8. **Pipeline selector + gear** in the top-bar left slot (single pipeline always selected, fixed grey badge when deep-linked, persisted in sessionStorage; gear menu Edit workflow / Add to sidebar).
9. **Microcopy/toast conventions**: sonner, sentence case, trailing ✓ on stage success, no undo button.
10. **Bulk actions** in the banner, using the modal pattern (radio cards "Start Immediately" / "Schedule for Later"; destructive ones with the red "Warning / This action cannot be undone" box): e.g. Assign, Move to stage, Submit, Send follow-up.

**Deliberate deviations (MA gaps, fix rather than copy):** real create flow ("+ New claim" dark pill primary action at the right of the top bar), working sort and persisted column prefs, honest pagination (not the 5380 mock), Kanban card click opens the drawer, idempotent move (no re-log when the stage is unchanged), real History data, no fake activity seeds, a real bulk Move-to-stage. Treat MA dead code (Import drawer, MetricTile, Custom Date Range modal, quick-deal state, `handleExport`) as out of scope.
