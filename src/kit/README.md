# RCM.MA UI kit (MantraAssist look)

Adapted copies of MantraAssist (MA) components. Markup and classes are identical to MA, MA-only dependencies
(auth, org, sidebar contexts, help tooltips, sonner, cva, radix) were removed. Source of truth for the look:
`C:\MantraAssist\MantraAssist\DESIGN.md` (read-only). Import from `../kit` (alias `@/kit` also works).

```tsx
import { PageHeader, PageTopBar, ChevronStageRibbon, TableComponent, DrawerShell, toast } from "../kit";
```

## Design rules (follow these blind)

- Canvas `#fafafa`; surfaces are flat white `bg-white rounded-2xl border border-[#E2E8F0] shadow-xs`. NO glass, blur, aurora, gradients on cards, hover-lift, count-up, page-enter animation. Motion only for drawers and dropdowns.
- Navy is the focal colour: active nav `#1E293B`, table header gradient `#181e25 -> #2c3e50`, primary buttons `#1E293B`. Brand blue `#1456f0` only for links, focus rings, active tab underline. Selected row `#E8F0FE`, row hover `#F1F5F9`.
- Fonts: Outfit for titles, column headers, labels in toolbars (`style={{ fontFamily: "Outfit, sans-serif" }}`); DM Sans body; JetBrains Mono (`font-mono`) for IDs, policy numbers, amounts, phone numbers. Numbers in tables/amounts: `tabular-nums` (global default), right-aligned amounts `text-right font-mono`.
- Text sizes are small: body `text-xs`, nav `text-[13px]`, card title `text-xs font-bold uppercase tracking-wider text-[#1E293B]`, form label `text-[11px] font-bold uppercase tracking-wider text-[#475569]`.
- Table rows are `h-[32px]`: put only one-line content in cells (Badge, text, mono id). Never multi-line cells.
- `+ Add Field` / `+ Add Section` are subtle slate text buttons bottom-right (`AddFieldButton`, `AddSectionButton`, or `SectionCard onAddField`). NEVER blue pills.
- Page title does not render in the page: kit `<PageHeader>` portals it into the 48px top bar.
- Sidebar section names: WORKSPACE, REVENUE & INSIGHTS, CUSTOMIZATIONS, SETTINGS (never "Billing & Insights" / "Automations").

## Page skeleton (copy from MA Claims.tsx)

```tsx
export default function Something() {
  return (
    <div className="min-h-screen bg-[#fafafa]">
      <div className="px-10 sm:px-12 py-8 w-full space-y-7">
        <PageHeader title="Claims" subtitle="One-line help shown as an (i) tooltip" actions={<Button size="sm">Export</Button>} />
        <ChevronStageRibbon mode="filter" ... />
        <div>
          <PageTopBar isBottomPanelAttached ... />
          <TableComponent ... className="border-t-0" />
        </div>
        <DrawerShell isOpen={...} onClose={...} title="..." > ... </DrawerShell>
      </div>
    </div>
  );
}
```

Pages own their padding. Legacy (not yet rebuilt) pages are wrapped by `legacy()` in `src/routes.tsx`; when you rebuild a page, remove its `legacy(...)` wrapper there.

## Components

### PageHeader `{ title, subtitle?, actions?, children? }`
Portals title (+ `(i)` tooltip from `subtitle`) and `actions` into the shell top bar (`#topbar-page-header`). Renders nothing in place. One per page. (`components/ui.tsx` also exports an older inline `PageHeader`: do not use it in new pages.)

### PageTopBar (search / filters / views / primary action card)
Props (all optional): `modes` + `activeMode` + `onModeChange` (segmented toggle on the left: `{id,label,icon?,badge?}`), `leftElement`, `showSearch`, `searchQuery`, `onSearchChange`, `searchPlaceholder`, `activeFilters: {field,label,values[]}[]` (blue chips inside the search box) + `onRemoveFilter(index)` + `onClearAllFilters`, `resultsCount`, advanced filter panel opened on search focus: `filterPresets: {id,label,count?,isActive?,onClick}[]` (left list), `presetsTitle`, `filterFields: {id,label,type?: "text"|"select"|"multiselect", options?, value, onChange, render?}[]` (2-col grid), `onSaveFilter`, `onRestoreDefaultFields`, `customFilterModalContent`; right side: `viewToggles: {id,label,icon,isActive,onClick}[]`, `showFilterToggle`/`isFilterOpen`/`onToggleFilter`, `onImport`, `onExport`, `secondaryActions`, `primaryAction: {label,icon?,onClick} | ReactNode` (navy `#1E293B` pill), `afterPrimaryAction`, `isBottomPanelAttached` (square the bottom so a table sits flush under it).
```tsx
<PageTopBar isBottomPanelAttached searchQuery={q} onSearchChange={setQ} searchPlaceholder="Search patient, claim #, policy..."
  filterPresets={QUEUES.map(x => ({ id: x.key, label: x.label, count: n[x.key], isActive: view === x.key, onClick: () => setView(x.key) }))}
  viewToggles={[{ id: "table", label: "Table", icon: <List className="w-4 h-4" />, isActive: true, onClick: () => {} }]}
  primaryAction={{ label: "New claim", onClick: openNew }} />
```

