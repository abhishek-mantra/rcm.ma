# 04 - MantraAssist page patterns (behaviour spec for RCM.MA)

Source: read-only study of `C:\MantraAssist\MantraAssist\src` (pages Clients, Appointments, Tasks, Overview, Reports, CallLogs, Services, TaskDetailPage, ClientProfile; `ui/TableComponent.tsx`, `layout/PageTopBar.tsx`, `PageHeader.tsx`, `TopBarGlobalSearch.tsx`, `NotificationDrawer/Popup/Bell`; `tasks/*`, `appointments/*`, `reports/*`; DESIGN.md). README.md is only the Figma boilerplate ("npm i / npm run dev"), nothing to mirror.

Legend: **[MA does]** = verified in code. **[GAP]** = MA does NOT do it, despite what a brief might assume. Copy the real behaviour, not the assumed one.

---

## 0. Reality check: things the brief assumed that MA does not have

| Assumed | Reality in MA |
|---|---|
| Sortable columns | **[GAP]** `TableComponent` has no sorting at all. Headers are static text. Data order = array order. |
| Persisted column customizer | **[GAP]** Column order/visibility is React state only. Resets on reload. `tableId` prop exists but is unused. |
| Saved views | **[GAP]** "Save filter" button exists on Clients (toast `Save filter feature coming soon`) and as static buttons on Call Logs. No persistence. Reports/Appointments use "presets" (counts + stage filters), which are not user-saved. |
| Filter operators on list pages | **[GAP]** List pages filter by field = value(s) (multi-select / select / text). Operators (`equals / between / contains / gt / lt`) exist only in the Report builder + Report viewer. |
| Tasks list / board / calendar | **[GAP]** Tasks is table-only. Two tabs: All Tasks / Templates. No board, no calendar. |
| Task comments | **[GAP]** No comment thread on tasks. Only checklist, observers, attachments. (Comments exist only on Reminders in the notification drawer.) |
| Overview drag/reorder | **[GAP]** No drag, no reorder, no resize. Widgets are add/remove only. (`GripVertical` appears only in DESIGN.md card title bars.) |
| Overview date-range drives data | **[GAP]** The five filter pills (Date/Process/Stage/Direction/Member) only set state and show a Reset link. Numbers/charts ignore them. Mirror the look; make RCM's actually filter. |
| Appointments kanban | **[GAP]** Appointments modes are List / Calendar / Availability. Kanban is a different page (Deals/Process). Stage is shown inline as a segmented stage bar in the list. |
| Calendar day/week/month | **[GAP]** State exists, UI is month-only with Today / prev / next. |
| Row hover actions | **[GAP]** No hover-revealed icons. Row actions live in a "hamburger" menu in column 2 (always visible). Hover only tints the row. |
| Bulk edit toolbar everywhere | Partial: `bulkActions` supported by `TableComponent`; Clients + Reports + Call Logs use it. Tasks, Appointments (own selection state), Services vary. |
| Skeleton loaders | **[GAP]** Almost none (`<Skeleton>` / `animate-pulse` ~45 hits but not on list pages). Table loading = spinner row. Route loading = animated "mission control" loader. |
| Toast lib | Sonner (`toast` from `"sonner"`), `<Toaster position="top-right" />` in `App.tsx`. |
| Confirmations | Mostly native `window.confirm(...)`, not a custom dialog (42 uses). Some actions (single-row client delete, report delete) have **no confirmation** and rely on the toast. |

---

## 1. Standard list page recipe

### 1.1 Page skeleton (every list page)

```
<div class="min-h-screen bg-[#fafafa]">
  <div class="px-10 sm:px-12 py-7.5 sm:py-8 w-full space-y-7">
    <PageHeader title subtitle>  -> portaled into the app top bar (#topbar-page-header)
    [optional banner]
    <PageTopBar .../>            -> one rounded-xl card toolbar
    [optional bulk bar / filter panel]
    <TableComponent .../>
    [modals/drawers]
    <HowItWorksModal/>
```

- Vertical rhythm `space-y-7`; page bg `#fafafa`; content padding `px-10/px-12`.
- **PageHeader is NOT in the page body.** It is `createPortal`ed into the fixed top bar: left = `<h1>` (`text-sm sm:text-[15px] font-bold`, Outfit) + an info (i) tooltip carrying the **subtitle** (placement bottom). Right = `TopBarGlobalSearch` (Ctrl K), page `actions/children`, then a default "How it works" button unless the page supplies its own children. The top bar also holds the AI assistant capsule and notification bell (MainLayout).
- Page title/subtitle (exact):
  - Clients: **"Contacts & Clients"**-style page, header button `How Contacts Work`.
  - Appointments: title `Appointments`, button `How Appointments Works`, modal title `How Appointments Works`.
  - Tasks: `Tasks` / sub "Clinical tasks, operational assignments, checklists, and deadline tracking"; button `How Tasks Works`. Pinned-workflow variant: title = workflow name, button `How <Name> Works`.
  - Reports: `Reports` / "Generate pre-built performance reports or build custom queries from live operational data"; `How Reports Works`.
  - Call Logs: `Call Logs` / "View and manage call logs and recordings with precision"; `How Calls Works`.
  - Services: `Product / Services` / "Define what you offer, how long it takes, and who is qualified to deliver it"; `How Product/Services Works`.
  - Overview: `Overview Analytics` / "Track call performance, automation health, active tasks, and team notifications".
- HowItWorksModal contract: `title`, `summary` (1-2 sentences), `bullets` (3-5), `guideUrl` (`/guide/<page>`).

### 1.2 PageTopBar (the toolbar card)

Card: `bg-card p-2.5 px-3 border rounded-xl shadow-xs`. When a panel is attached below, `isBottomPanelAttached` gives `rounded-t-xl rounded-b-none border-b-0`. Single flex row, wraps, `gap-2.5`:

**Left cluster (optional, shrink-0)**
- `modes` = segmented pill tray (`bg-muted/60 border rounded-xl p-0.5`); active = white + bold + shadow; optional count badge (`text-[10px]` pill; active `bg-primary/10 text-primary`, inactive `bg-gray-200/80`).
- `leftElement` = a dropdown button used as a scope selector, 36px high, `bg-gray-50 border rounded-lg text-xs font-semibold`, chevron rotates 180 when open; menu `w-60 rounded-xl shadow-xl`, selected row `bg-primary/10 text-primary font-semibold` + check icon.
  - Clients: category dropdown (default **Leads**; options pluralised category names with a count pill; footer item `+ Add Category`; hidden when URL `?category=` pins it).
  - Appointments / Call Logs: process (workflow) dropdown; if URL pins a workflow it becomes a non-interactive badge with title `Fixed workflow: <name>`.
  - Tasks: `All Categories` dropdown (default) + workflow list.

**Middle: search (flex-1, min 240px)**
- 36px high, `rounded-lg`, left magnifier, border turns primary on focus (ring-1).
- **Filter chips live inside the search input**: pill `bg-[#E8F0FE] border-[#4F8EF7] text-[#4F8EF7]`, 12.5px Outfit, text `Label: v1, v2`, x button (title `Remove filter`). Placeholder disappears when chips exist.
- Right edge of the input: `✕ Clear all` (shown when any chip or query text). Clears chips AND the query.
- Under the input, when chips exist and `resultsCount` is given: `{n} results found` (11px muted).
- Focus or click on the input **opens the 720px advanced-filter panel** (see 1.3). Esc closes it; a `bg-black/5` fixed backdrop closes on click.
- Placeholders (exact): Clients `Search leads...` (derived from category label, lowercased); Appointments `Search appointments (client, email, notes)...`; Tasks `Search tasks by title, ID, responsible, assigned by, or category...` / templates `Search task templates by name or category...`; Reports `Search reports by name, type, or data source...`; Call Logs `Search call logs...`. Default `Search...`.
- Search is client-side substring, case-insensitive, over a handful of fields; page resets to 1 on change where wired (Reports, Clients).

**Right cluster (shrink-0, gap-2)**, left to right:
1. `viewToggles` (icon-only round tray, `title` = label). Unused by the studied pages (they use `modes`).
2. `Filters` toggle pill (only when `showFilterToggle`): active `bg-blue-50 text-[#1456f0] border-blue-200`.
3. Import: 36px round icon button (Upload icon), tooltip `Import` / `Importing...`.
4. Export: 36px round icon button (Download icon), tooltip `Export` / `Exporting...`.
5. `secondaryActions` / children.
6. **Primary action**: 36px pill, `bg-[#1E293B] hover:bg-black text-white text-xs font-semibold`, leading Plus icon (default) + label. Labels: `Add Lead` / `Add <Singular>` (Clients, navigates to `/clients/new?type=<category>`), `Book Appointment`, `New Task` / `New Template` (tab dependent), `Create Report`, `Schedule Call`, `Add Product`.
7. `afterPrimaryAction`: gear icon (`WorkflowGearDropdown`, 36x36 bordered square) for per-entity workflow settings (Tasks, Appointments).

### 1.3 Filter panel model

Two implementations; RCM should copy the **PageTopBar generic one** and optionally the Clients custom one.

**Generic (`filterPresets` + `filterFields`)**: 720px popover (`absolute top-full mt-2`, `rounded-xl shadow-2xl`, max height 580).
- Left rail (w-56, `bg-muted/20`): heading `Presets` (or `presetsTitle`) 10px uppercase; list of buttons `text-xs` with optional count pill; active = `bg-primary/10 text-primary font-bold`.
  - Appointments presets: `All` + one per stage of the active process, each with a live count.
  - Reports presets: `All Reports`, `Templates`, `Custom Reports`, `Appointments Data`, `Processes Data` (each with count; they work by writing a keyword into the search box).
  - Services presets: `All Services` + one per category.
- Right: 2-column grid of fields (`gap-3.5`). Field types: `text`, `select`, `multiselect` (checkbox dropdown, shows comma-joined values, `max-h-48`), `date`, `tags`, or custom `render()`. Labels 11px bold uppercase tracking-wider; optional info tooltip. Inputs 38px high, `rounded-lg`.
  - Reports fields: `Report Name` (text), `Report Type` (All Types / Template / Custom), `Data Source` (All Data Sources / Appointments / Processes / Calls / Clients / Revenue / Team / Messaging).
  - Appointments: `Provider` (All Providers + employees). Hidden for provider role.
  - Services: `Service Name / Code`, `Category` (All Categories + list).
- Dashed `+ Add field` tile (blue dashed border) opens "Available Fields" menu (already-added ones disabled with a check).
- Footer: left `Restore default fields` (RotateCcw), right `+ Save filter` (primary text).
- There is **no Apply button**: selections apply live.

**Clients custom panel** (`customFilterModalContent`):
- Left rail `Presets`: `All Contacts`, `Active Contacts`, `Inactive Contacts` (each sets chips accordingly).
- Fields (default active set): `Name` (multi-select with search), `Status` (Active / Inactive), `Processes` (multi-select + `Select all`), `Responsible` / "Responsible person" (multi, searchable), `Created on` (Any date / Today / Yesterday / ... / Custom range with From / To).
- Fields available via `Add filter fields`: Phone, Email, Location, Company, Role, Last Contact Date, Tags, Last Contact (with Apply for custom range). Default Last Contact / Created on value: `Any date`.
- Bottom action row: `select all` checkbox (selects all filtered rows), primary `Search` (closes panel, toast `Filters applied`), outline `Reset` (toast `Filters reset`), text `Save filter` (toast `Save filter feature coming soon`).

**Chips**: one chip per filter field (`{field,label,values[]}`), removing a chip clears that field's state. Reset/Clear all returns every field to its default (`[]` or `Any date`).

**Call Logs panel**: left rail shows hard-coded saved searches `Deals in progress`, `Test deals`, `Closed deals`, `MC EAP`, plus `+ Save filter`. Default `selectedStages = ["Deal in progress"]`. Fields: Name, Responsible person, Stage group, Comment, Created on (date presets + range), Call type, Status, Duration (Min/Max seconds), Client name, Phone, Email, Notes; fields are toggleable via an "add field" modal (`Find field`). Date-range segment `1M / 2M / 3M / Custom` (default `1M`; toast `Showing calls from last 1 month` / `2 months`; custom opens `Custom Date Range` modal, error `Please select both start and end dates`, success `Custom date range applied: A to B`).

**Banner filter**: Call Logs shows a banner when arriving filtered by client (URL/state): `Showing call logs for <Name>` / `Click the button to view all call logs` + `Clear Filter` button.

### 1.4 Column customizer (`TableComponent`)

- Gear icon in header column 2 (`title="Customize Columns (Add / Remove / Reorder)"`).
- Popover `w-64`, sharp corners, shadow-2xl: title `Customize Columns`, sub `Toggle visibility and reorder`, X close. List `max-h-60`: checkbox + header label + up/down chevron buttons (`Move up` / `Move down`, disabled at ends). **No drag**.
- Guard: unchecking the last visible column -> `toast.error("At least one column must be visible")`.
- Footer: `Reset` (underline, RotateCcw icon; restores default order + `defaultVisible`) and dark `Done`.
- Closes on outside click, scroll, resize, Esc.
- **Persistence: none** (state resets on reload; also reset when the `columns` array identity changes). RCM improvement allowed: persist per `tableId` in localStorage; keep UI identical.
- Column def: `{ id|key, header, accessorKey?, render?(row, idx), align?, width?, minWidth?, maxWidth?, defaultVisible? }`. Auto-align: header/key `status` -> center; header containing amount/price/total/balance/cost/fee/rate -> right; else left.