### TableComponent<T>
`data`, `columns: {id, header, render?(row,i), accessorKey?, align?: "left"|"center"|"right", width?, minWidth?, maxWidth?, defaultVisible?}[]`, `getRowId(row)` (defaults to `row.id`), `onRowClick(row)`, `rowClassName(row)` (RCM addition: highlight the open row, e.g. `"bg-[#E8F0FE]"`), `rowActions: {label, icon?, onClick(row), isDanger?, disabled?, hidden?}[] | (row)=>[...]` (hamburger menu), `enableSelection` (checkbox column, default true), `selectedIds`/`onSelectionChange` (controlled `Set`), `bulkActions: {label, icon?, onClick(selectedIds), isDanger?}[]` (banner above header), `enableColumnCustomization` (gear: show/hide/reorder, default true), `pagination` (default true), `defaultRowsPerPage` (20; options 20/50/100 via `pageSizeOptions`), `emptyMessage`, `isLoading`, `renderFooter`, `actionIcon: "menu"|"dots"`. Align is auto "right" for headers containing amount/price/total/balance/fee/rate and "center" for "status".
```tsx
<TableComponent data={rows} onRowClick={(c) => nav(`/claims/${c.id}`)} columns={[
  { id: "id", header: "Claim", render: (c) => <span className="font-mono">{c.id}</span> },
  { id: "amount", header: "Amount", render: (c) => <span className="font-mono">{fmtMoney(c.amount, c.currency)}</span> },
  { id: "status", header: "Status", render: (c) => <Badge tone="blue">{c.stage}</Badge> },
]} />
```

### ChevronStageRibbon (pipeline stage bar)
`stages: {id, name, color?, count?, ...}[]`, `activeStageId`, `activeStageName`, `onStageClick(stage, index)`, `onAddStage`, `showAddButton`, `extraContent`, `mode: "progress" | "filter"`.
- `mode="progress"` (MA default): process ribbon inside a record (stages before the active one filled; Won/Lost stages collapse into one outcome block with a picker).
- `mode="filter"` (RCM addition): pipeline filter bar. Every stage is its own chevron with a `count` badge, only the active (selected) one is coloured, clicking calls `onStageClick`. To filter the table, keep `activeStageId` in state/URL and toggle it off when the same stage is clicked again.
`CHEVRON_PALETTE` has the MA stage colours.
```tsx
<ChevronStageRibbon mode="filter" stages={STAGES.map((s, i) => ({ id: s.key, name: s.label, count: counts[s.key], color: CHEVRON_PALETTE[i % 8] }))}
  activeStageId={stage} onStageClick={(s) => setStage(stage === s.id ? undefined : String(s.id))} />
```

### SegmentedStageBar
Tiny per-row progress segments (18x8px) for a table cell. `stages`, `currentStageId` | `currentStageName`, `onStageSelect?`, `interactive?`. Use in a column to show where the claim is in the pipeline.

### DrawerShell
Right drawer portaled to body, closes on Esc / backdrop / navy tab on its left edge. Props: `isOpen`, `onClose`, `title`, `subtitle?`, `icon?` (blue-50 square) or `avatar?` (e.g. `<EntityAvatar label="Asha Verma" />`), `size: "md"(580px, default) | "lg"(680px) | "xl"(760px)`, `width?` (raw class override), `headerRight?` (status Badge, `DrawerCancelButton`, `DrawerSaveButton`), `ribbon?` (a `ChevronStageRibbon mode="progress"`), `tabs?` (`<DrawerTabs tabs={[{id,label,count?}]} active onChange />`), `bodyClassName?` (default `p-5 space-y-5 bg-slate-50/50`), `footer?`.
Body = stack of `SectionCard`s ending with `AddSectionButton`.
```tsx
<DrawerShell isOpen={!!open} onClose={close} size="lg" avatar={<EntityAvatar label={c.patient} />} title={c.patient} subtitle={`${c.id} · ${c.service}`}
  headerRight={<><Badge tone="green">Settled</Badge><DrawerSaveButton onClick={save} /></>}
  ribbon={<ChevronStageRibbon stages={stages} activeStageId={c.stage} />} tabs={<DrawerTabs tabs={TABS} active={tab} onChange={setTab} />}>
  <SectionCard title="Basic info" onAddField={addField}><FieldGrid>...</FieldGrid></SectionCard>
  <AddSectionButton onClick={addSection} />
</DrawerShell>
```

### SectionCard `{ title, actions?, onAddField?, className?, children }`
Card with GripVertical + uppercase title; `onAddField` renders the subtle bottom-right "+ Add Field".
### AddFieldButton / AddSectionButton `{ onClick, label? }`
Exactly DESIGN.md section 5.