### 1.5 Table body, selection, pagination, row actions (exact)

- Shell: `bg-white border border-gray-200 shadow-2xs rounded-none` (sharp corners; DESIGN.md says rounded-2xl but code is square). Header gradient `from-[#181e25] to-[#2c3e50]`, white uppercase Outfit 12px semibold tracking-wider, `px-3.5 py-2`. Header texts in pages are UPPERCASE for Tasks/Reports (`TASK ID`, `TASK NAME`, `REPORT NAME`, `LAST RUN`), Title-case strings for Clients/Appointments/Call Logs (CSS uppercases them anyway).
- Rows: `h-[32px]`, `border-b border-border/60`, hover `#F1F5F9`, selected `#E8F0FE`, cell `px-3.5 py-1 text-xs text-gray-800 whitespace-nowrap`. Row click only if `onRowClick` (then cursor-pointer); checkbox/menu cells stop propagation.
- Col 1 checkbox (select-all-on-**this page**, supports indeterminate; aria-label `Select all on this page`); Col 2 = row action trigger (hamburger `Menu` icon default; `actionIcon="dots"` gives MoreVertical). Empty cell if no visible actions.
- Row action menu: portaled, `min-w-[190px] rounded-xl shadow-2xl z-[1050]`, auto-flips upward near viewport bottom, closes on scroll/resize/Esc/outside. Items: icon + label, `isDanger` red, `disabled`/`hidden` can be functions of row.
- **Selection banner** (above the table when >=1 selected): `bg-[#E8F0FE] border-[#D2E3FC] px-4 py-2`; text `{n} row selected` / `{n} rows selected` (bold, `#1967D2`), underline link `Clear selection`; right: bulk action buttons (default dark `#181e25` filled, sharp corners; danger = `bg-red-600`). Call Logs uses its own bar: `{n} selected`, `Clear selection`, `Trigger Calls`, `Cancel Scheduled` (disabled with tooltip `No scheduled calls selected` when none are scheduled).
- Bulk actions in use: Clients -> `Trigger Calls`, `Delete Selected` (confirm: `Are you sure you want to delete {n} client(s)?`, toast `Clients deleted successfully`). Reports -> `Delete Selected` (custom only; toast `Deleted selected reports`). Call Logs -> `Delete Selected` (toast `{n} call logs deleted`).
- Horizontal scroll: 18px translucent chevron tabs on left/right edges (appear only when scrollable); hover = continuous ease-in scroll (140 -> 340 px/s), click = 240px smooth step.
- Footer (`renderFooter`) = sticky slate totals row (`bg-slate-100 border-t-2 text-[11px] font-bold`).
- Pagination bar (`border-t px-4 py-2.5`): `Rows per page:` select **20 / 50 / 100** (default 20) | `Showing {start}-{end} of {total.toLocaleString()}` | tooltip buttons `First Page` `Previous Page` `Next Page` `Last Page` with chevrons-left/left/right/chevrons-right, plus text `Page {n} of {N}`. Changing page size returns to page 1. Disabled = 50% opacity. Pagination is client-side slicing.
- Loading: single row, spinner (`border-gray-400 border-t-transparent animate-spin`) + `Loading...`. Empty: centered `text-xs text-gray-500` string. Default `No records found.`; page overrides (exact):
  - Tasks `No tasks found matching your filters.` / templates `No task templates yet. Click '+ New Template' or save any task as a template.`
  - Appointments `No appointments found. Adjust your filters or book a new appointment.`
  - Clients `No clients found matching your filters.`
  - Reports `No reports found matching your filters.`
  - Call Logs `No call logs found matching your filters.`
  - Services `No products or services found matching your filters.`

### 1.6 Per-page columns and row actions (exact)

| Page | Columns (in order) | Row actions | Row click |
|---|---|---|---|
| Clients | Name, Email, Phone, Source, Responsible, Last Contact, Status (pill: Active emerald / Pending amber / else slate), Activity | `View Contact`, `Send Invite`, `Call`, `Delete` (danger, no confirm; toast `Client deleted`) | none (name cell links to `/clients/{id}`) |
| Appointments | Appointment ID, Title, Stages (SegmentedStageBar, click a stage to move; toast `Appointment moved to "<stage>"`), Client, Date, Time, Provider, Service, Mode & Link, Activity | `Join Call`, `View Details`, `Edit Details`, `Reschedule`, `Mark as Complete`, `No Show`, `Cancel / Delete` | opens detail drawer |
| Tasks (client) | TASK ID (mono), CATEGORY, STAGE (SegmentedStageBar), TASK NAME (bold link), RESPONSIBLE (`Name +N more`), ASSIGNED BY, OBSERVERS (`NA` if none), DEADLINE (mono), CHECKLIST (`done/total`, or `x/y finished` for multi-assignee; `NA`) | `View Details` (admin: `Edit Task`), `Mark Completed`, `Delete` (danger, `window.confirm("Delete task {code}?")`, toast `Task deleted`) | open task |
| Tasks (admin) | TASK ID, TASK NAME, SCOPE, ROLE / RESPONSIBLE, POPUP (Yes/No pill), CHECKLISTS (`n checklists (m)`), RESOURCES | same | drawer |
| Task Templates | TEMPLATE NAME (+ description under it), CATEGORY (default `General Tasks`), CHECKLISTS (`n (m items)`), CREATED BY (+ `Admin` badge) | `Use Template`, `Edit Template` (admin), `Delete` (toast `Template deleted`) | use/edit |
| Reports | REPORT NAME (+ `Pinned` pill, `Shared` pill), TYPE (Template blue / Custom purple), DATA SOURCE (mono upper), LAST RUN | `View Report`, `Pin to Overview` / `Unpin from Overview`, `Edit Custom Report` (custom only), `Duplicate Report`, `Delete` (custom only) | open viewer |
| Call Logs | Call ID, Previous Stage, Last Stage, Client, Status, Date & Time, Duration | `View`, `Call` (toast `Call feature coming soon`), `Delete` (toast `Call log {id} deleted`) | drawer |
| Services | Product / Service, CPT / Code, Category, Duration, Price, Tax, Responsible, Created, Activity | `Edit`, `Delete` (toast `"<name>" deleted`); activate/deactivate toast `"<name>" activated/deactivated` | edit drawer |

### 1.7 Export

- Trigger: export icon in PageTopBar opens `DataExportModal` (shared). Title/sub (exact): Appointments `Export Appointments` / "Export scheduled, completed, and pending appointments with custom filters"; Call Logs `Export Call Logs` / "Export inbound & outbound calls, recordings, stages, and metrics"; Services `Export Products & Services` / "Export catalog items, pricing, CPT codes, and categories".
- Modal sections: **Export Format** cards `Excel (.xlsx)` (default; "Formatted spreadsheet with styled headers and native tables.") and `CSV (.csv)`; `From Date (Optional)` and `Export Till Date` (default today); status filter options list (Appointments: Scheduled, Completed, Cancelled, No-Show, Pending Accept; Call Logs: Completed, Failed, Pending); **Export Data Fields** with `All` / `selected` mode, `Select All`, `Search field names...`; Cancel / Export.
- Validation toasts: `Please select at least one field to export`, `No records match your selected filters. Please adjust your criteria.`. Success: `Exported {n} records successfully as XLSX|CSV`. CSV is UTF-8 BOM, CRLF.
- Clients/Call Logs additionally show `toast.loading("Exporting data...")` then dismiss and `Clients data exported successfully` / `Call logs exported successfully`.
- Reports: no modal, per-report **`Export CSV Dataset`** button in viewer footer; filename `<report_name_snake>{suffix}_export.csv`; toast `CSV export downloaded successfully!`; empty -> `No data available to export`.

### 1.8 Import (Clients, Appointments)

- Import icon opens a **right drawer** titled `Import Clients` / `Import Appointments`, sub "Bulk CSV onboarding, webhooks, or integration sync". Three method tabs: **CSV** (default), **Webhook**, **Integration**.
- CSV: `Download our sample CSV file` -> `Template` button (toast `Sample CSV template downloaded` / `Template downloaded`); `Upload CSV File` dropzone ("Click to upload", "CSV files only"; drag highlight; non-CSV -> `Please drop a .csv file` / `Please upload a CSV file`; remove-file x).
- Errors/success: `Please select a file to import` / `Please select a CSV file first`, `CSV file has no data rows`, `Failed to parse CSV file`, `Importing clients from {file}...`, `Imported {n} appointment(s)`.
- Webhook method: search `Search webhooks...`, `CONFIGURE ENDPOINT`, name placeholder `e.g. CRM Sync, Zapier Import`, optional process/stage selects (`Select a process (optional)`), fields multi-select (`Select all` / `Clear all`), `Generate Webhook` (toast `Webhook endpoint generated!`), copy toast `Copied to clipboard` / `Copied webhook URL`.

### 1.9 Create flows

- **Clients**: primary button navigates to full page `/clients/new?type=<category>` (the older `Add New Contact` modal still exists with fields incl. `Source` Bitirix/WhatsApp/Facebook/Self Gen and a collapsible "Business & Context Info"). Validation toasts `Please fill in all required fields`, `Please enter a valid email address`; success `Contact added successfully`.
- **Appointments**: `Book Appointment` opens a right drawer (`ScheduleAppointmentDrawer`, modes create/reschedule). Gated: if no automation for the process -> toast.error `Please build an automation first before booking appointments. Navigate to Automation to configure workflow rules.` and navigate to `/automation`; a locked banner `Automated Appointment Booking is locked ...` with `Build automation ->` link. Success toasts: `Appointment booked successfully` / `Appointment scheduled successfully!` / `... — Invoice {id} created!`; `Appointment rescheduled successfully!`.
- **Tasks**: `New Task` -> **quick-create modal** (see 3.2) for client users, **drawer** for admin; `Advance settings` link inside modal hands the draft to the full drawer.
- **Reports**: `Create Report` -> builder modal (see 4.3).
- **Call Logs**: `Schedule Call` -> drawer (client search, process, stage, calendar + time).
- **Services**: `Add Product` -> drawer; Esc/close; toast `Category "<x>" added and selected.`

---

## 2. Overview / dashboard

Layout: 6-column grid (`lg:grid-cols-6 gap-6`, `md:2`, `1` on mobile), cards `bg-white/80 backdrop-blur-xl rounded-[24-28px] border-white/80 shadow-2xs`.

Order, top to bottom:
1. **ClaimsOverviewRow** (2 cards, each links to `/claims`): `Money waiting on insurers` ($ sum of unpaid charges on submitted/under-review/accepted claims) and `Claims needing you` (count; amber card when > 0, with `Open` affordance). *This already exists in MA and is the natural place for RCM tiles.*
2. **Active Tasks** (left half): header icon + `Active Tasks` + `{n} total` pill; sub "Most recent execution deliverables & patient follow-ups"; link `View all tasks ->` (to `/tasks`). Shows max 2 (banner says 3) tasks assigned to the user; each row: progress ring (22px; green when complete) or checkbox, title (strikethrough when completed), deadline with calendar icon, `· x/y done`, star if important, stage label (`Assigned` when stage is `Task Created`), arrow; whole row click -> `/tasks/{id}`. Empty: `No active tasks.`
3. **Recent Notifications** (right half): bell icon, `Recent Notifications`, pill `{n} unread` (blue) else `{n} total`; sub "Latest team updates, messages & system alerts"; `View all ->` opens the notification popover (custom event); max 2 items; unread tinted `bg-blue-50/40` with dot; click marks read and navigates to `link` (else opens popover). Empty: `No recent notifications.`
4. **Dashboard tabs + filter bar** (see below).
5. **Active dashboard content.**

**Dashboard tabs**: pill tray, tabs stored in localStorage `ma_overview_dashboards_v2`, active tab in `ma_overview_active_tab_v2`. Defaults (all `isDefault`, not deletable): **Call overview** (id `call_overview`, default active), **Communication**, **Workflows**. Custom tabs get an x (`title="Delete dashboard"`, `confirm('Delete dashboard "<name>"?')`, toast `Dashboard deleted`). `+` button (`title="Create custom dashboard"`) opens modal `Create New Dashboard` / "Add a dedicated dashboard tab for your metrics", field `Dashboard Name`, placeholder `e.g. Clinical Operations, Patient Success, Marketing`, button `Create Dashboard`; errors `Please enter a dashboard name`; success `Dashboard "<name>" created successfully`. Tab strip scrolls horizontally: edge chevrons, hover-edge auto-scroll (34px threshold), wheel converts vertical to horizontal.

**Filter pills** (right of tabs): `Date:` (All time default; options All time, Today, Yesterday, Last 7 days, Last 30 days, This month, This quarter), `Process:`, `Stage:`, `Direction:` (All, Inbound, Outbound, Internal), `Member:`; each a pill with check on the selected item; a `Reset` text link appears when any pill != default. (Cosmetic in MA; RCM should wire them.)