### FieldInputRenderer / FormField / FieldGrid
`FieldDef = { id, label, type: "text"|"number"|"date"|"select"|"multiselect"|"textarea"|"checkbox"|"currency"|"email"|"phone", options?: (string|{label,value})[], placeholder?, required?, currency?, readOnly?, helper?, span?: 1|2 }`.
`<FieldInputRenderer field value onChange disabled />` renders only the input. `<FormField ... />` adds the uppercase label (+ helper). `<FieldGrid cols={2}>` lays them out. Also exported: `INPUT_BOX`, `INPUT_TEXT`, `FIELD_LABEL` class strings to build custom inputs with the identical look.

### PillTabs `{ tabs: {id,label,count?,icon?}[], activeTab, onChange(id), layoutId?, size? }`
Navy sliding pill tabs. Use `layoutId` unique per instance when two are on a page.
### Modal `{ isOpen, onClose, title, headerAction?, footer?, maxWidth?: "sm"|"md"|"md-plus"|"lg"|"xl"|"2xl"|"custom-field", zIndex? }`
(Note: the legacy `Modal` in `components/ui.tsx` uses `open` instead of `isOpen`.)
### Button `{ variant: "primary"(navy gradient)|"blue"|"secondary"|"outline"|"ghost"|"destructive", size: "sm"|"md"|"lg"|"icon", loading? }` (pill). `PillButton { variant: "navy"|"primary"|..., size, icon?, iconPosition?, loading? }` adds spring hover. `DrawerCancelButton` / `DrawerSaveButton` are the rounded-xl drawer buttons.
### Tooltip `{ text, placement?: "top"|"right"|"bottom"|"left", children }` portal tooltip.
### Badge `{ tone: "gray"|"blue"|"green"|"amber"|"red"|"navy"|"violet", dot?, className? }` status chip (`text-[11px] font-bold px-2 py-0.5 rounded-full`). `EntityAvatar { label }`.
### MetricCapsuleRow `{ items: {label, value, subLabel?, icon?, onClick?, isActive?, valueColor?}[] }`
42px KPI capsules, 4 per row. Use instead of big stat tiles. `MetricCapsule` is the single item.
### toast(text, "ok"|"info"|"error")
One host (`ToastHost`) is mounted by Layout. Bottom-right white card.

## Legacy helpers in components/ui.tsx
Still exported and restyled flat: `Card` (use `title` for the uppercase title), `Tile`, `Chip` (same tones as Badge), `Button` (`.btn` classes), `Segmented` (MA mode toggle), `Modal`, `PageHeader` (inline), `EmptyState`, `Bar`, `ReadinessBar`, `Avatar`, `SlaChip`, `BallChip`, `MoneyLines`, `CountUp` (no animation now), `Reveal` (plain div), `useLocalState`. CSS classes `.field`, `.btn`, `.btn-primary|dark|ghost|sm` still work (rounded-xl, navy primary). `.glass`, `.glass-strong`, `.lift` are aliases for the plain white card. Prefer the kit in new code.

## Shell and routes (`components/Layout.tsx`, `nav.ts`, `routes.tsx`)
- 48px top bar: logo area (aligned with sidebar), page-title slot, global case search (Ctrl K), "Viewing as" demo role switcher, "Linked to MA" pill (from `useLinkStatus`), bell, user menu (reset demo). Sidebar 256px / 68px rail with round collapse trigger (state in localStorage), clinic switcher on top (All clinics + `CLINICS`; sets `useApp().clinicId`), accordion sections, persona card at the bottom.
- Sidebar (filtered by `canSee(persona, path)` from `data/permissions.ts`): WORKSPACE: Home `/`, Claims `/claims`, Clinics `/clinics`, Payers & TPAs `/payers`. REVENUE & INSIGHTS: Reports `/reports`. CUSTOMIZATIONS: Automations `/automations`, Sections & Fields `/fields` (team lead only). SETTINGS: Team & SLAs `/settings?tab=team`, Templates `/settings?tab=templates` (team lead only). Definition lives in `SIDEBAR` in `nav.ts`; the Claims item shows an SLA-breach count badge.
- Routes: `/` Home, `/claims/:id?` ONE route rendered by `pages/Claims.tsx` (drawer opens when `:id` is present, no remount), `/clinics`, `/payers`, `/reports`, `/automations`, `/fields`, `/settings` (reads `?tab=team|sla|templates|regions`). `/queues?q=KEY&who=ID` redirects to `/claims?view=KEY&who=ID` (queues are filter chips on Claims; `QUEUES` in `data/queues.ts` supplies the keys). Old links still used by legacy pages: `/claims?clinic=`, `/claims?stage=`, `/claims?ball=`: Claims should honour them.
- Role gating: `canSee` in `data/permissions.ts` (route guard is in Layout). Executives/TPA no longer have `/queues`; they see Home, Claims, Payers. New permission `canEditFields(persona)` (team lead) for Sections & Fields.
- `useApp()` gives `{ clinicId, persona }`; filter cases by `clinicId !== "all"`.
- Drawers: `DrawerShell` z-index 600, tooltip/menus portal above; keep one drawer open at a time.