**Call overview content**: 4 KPI cards (`TOTAL CALLS`, `COMPLETED` "{x}% success rate", `FAILED / MISSED` "Requires attention", `AVG. DURATION` "Per successful call"); fresh-workspace copy `No calls registered yet`, `0% success rate`, `Clean record`. Then 2-up charts: `Call Distribution` (donut, centre total + `TOTAL CALLS`), `Conversion Overview` (`Funnel Stages`, empty `No Funnel Activity Yet`), `Performance Analysis` insight tiles. Then user-added KPI/chart metrics, then **pinned reports** (2 per row).

**KPI tile anatomy**: 48px rounded icon chip (colour theme: blue default, emerald, amber, rose, purple, cyan), 11px bold uppercase label, 24-30px Outfit tabular number, 11px coloured subtitle (e.g. `+14% vs last month`). Hover reveals a trash icon (`title="Remove metric"`), no confirm; toast `Metric removed from dashboard`.

**Chart card anatomy**: header (icon chip + uppercase title + sub `{x} vs {y}` or `{n} categories · Live metric`), chart-type badge, trash (`Remove metric from dashboard`); body `h-64` Recharts (bar radius [4,4,0,0], line monotone 2.5px, pie/donut inner 45 outer 75, grid `#F1F5F9` dashed, dark tooltip `#0F172A` radius 12, legend top); footer `Data Points: n` / `Total Sum: n`. Empty: dashed box `No Data Points`. Series colours = `CHART_PALETTE` (`#3B82F6, #10B981, #F59E0B, #8B5CF6, ...`).

**Pinned report card**: title, datasource chip, `X: ... vs Y: ...` axis chips, `View Report` (opens ReportViewerModal), pin button (`Unpin this report from Overview`, toast `Unpinned "<name>" from Overview`); footer `Total Records` / `Summary`. Empty: `No Records Found` / "No data points match this report's filter rules."

**Add metric** (on non-default dashboards empty state: `No Metrics in "<name>"`, "Customize this dashboard by adding KPI statistics cards or visual analytics graphs.", `Add First Metric`): modal with `Metric Type` = `KPI Stat Card` / `Visual Graph` / `From Reports`; `Metric Title` (placeholder `e.g. Total Inquiries, Weekly Intake, Revenue by Source`); KPI: `Primary Value` (`e.g. 1,420, $24,500, 94.2%`), `Subtitle / Trend` (`e.g. +14% vs last month`), `Color Theme`, icon; Chart: `Chart Type` (Bar / Line / Donut / Pie), `Data Template`; Report: `Select Report`; submit `Add Metric`; errors `Please provide a title for the metric`, `Please select a valid report to pin`; success `Metric added to <dashboard>`.

**Clickable things**: claims tiles, task rows, "View all tasks", notifications rows, "View all", pinned report "View Report", tab chips. KPI/chart tiles are **not** clickable (no drill-through). Data refreshes via window events (`storage`, `*_STORE_EVENT`).

---

## 3. Tasks

### 3.1 Views and filters
- Page = one `PageTopBar` + `TableComponent`. No board/calendar.
- Tabs (`modes`, only for non-admin, non-pinned): `All Tasks` (badge = visible count) and `Templates` (badge = count). Default `All Tasks`.
- Left: `All Categories` dropdown (workflows of entity type task; "Task Workflow" displays as `General Tasks`). Gear (`WorkflowGearDropdown`) after the primary button.
- URL params: `?workflow=` / `workflowId` / `workflowName` pin a category and hide tabs + dropdown (page title becomes the workflow name; used by sidebar pinned workflows); `?editTaskId=` opens the edit drawer; legacy `?id=` redirects (replace) to `/tasks/{id}` (or `/admin/tasks/{id}`).
- No explicit status filter; **statuses** are stages of the task workflow. Default stages: `Task Created` (blue `#3B82F6`, initial), `Task Started` (amber `#F59E0B`), `Task Completed` (green `#10B981`, final/won), `Task Overdue` (red `#EF4444`, final/lost). Underlying `TaskStatus`: pending / in_progress / review / completed / deferred. Stage is changed inline via the SegmentedStageBar (toast `Task moved to <Stage>`) or `Mark Completed` row action (toast `Task {code} marked completed`).
- Visibility scoping: a user with "own" scope only sees tasks assigned to them or created by them.
- Click rule: tasks assigned to me (or admin scope) open the **detail page**; tasks I created open the **edit drawer**.

### 3.2 Quick create (modal, 620px) - `New Task`
Title input (placeholder `Task name`, `text-xl`, Enter creates), star toggle (`Mark as high priority` / `High priority enabled`), close; description textarea `Add description or instructions...`; rows `Assignee:` (picker with user / department / contact modes, multi-select) and `Deadline:` (date + time pickers, `Done`; gear = `Deadline & Time Planning Settings`: `Set default deadline`, `Assignee can change deadline`, `Ask for a reason to change deadline`, `Skip off day`, `Time planning`); `Templates` menu (`No templates saved yet`); attachments (`Upload file / video / image`, 50MB limit); checklists (`Checklist name`, `Add item...`, `Add checklist`, per-item description/HTML/URL resources); footer `Create` (blue), Save-as-template icon (`Save as Template (and assign if assignee & deadline are set)`), `Cancel`, right-aligned text link `Advance settings`.
Toasts: `Please enter a task name`, `Time planning duration must be within the deadline.`, `Task "<name>" created`, `Applied template "<name>"`, `Template "<name>" saved/updated`, `Please select a department with active team members`.

### 3.3 Drawer (admin / edit) and detail page
- Edit drawer (`TaskDetailDrawer`/`TaskQuickCreateDrawer`): header `Cancel` / `Save Changes`; sections `Workflow & Stage` (Workflow, Stage), `Task Title`, `Description`, `Mark as Important` ("Flags this task with high urgency priority"), `Owner / Creator`, `Deadline (Date & Time)`, Checklists (with `Hide completed`, per-item menu `Edit Item Text` / `Delete Item`, `Add item to checklist...`), Observers (`Select Team Member to Observe:`, empty `No observers added.`, toast `Added {name} as observer`), Attachments (empty `No files attached.`, toast `Attached "<file>"`), `Planning & Automation` (`Repeat Task`, `Time Planning`; toasts `Recurrence schedule applied`, `Time planning applied`). Success toast `Task updated` / `Task {code} updated successfully`. Validation: `Please enter a Task Title`, `Please select Stages`, `Every studio item must have a title`, `File size exceeds 50MB limit (x MB).`.
- Detail page `/tasks/:taskId` (full page, `rounded-3xl` card): `Back to Tasks` link; right: `Share` (opens ShareTaskDrawer), trash (`Delete Task`, `window.confirm("Permanently delete task {code}?")`, toast `Task deleted`), `Important` star pill (toggle; toasts `Marked as important` / `Unmarked important`); card shows code (mono), stage pill, title (Outfit 24px bold), `Assigned by {creator} • {createdAt}`, circular progress ring (36px), description box, strip `Due: {deadline}`, `{x}/{y} items completed (n%)` or `{x}/{y} people finished` + `View breakdown`/`Hide breakdown`, `Observers: ...`; actions `Start` (toast `Task started`) and `Mark as done` (toast `Task marked as completed`); finished = emerald `Completed` pill. Checklist items toggle with toasts `Completed "<item>"` / `Marked "<item>" incomplete`. A confirm modal (`CompleteTaskConfirmModal`) guards completion.
- **No comment thread, no activity feed on tasks.** If RCM wants one, build it but note it is new.

### 3.4 Templates tab
`New Template` / `Use Template` flow; template row click opens modal (client) or admin edit drawer; empty message above.

---

## 4. Reports

### 4.1 List page
- Single-table page (see 1.6) with presets (`All Reports`, `Templates`, `Custom Reports`, `Appointments Data`, `Processes Data`), `isBottomPanelAttached`. Primary `Create Report`. No tabs/date range on the list.
- Report types: `template` (pre-built, not editable/deletable) and `custom`. Templates seen: `Calls: Working Hours vs After Hours`, `Weekly Volume of 1-2 Min Calls`, `Appointments: Service vs Day`, `Processes: Clients by Process`, `Clients vs Number of Appointments`, `Revenue & Invoicing Overview`. Data sources: appointments, processes, calls, clients, revenue, team, messaging.
- Duplicate: toast `Copied as Custom Report: "<name> (Copy)". You can now edit or delete it.` Delete toast `Report "<name>" deleted`. Pin toast `Pinned "<name>" to Overview` + description "The live interactive graph is now available on your Overview dashboard."

### 4.2 Viewer (modal, `2xl`)
- Header: icon, report name, datasource chip, `Shared (n)` chip, description or `Live records from <SOURCE> data source`; right = `Filters` button (blue when open or any condition active; count badge).
- Body order: **Calculated Metrics (n)** cards (aggregations such as `AMOUNT (SUM)`) -> **Visual Graph Summary (n categories · m records)** with axis chips `X: / vs / Y:`, optional `Series:` chip, `Filtered: "<category>" x` chip (clicking a bar/slice **drills down** and filters the table), `Pin to Overview` / `Pinned to Overview` button -> data table with sorted rows (the report's `sortBy`).
- Empty table: `No records match the configured filter criteria` + reset (toast `Filters reset to show all records`).
- Footer: `Showing {x} of {y} records` | `Export CSV Dataset` | `Close`.
- Filter panel inside viewer: `Filter Dataset`; `Reporting Period` select (`All Time`, `Last 7 Days / This Week`, `Last 30 Days / This Month`, `Last 90 Days / Last Quarter`); `Condition Logic` toggle `AND (All Match)` / `OR (Any Match)`; condition rows (column, operator `equals / contains / is between / gt (>) / lt (<)`, value `Value...`); `Apply Filters` (toast `Filters applied!`); reset toast `Filters reset to default`.

### 4.3 Builder (modal, "Create Report")
Header tabs `Fields & Rules` (and preview). Name `e.g. Monthly Calls Breakdown` (error `Please enter a report name`), `Description (Optional)` `Brief description of this report`.
1. **Reporting Period** select: `This Month`, `Last Month`, `This Week (Last 7 Days)`, `Today`, `All Available Records` (default), `Custom (Last X Days)` (+ `Number of Days`, default 30).
2. **Columns** table `ORDER | COLUMN / CUSTOM NAME | CALCULATE | CALCULATION TYPE | ACTION`; Move Up/Down, delete; `Select a field to add...` with search `Search field name or category...`; aggregations `Total (Sum)`, `Average`, `Count`, `Minimum`, `Maximum`; min 1 column (`Report must have at least one column`); toasts `Column added: <f>`, `Column "<f>" is already in table`.
3. **Sort**: `Sort Column`, `Direction` (`Descending (High to Low / Z to A)` / `Ascending (Low to High / A to Z)`).
4. **Filters**: conditions (`equals`, `is between (range)` with `Min (e.g. 60)` / `Max (e.g. 120)`, `contains`, `is greater than (>)`, `is less than (<)`); preset chips toast `Filter added: <field> <op> <value>`; empty `No filter conditions applied. All matching records will be included.`
5. **Chart**: toggle `Render Visual Chart on Report` ("Display dynamic graphical overview with X-Axis & Y-Axis labels above data table"); types `Bar Chart` (Totals & Comparisons), `Stacked Bar` (Multi-Series Breakdown), `Line Chart` (Trend Over Time), `Pie / Donut` (Category Distribution); `X-Axis Dimension` (HORIZONTAL; time grouping Day of Week / Exact Date / Month), `Y-Axis Metric / Data` (VERTICAL; Record Count or Data Field with Sum/Avg/Max/Min), `Breakdown (Series / Legend)` OPTIONAL (`-- None (Single Series) --`); `Live Graph Preview` with empty `No matching records for live preview. Check filter conditions.`
6. Footer `Cancel` / `Save Report`; success `Report "<name>" saved!` and the new report opens in the viewer.

---

## 5. Appointments and Clients behaviours worth mirroring

### Appointments
- Modes (segmented, left): `List` (default), `Calendar`, `Availability`.
- Search placeholder, presets by stage with live counts, Provider field. List includes **inline stage progression** via SegmentedStageBar (hover shows the stage box; clicking a stage moves it; if the stage has required fields a "required fields" modal intercepts; toast `Appointment moved to "<Stage>"`).
- Calendar: month grid (`SUN..SAT`), header `Month YYYY` + `<` `Today` `>` outline buttons; left grid, right panel lists the selected day's appointments with actions `Join Call`, `Copy` (toast `Teleconsultation link copied`), `AI Note`, `Reschedule`. Today highlighted.
- Detail drawer (`AppointmentDetailDrawer`, close hint `Close (Esc)`): tabs `Overview`, `Notes` (session notes, AI scribe), `Documents`, `Invoices` (count; search `Search invoice # or description...`; status filter All Statuses/Draft/Sent/Viewed/Paid/Overdue/Void; mini-totals `Total Invoiced` / `Paid` / `Outstanding`; row actions `View Details`, `Collect Payment`), `Calls` (count). Overview section cards support `+ Add Field` / `+ Add Section` (grey text buttons per DESIGN.md section 5). Opening via `?id=` URL param deep-links a specific appointment.
- Toolbar also has Import + Export icons and the process gear.

### Clients
- Scope dropdown instead of tabs (Leads default; counts; `+ Add Category`); `?category=` pins it. Search + chip filters (section 1.3). Row name links to the profile.
- **Profile**: full page `/clients/:id` (`ClientProfile`), tabs (exact order): `Overview`, `Processes`, `Forms` (count badge), `Appointments`, `Notes`, `Invoices`, `Documents` (+ activity timeline and a Claims card, `ClientClaimsCard`). Overview is sectioned cards (`sec-client-details`, `sec-company-details`) with inline field editing, `+ Add Field`. Process tab shows stage chevrons; stage change toasts `Stage updated to <name>`; process assign `Process <name> assigned successfully!`. (The in-list slide-over profile drawer with tabs overview/processes/activity/notes also exists in `Clients.tsx`.)
- Client creation toasts: `Please enter a client name`, `Client created successfully!`.

---

## 6. Global behaviours

- **Toasts**: Sonner, `top-right`, themed with popover tokens. Copy style: sentence case, no trailing period for success; past-tense result with the entity name quoted when user-named ( `Report "X" deleted`, `Dashboard "X" created successfully`, `Task {code} marked completed`); counts pluralised inline (`{n} call(s)`); validation errors are polite imperatives (`Please enter a task name`, `Please fill in all required fields`, `Please select a CSV file first`); info for stubs (`Call feature coming soon`); `toast.loading("Exporting data...")` then `toast.dismiss()` then success. Success toasts may carry a `description`. Occasional emoji (`✨`, `✓`) is used in AI/stage toasts; avoid in RCM.
- **Confirmations**: native `window.confirm` for deletes (`Delete task {code}?`, `Permanently delete task {code}?`, `Delete dashboard "<name>"?`, `Are you sure you want to delete {n} client(s)?`); PDF-gen drawer confirm; some destructive actions have none (single client delete, report delete, metric remove). Bulk "Cancel Scheduled" calls uses a modal titled `Cancel Scheduled Calls` with `Cancel` / `Confirm`. RCM should upgrade to a real dialog but keep the wording.
- **Empty states**: tables = one grey centered sentence (list above). Cards = dashed rounded box with icon + bold title + 11px muted help (`No Data Points`, `No Records Found`, `No Funnel Activity Yet`). Notification empties: icon tile + `No notifications` / "You're completely caught up with all updates." and `No reminders yet` / "Reminders assigned to you via @mention in client activity will appear here."
- **Loading**: table = spinner + `Loading...`; route transitions = `PageContentLoader` (animated orbit/rings loader with typed status words per page: Clients "Contacts / Patient Records / Pipelines / Timeline Activity", Overview "Practice Overview / Analytics / Metrics / Team Activity", Appointments "Calendar / Schedules / Provider Availability / Consultations"). No skeleton rows. Buttons use `disabled:opacity-50/60` plus tooltip text change (`Exporting...`).
- **Tooltips**: custom portal `Tooltip` (prop `text` or `content`, placement top default, 200ms delay, auto-flips); `InfoTooltip` = (i) icon, hover or click-to-pin. Icon-only buttons always have a `title` or Tooltip.
- **Keyboard**: `Ctrl/Cmd+K` focuses global search; `Esc` closes: popovers, column menu, action menu, notification drawer, modals (`Modal` listens), detail drawers (`Close (Esc)`), filter panel; `Enter` creates in task quick-create title; global search `ArrowUp/Down` wraps, `Enter` navigates, `Esc` closes. Sidebar has its own shortcut (`ui/sidebar.tsx`, meta/ctrl+key toggle). No other list shortcuts (no `/`, `j/k`, `n`).
- **URL params in use** (most frequent): `process`, `processId`, `processName` (scopes list to a workflow), `tab`, `id` (deep-link entity), `clientId`, `category` (Clients scope), `workflow`/`workflowId`/`workflowName` (Tasks), `editTaskId`, `memberId`, `invite`, `entity`, `source`, `claim`, `sub`, `subMode`. Search text, filters, sort, page and view mode are **not** in the URL (all local state) -> RCM can do better but should keep `tab`, `id`, scope params compatible.
- **Drawers/modals**: right drawers `max-w-[580px]` (profiles) or up to `70vw` (`DrawerShell`, z 600+); modals centred `rounded-2xl`, backdrop `bg-black/50 backdrop-blur`, Esc closes, z-index 10002 default. Table action menu z 1050; notification popover z 1000; notification popup z 99999. Header `Cancel` (outline) + `Save Changes` (dark `#1E293B`).
- **Buttons**: primary = dark gradient `#181e25 -> #2c3e50`, full-round pills; outline = white, slate border; ghost. Blue `#1456f0` is for links/active states/`Create` in the task quick-create. Page-level `+ Add Field` / `+ Add Section` = grey text link (no blue pills).
- Fonts: Outfit (titles, headers, controls), DM Sans (body), JetBrains Mono (ids, dates, numbers; always `tabular-nums`).
- **Persistence**: everything in localStorage / window events (e.g. `mantra_notifications_store`, `ma_overview_dashboards_v2`, pinned reports store). RCM should replace with real storage but keep the event-driven refresh.

---

## 7. Notifications and global search

### Global search (`TopBarGlobalSearch`, in top bar)
- Pill input `h-8 w-44 sm:w-56 md:w-64`, placeholder `Search pages, tabs...`, `Ctrl K` kbd hint (hidden when text typed; x clear button appears instead). Focus ring `#1456f0`.
- **It is a quick-jump (navigation) search, not a record search**: matches a static list of ~40 pages/tabs/deep links (e.g. `Overview`, `Contacts / Clients`, `Call Logs`, `Tasks`, `Appointments`, `Claims`, `Reports`, `Chats -> Email`, `Team -> Permissions`, admin pages), each with `keywords`.
- Scoring: exact label 100, startsWith 80, includes 60, keyword equal 45 / startsWith 35 / includes 20, path 10, category 5; top 10; sorted by score.
- Popover `w-80`, header `Matching Pages & Tabs` + `{n} result(s)`; rows = icon tile, label, path (11px muted), category pill (`Workspace`, `Revenue & Insights`, `Customizations`, `Settings`, `Admin`); active row blue; mouse hover sets active. Empty: `No matching pages or tabs for "<q>"`. Enter navigates and clears.
- Result popover only shows once the user has typed.
- **RCM.MA must add real record search (claims, patients, payers) as a second group, but keep this look and the Ctrl K behaviour.**

### Notifications
- Bell (`w-9 h-9`, 22px icon) with tooltip `{n} unread notification(s)` or `Notifications`; dark badge shows count, `9+` cap.
- Popover `w-[380px]`, anchored under the bell, `rounded-2xl shadow-2xl`: header `Notifications` + blue unread pill; actions `Mark read` (tooltip `Mark all as read`), trash (`Clear history`), X; segmented filter tabs `All` (default), `Unread` (count), `Reminders` (amber count of reminders pending for me). Body `max-h-[380px]`, `divide-y`.
- Item: 32px icon tile by type (task = blue CheckSquare, chat = emerald MessageCircle, billing = amber Receipt, reminder = amber BellRing, system/default = slate Bell), bold title (truncate), mono timestamp (`Just now`, `10 minutes ago`, `Yesterday`), unread = `bg-blue-50/30` + blue dot, message `line-clamp-2`. Click = mark read, close, navigate to `link` (e.g. `/tasks?id=tsk-001`, `/chats`).
- Reminders tab: cards with `For you` pill, status pill (`Done` emerald / `Overdue` red / `Pending` amber), client name link, date + `· by {creator}`, dark `Mark Done` (toast `Reminder marked as done`), @mention comment input (`Add comment...`, send icon, toast `Comment added to reminder`), last 2 comments shown.
- Footer strip (dismissible per session via `mantra_dismiss_push_footer`): `Get alerts while MantraAssist is open in the background` + `How?` (explains Settings -> Notifications) + `Got it`.
- **Live popup** (`NotificationPopup`): fixed top-right (`top-4 right-4 w-[356px]`, z 99999) card with green check icon, title, `Just now`, one-line truncated message, `Click to open notifications ->`, 60-second auto-dismiss with a bottom progress bar, **pauses on hover**, click opens the popover, X dismisses. Fired by `addNotification()`; respects per-module settings (`isModuleNotificationAllowed`) and also sends a native browser notification.
- Types: `task | chat | billing | reminder | system`; shape `{id, type, title, message, timestamp, read, link, module, meta}`.

---

## 8. Patterns RCM.MA must copy (prioritized)

**P0 - identical on day one**
1. Page skeleton: `#fafafa` canvas, `px-10/12 py-8 space-y-7`, PageHeader portaled into the top bar (title + (i) subtitle tooltip + `How <Page> Works` button), then one PageTopBar card, then the table.
2. PageTopBar anatomy and order: modes/scope dropdown (left), search with in-input blue filter chips + `✕ Clear all` + `{n} results found`, round icon Import/Export, dark pill primary action with `+`, optional gear. Same placeholders style (`Search <things> by a, b, or c...`).
3. `TableComponent` exactly: navy gradient uppercase header, 32px rows, `#F1F5F9` hover / `#E8F0FE` selected, checkbox col + hamburger action col, selection banner (`{n} rows selected` + `Clear selection` + bulk buttons), pagination (`Rows per page` 20/50/100, `Showing a-b of N`, First/Prev/Next/Last, `Page x of y`), sticky totals footer, edge scroll chevrons, spinner `Loading...`, exact empty-state sentences.
4. Row actions in a portaled menu (not hover icons); dangerous items red; hide/disable per row. Row click opens the entity (drawer or `/entity/:id` page), identifier cell is a link.
5. Filter panel: 720px popover opened from search focus; left `Presets` rail with live counts, right 2-col fields, `+ Add field`, `Restore default fields`, `Save filter`. For RCM claims, presets = claim stages / worklists (e.g. `Needs you`, `With insurer`, `Rejected`, `Settled`, using the existing plain-language statuses from `plainStatus()`).
6. Sonner toasts, `top-right`, with the copy conventions in section 6; native-confirm wording for deletes (but implement as a proper dialog).
7. Segmented stage bar for workflow stage inline in tables, click-to-advance with a toast `Moved to "<stage>"` and required-field interception.
8. Detail UX: right drawer with `Cancel` / `Save Changes`, Esc closes, tabs with count badges (Overview, Notes, Documents, Invoices, Calls pattern -> Overview, Notes, Documents, History, Payments for a claim). Full-page detail for the main entity (`/claims/:id`) with `Back to <List>` link, code in mono, stage pill, progress ring.
9. Notification system: bell + badge (`9+`), 380px popover with All/Unread/Reminders, mark-all-read, clear, deep-link `link`, 60s top-right live popup that pauses on hover, `addNotification()` + event bus + per-module opt-out.
10. Global quick-jump search with `Ctrl K` and the same scoring; extend with record results.

**P1 - needed for a believable claims workspace**
11. Overview recipe: tab strip of dashboards (defaults not deletable, `+` creates custom, delete with confirm), filter pills row (`Date:` All time/Today/Yesterday/Last 7 days/Last 30 days/This month/This quarter, plus Reset) that **actually filter**, KPI tile grid (4-up, tabular numbers, colour-coded subtitle), 2-up chart cards (Recharts, `CHART_PALETTE`, dark tooltip, footer with data points/total), `Add Metric` modal (KPI / Graph / From Reports), pinned reports, Active Tasks + Recent Notifications half-cards. Reuse MA's `Money waiting on insurers` / `Claims needing you` row as the first tiles.
12. Reports: template vs custom table, viewer modal with calculated metrics -> chart -> table, bar-click drilldown with `Filtered: "<x>" x` chip, `AND/OR` condition logic, `Export CSV Dataset`, `Pin to Overview`, `Duplicate` to edit a template, builder with Reporting Period -> Columns -> Sort -> Filters -> Chart sections and live preview.
13. Export modal (xlsx default / csv, from-till dates, field picker with search, validation toasts) and Import drawer (CSV / Webhook / Integration tabs, sample template download).
14. Create flows: quick-create modal for lightweight records (task) with `Advance settings` escalating to the full drawer; primary-button gating with a clear toast when prerequisites are missing.
15. Tasks as the claims team's work queue: table with CATEGORY, STAGE bar, TASK NAME, RESPONSIBLE (`Name +N more`), ASSIGNED BY, OBSERVERS, DEADLINE, CHECKLIST (`x/y`) columns; `All Tasks` / `Templates` tabs with badges; `All Categories` dropdown; detail page with checklist progress ring, Start / Mark as done, Important star, Share.

**P2 - improve on MA (allowed, keep the look)**
16. Add what MA lacks but a claims team needs: persisted column customizer (`tableId` key), real sortable headers (add chevron icon in the header, keep fonts), server-side pagination, saved views (user-saved presets with `Save filter`), URL-synced search/filters/page/tab, filter operators for numeric/date fields (reuse the report operator vocabulary: equals, contains, is between, greater/less than), task board and calendar views via a `viewToggles` icon tray (the component already supports it), task comments, working dashboard date filters, skeleton rows instead of spinner.
17. Keep MA's gaps out of RCM only if they hurt: single-row delete without confirm, cosmetic filters, unused calendar day/week state, header-name inconsistencies (Title vs UPPER case in header strings; CSS uppercases anyway, so pass Title case).

**Keep identical in style (not behaviour)**: Outfit/DM Sans/JetBrains Mono, tabular-nums, sharp-cornered tables inside rounded-xl toolbars, dark navy primary, blue `#1456f0` only for links/active, `+ Add Field` as grey text button, pills for status (emerald/amber/red/blue/violet/slate tones as in `plainStatus()`).
