# MA Study 02: Sections, Custom Fields and Drawers

Source: C:\MantraAssist\MantraAssist (read-only study). Paths below are relative to `src/app` unless noted. Line numbers are approximate (+/- a few lines).

Stack: React/TS (Vite), Tailwind, lucide-react, sonner toasts. No backend: all state is localStorage/sessionStorage with CustomEvent sync.

---

## 0. The core mental model (why a lookalike "doesn't work like MA")

MA has ONE per-module registry for fields and ONE for sections (`context/FieldRegistryContext.tsx`, ~3570 lines). Everything else is a view over it:

1. Schema layer (global per module, all records): field definitions and section definitions. Edited in Settings > Sections / Fields, Admin console, and from inside any record drawer.
2. Layout layer (who sees which field in which section): registry `section.fieldKeys` plus `field.sectionId`, then per-record / per-org / per-user overrides (`customSections`, `visibleFieldKeys`, `overview_section_layout_<sectionId>`, org layout templates).
3. Value layer (per record): values keyed by field `key` (`fieldValues[key]`).
4. Gating layer: `required` + `requiredStages` enforced when a record moves stage (RequiredFieldsModal), not on plain save.

Creating a field from inside a drawer writes to layer 1 (all records of that module get it in the registry). Adding it to a section writes only to layer 2 (see section 4).

---

## 1. Field type catalogue and config

### 1.1 Modules (`FieldModule`)
client (UI label "Contact"), process, appointment, call, service, organization, deal (alias of process), teamMember, scribe, invoice, claim. `ALL_MODULES` excludes deal and scribe. `normalizeModuleKey` maps aliases (e.g. "insurance & claims" -> claim). Settings tabToModule (Settings.tsx ~1802): organization, clients->client, call-logs->call, processes->process, appointments->appointment, forms->appointment, team->teamMember, services, invoices, claims.

### 1.2 Storage-level input types (`FieldInputType`, FieldRegistryContext.tsx:37-73)
- Primitives: text, string, email, tel, textarea, richtext, date, date_time, time, number, money, link, whatsapp_link, yes_no, rating.
- Composable: list_select, list_open, new_list, group, group_repeatable, table, crm_bind.
- Media: signature, drawing, drawer, file.
- Legacy aliases: select, multiselect, list, user, formula, resource. `sanitizeFieldDefinition` (~2603) normalizes select/multiselect/list to list_select + `selectionMode`.

### 1.3 Admin picker (what a user can choose) - `CONSOLIDATED_FIELD_TYPES`, pages/admin/components/AdminFieldDrawer.tsx:138-180
Four groups:
- Text & Content: Text, String (formula-concatenation of other fields), Phone Number, Email, Link / URL.
- Numbers & Dates: Number, Money / Currency, Date & Time, Rating / Score.
- Options & Logic: List (-> new_list), Yes / No.
- Advanced & Media: Group Field (composite: Table or Group view), Link to Mantra Entities (crm_bind), Media Attach (file), Digital Signature.
`whatsapp_link` and `user` exist in the type system but are not in the picker. Settings table label map also shows "Open List" and "User / Member".

`computeEffectiveInputType` maps picker choice to stored type: Text -> text/textarea/richtext (by mode); Date & Time -> date/time/date_time (by capture); Group -> table or group_repeatable; List -> list_select/multiselect; Media -> file.

### 1.4 `FieldDefinition` (FieldRegistryContext.tsx:507)
Common config:
| Option | Property | Notes |
|---|---|---|
| Label | `label` | "Field Name *", only hard-required input |
| Key | `key` | auto-slug on CREATE only: lowercase, spaces to `_`, strip non `[a-z0-9_]`. No uniqueness check in `addCustomField` |
| Required | `required`, `requiredStages` | `["all"]` = every stage; else stage names |
| Placeholder | `placeholder` | auto-suggested per type; hidden for composite and signature |
| Help text | `tooltip` | UI label "Tool tip", placeholder "e.g. Enter the client's official registered legal name" |
| Default | `defaultValue` | incl. `DynamicDateDefault` (today / fixed + offset); edited via FieldInputRenderer `mode="admin_default"`; hidden for signature, media, lists |
| Validation | `validation` (string) | only a free string (used by seeds for email/phone). NOT enforced by the renderer |
| Visibility | `showAlways`, `userVisibility` (Active/Disabled), `visibilityType` all/department/user + `visibleToUserIds`, `visibleToDepartmentIds` | admins see everything |
| Read-only | `permissions.canEdit === false` | `isClientReadOnly` when !isAdmin && editing; system fields open as "System Field" read-only |
| Permissions | `permissions {canHide, canEdit, canAdd/canAddOptions, canDelete}` | |
| System vs custom | `source` system/custom/template, `createdIn` admin/client | admin-created -> template/admin; tenant/in-record -> custom/client |
| Scoping | `scopingRules` {industryCategory, industries, locations, entities}, `processIds`, `contactCategories` | empty contactCategories = global; all four standard categories = universal |
| Sharing | `isReusable`, `reusableModules` | field appears in other modules |
| Section | `sectionId` | carried through, not editable in the field form |

Per-type config:
- Text: `textConfig {textMode short|paragraph, maxChars, richText}`. Labels: "Short Text (Single Line)" / "Paragraph (Multiline)", "Max Characters (Optional)" (e.g. 255), "Rich Text Editor" toggle. maxChars is stored but not enforced in the renderer.
- String: `formulaConfig.template` with `{key}` placeholders (structure builder).
- Number / Money: `numberConfig {min,max}`, `currency` (default "INR"; symbols for INR USD EUR GBP JPY AED SGD CAD AUD CHF CNY BRL), `formulaConfig.terms`, "Apply Formula". Renderer clamps on change, snaps on blur, shows "Allowed range: a to b".
- Date & Time: `dateConfig {capture date|time|both, dateFormat, timeFormat 12h|24h, timezone, minDate, maxDate}`; native inputs with min/max.
- Rating: `maxRating` 3/5/10, default 5 ("3/5/10 Stars").
- Phone: `phoneConfig {showCountryCode, showFlags, numberFormat default "(XXX) XXX-XXXX"}` with `COUNTRY_CODE_OPTIONS` and `formatPhoneNumberByMask`.
- Media: `mediaConfig {mediaType, acceptedFormats, maxFileSizeMB default 10, allowMultiple, maxFiles}`. Runtime renderer for `file` is only a dashed placeholder box (no real upload). Signature drawing pad lives in DraggableOverviewSections ("Draw signature / sketch here...").
- Group (composite): `compositeDisplayMode table|group`, `tableColumns/subFields` (SubFieldConfig), `minEntries`, `maxEntries` ("Minimum N entries required", "Max Reached (N)", "Add Entry"), `primarySubFieldId`, `groupBindingConfig` ("Primary Driving Field" / "Secondary Dependent Field").
- CRM bind (`crm_bind`): `crmBindConfig {sourceModule, displayField, secondaryDisplayField, selectionMode, primaryKeyField, isPrimaryLookup}`. Bindable modules (components/fields/useCrmBindOptions.ts): Clients, Call Logs, Processes, Appointments, Services, Invoices, Insurance Claims, Organizations, Team Members, AI Scribe. Live-refreshes on store events; "stages" display field expands process stages and can be driven by another field.
- List (`list_select`, legacy): `listConfig {valueType, inheritedFieldKey, allowSearch, sortOrder (manual|alphabetical_asc|alphabetical_desc|recent), liveLinkedFieldKey, allowCustomOptions, selectionMode single|multiple}`, `listBindConfig` open_list | table | crm | field | group. "Add options if not available" (allowCustomOptions) writes new options back to the registry via `updateCustomField`.
- New List (`new_list`): `newListConfig.sourceMode`:
  - manual/basic_list: static options (CSV import, per-option default, Allow Search, Sorting Order, Selection Type, "Link it with the value").
  - option_list/advanced_list: `optionList {sourceCompositeFieldKey, columns[{isPrimary,isDisable,isEditable}]}` sourced from a group field.
  - advance_2: `advanceListId` into `localStorage["mantra_advance_lists_v1"]` (columns typed string|number with Primary/Editable/Disable flags; store `lib/advanceListStore.ts`).
  - Values: basic = string or string[]; advanced/advance_2 = `{selectedRowId, primaryValue, values, overrides}`.

### 1.5 Renderer dispatch (`components/fields/FieldInputRenderer.tsx`, 139KB)
Props: `{field | subField, parentField, value, onChange, mode "runtime"|"admin_default", disabled, isSubField, recordData, rowValues, drivingFilter}`. Order: crm_bind -> CrmBindInput; new_list -> NewListInputRenderer; list_select/select/multiselect/list -> AdminSelect or MultiSelectDropdown; list_open/group_repeatable -> repeatable cards; table -> TableInputRenderer; group -> key/value grid; richtext; textarea; yes_no (Yes/No buttons); number; money (symbol prefix); date/date_time/time; link/whatsapp_link; email; tel (PhoneInputRenderer); rating; file; user (UserInputRenderer); fallback text.

---

## 2. How sections are defined and read

### 2.1 Types
`SectionDefinition` (FieldRegistryContext.tsx:596): id, title, description, module, `fieldKeys[]` (ordered), source (system/custom/template), createdIn, showAlways, userVisibility/visibilityType, `permissions {canHide, canEdit, canAddFields, canDelete}`, scopingRules, processIds, contactCategories, isReusable/reusableModules, iconName (unused).

### 2.2 System vs custom
- System sections: static `SYSTEM_SECTIONS` (line ~2165), never stored in the section registry. Examples: client "General Information", "Company & Role", "Processes & Pipeline", "Lead Qualification", "Client Account Details", "Supplier Logistics", "Vendor Compliance & SLA", "Custom Fields"; process "Process Information", "Timeline & Deadlines", "Custom Parameters"; appointment "Appointment Details", "Client Information", "Custom Fields"; invoice "Client Detail", "Product", "Custom Fields"; service, organization, teamMember, call, scribe equivalents.
- System fields: static `SYSTEM_SEEDS` (line ~1475), negative ids `-(index+1)`. Editing a system field creates an override record (source "system") in the custom registry; `getAllFields` merges overrides.
- Claim seeds (SYSTEM_SEEDS.claim ~2080, SYSTEM_SECTIONS.claim ~2508):
  - sec-clm-details "Claim Details": claim_number (required), service_date (required), billed_amount (money USD), claim_type (new_list basic: "Professional (CMS-1500 / 837P)", "Institutional (UB-04 / 837I)", "Dental (ADA / 837D)"), place_of_service.
  - sec-clm-patient "Patient & Policy Information": client_name (req), patient_dob, client_phone (tel), client_email, payer_name (req), policy_number (req), group_number.
  - sec-clm-billing "Billing & Diagnosis (ICD-10 / CPT)": diagnosis_codes, procedure_codes, provider_npi, prior_auth_number, allowed_amount, paid_amount.

### 2.3 Storage keys and shape
| Key | Content |
|---|---|
| `localStorage["mantra_field_registry_v1"]` | `{[module]: FieldDefinition[]}` custom fields + system overrides; mirrored to sessionStorage `fieldRegistry_v1/v2/v3` |
| `localStorage["mantra_section_registry_v1"]` | `{[module]: SectionDefinition[]}` custom sections; mirrored to sessionStorage `sectionRegistry_v1` |
| events | `mantra_field_registry_updated`, `mantra_section_registry_updated`, legacy `SECTION_REGISTRY_CHANGED`, plus `storage`. Provider `instanceId` sender token prevents loops |
| `ma_contact_categories` (+ `ma_contact_categories_updated`) | Lead, Client, Supplier, Vendor + user-added |
| `mantra_advance_lists_v1` | Advance List 2 datasets |
| `overview_section_layout_<sectionId>` | per-user section layout (fieldKeys, hiddenFieldKeys, fieldWidths, requiredFieldKeys, gridColumns, showAsDropdown) |
| `ma_org_layout_templates_v1`, `ma_user_layout_prefs_v1` (lib/layoutTemplatesStore.ts) | org/user/department layout templates for client, appointment, invoice, process, sidebar; audience me/all/specific |
| `mantra_claim_sections_<orgId or "default">` | claim drawer section layout |
| `mantra_claim_fieldvalues_<claimId>` | claim custom values |
| `mantra_inv_fields_<id>`, `mantra_appt_fields_<id>` | invoice/appointment values |
| `ma_client_overview_sections` + per-client `customSections`, `visibleFieldKeys` | contact layouts |

### 2.4 Read API (context)
- `getAllFields(module)`: custom first, then system with overrides merged. `getAllSections(module)`: system then custom.
- `getFieldsForOrg` / `getSectionsForOrg`: filter by organization scope (`isFieldMatchingOrg`/`isSectionMatchingOrg`; system always matches; process matching bidirectional id/name/slug via `isProcessMatchingAssignment`; contact category via `isFieldMatchingContactCategory`).
- Write API: `addCustomField` (assigns key to `sectionId` if given; no key uniqueness check), `updateCustomField` (override for system fields; propagates option renames to linked lists), `deleteCustomField` (also strips the key from every section's `fieldKeys` in that module), `addCustomSection`, `updateCustomSection` (maps only custom sections: silent no-op for system sections), `deleteCustomSection`.
- `useFieldRegistry` has a fallback when no provider.

### 2.5 How a page reads it (Contact example, pages/ClientProfile.tsx)
`DEFAULT_CLIENT_SECTIONS` (sec-client-details "Contact Details" [name, contact_type, email, phone, location, country]; sec-company-details "Company & Professional" [company, role]) merged by `computeMergedClientSections` with registry custom sections that match org scope and with `field.sectionId`; fallback `ma_client_overview_sections`; re-merges on registry events. Claim drawer: `DEFAULT_CLAIM_SECTIONS` (ClaimDetailDrawer.tsx ~83-130) + `getSectionsForOrg("claim", org)`, `sec-clm-custom` filtered out.

### 2.6 Ordering, collapse, drag
Engine: `components/profile/DraggableOverviewSections.tsx` (152KB), used by Contact, Process, Appointment, Invoice, Claim, Service drawers. `OverviewSection {id,title,description,isCustom,fieldKeys,hiddenFieldKeys,fieldWidths full|half,requiredFieldKeys,gridColumns (default 2),showAsDropdown (collapsed by default),permissions,processIds,scopingRules,source}`.
- Section header: grip (drag sections; toast "Sections reordered"), uppercase title with pencil rename (Enter/Esc; toast "Section renamed"), description, chevron ("Collapse section"/"Expand section"), gear "Customize layout & fields", trash "Delete section" (calls `deleteCustomSection` registry-wide; shown if `canHide` and (custom or >1 sections); toast `Section "X" deleted`).
- Fields drag between sections (toast "Field reordered"); only custom sections persist via `updateCustomSection`.
- Fields not in the org-filtered registry (and not system keys) are not rendered; `isFieldVisibleToCurrentUser` applies visibilityType. Empty states: "No fields in this section yet" (+ "+ Add Field") and "All fields in this section are currently hidden".
- Field row: uppercase 11px label, red `*` if required, amber "Required" badge if in `highlightRequiredKeys`, tooltip icon, "fx" badge for formula fields. Hover: gear menu (admin: Configure > "Marked as required" with "Required on Stages", "Fill with AI Scribe", visibility scope; "Advanced Settings" opens AdminFieldDrawer with `hideAdminControls`; "Hide" removes from this section only, toast `Field "X" hidden`; "Show always") and X "Remove field from section" (if `canHide !== false`).
- `CustomizeLayoutModal`: title "Customize Layout" "(only visible to you)", "Number of Columns" (1-12), "Collapsed by default", "Drag items to reorder how fields appear for you.", "Reset to default" (toast "Layout reset to default"), Cancel, "Save Layout" (toast "Layout saved successfully"). `ChooseLayoutControl` + `resolveEffectiveLayout` apply org/user/department layout templates for client/appointment/invoice/process.
- Formula fields recalc in a `useEffect` over `fieldValues`.

---

## 3. Settings > Sections / Fields admin UI (pages/Settings.tsx, 632KB)

Route `/settings/sections-fields` (aliases `custom-fields`, `layout`); tab render ~7391-7870; drawer mounts ~12580-12615; "Add Contact Category" modal ~12617; state ~1838-2010. Sidebar group SETTINGS > "Sections / Fields".

- `PageTopBar` mode tabs: "Fields" | "Sections".
- Entity select: Organizations, Contact, Call Logs, Processes, Appointments, Services, Invoices, Insurance & Claims, Forms, Team.
- Contact only: category select (Lead/Client/Supplier/Vendor/"+ Add Category").
- Search placeholders "Search fields..." / "Search sections...". Filter presets: All Fields, Required Fields, Text Fields, Dropdowns & Choices. Primary button "Add Field" / "Add Section".
- Fields table: columns Label, Key, Type (System/Template/Custom badge), Field Type badge, Required/Optional. Row actions: "Edit field" (hidden for system), "Copy key" (toast `Copied key "..."`), "Delete field" (confirm `Delete field "X"?`, toast "Field deleted"). Bulk "Delete Selected" skips system rows with toast "Selected fields are system fields and cannot be deleted". Empty: "No fields found for this entity."
- Sections table: columns Section, Type, Fields ("N field(s)"), Description. Row actions "Edit section" (offered for system rows too, but save is a silent no-op) and "Delete section". Empty: "No sections found for this entity."
- No drag-reorder of sections/fields in the Settings list; ordering is done inside the Section drawer (field list) and inside record drawers (section order).
- Hosts `AdminFieldDrawer` and `AdminSectionDrawer` with `isAdmin={false}` -> source "custom", createdIn "client", Admin Control block (Scope Rules, Permissions) hidden.
- Admin console (`pages/admin/AdminCustomFields.tsx`): tabs Fields / Sections / Layouts; module tabs Contact, Call Logs, Processes, Appointments, Services, Invoices, Insurance & Claims, Organizations, Team Members; extra Scope column; delete via `deleteTarget` modal; scribe seed fields protected (lock icon, "View Details (Protected)"); row click edits; drawers use `isAdmin` true (source "template"); Layouts tab is largely a static mock.
- "Show on create": there is no explicit flag. `showAlways` ("Display the field in the form even if it is not filled in.") is the closest; whether a field is on a create form depends on it being in a section.
- Unused legacy in Settings: `newFieldData`, `FIELD_TYPE_MAP`, `showAddFieldModal`. Mojibake in labels (e.g. "List (Open Â· Tags)") is a file-encoding artifact for "List (Open · Tags)".

### 3.1 Add/Edit Field drawer (pages/admin/components/AdminFieldDrawer.tsx, 344KB)
Props: field, initialModule, sections, isScribeSeed, isAdmin, hideAdminControls, lockModule, lockCategory, initialCategory, initialContactCategory, zIndex (10001), activeProcessId/Name, processStages, onClose, onSaved, onHide.

Layout: see section 5.1. Body order:
1. Module multi-select (blue chips, "(Shared across N modules)"; cannot deselect the last; `lockModule`).
2. Workflow selector for process/appointment/invoice/claim: "{Process|Appointment|Invoice|Claim} Workflow", Select All / Deselect All, "All (N) Workflows Selected".
3. Contact Category (client only; default "Lead"; "+ Add Category...").
4. Field Name * (placeholder "e.g. Policy Coverage"); key auto-slug.
5. Field Type picker (grouped; `lockCategory`).
6. Type-specific panels (section 1.4).
7. Placeholder. 8. "Tool tip". 9. Default Value configurator with Clear link.
10. Collapsible "Field Settings" (badges Required / Show always / Shared (N)): "Required field" checkbox (tooltip "Users must provide a value before saving records.") + "Required on Stages" checklist with All Stages toggle; "Show always"; User Visibility toggle (Active/Disabled) scope All Users / By Department / By User; Admin Controls only if `isAdmin && !hideAdminControls && initialModule !== "client"`: Scope Rules (`AdminScopingRulesEditor`) + Permissions (Hide / Edit / Add Options / Delete).

Footer buttons: Cancel (or "Close" if read-only), optional Hide (`onHide`), Delete (`window.confirm('Are you sure you want to delete "X"?')`, toast `Field "X" deleted`), primary "Create Field" / "Save Changes" (dark #111827, disabled while label empty). Title: "New Field" / "Edit Field" / "System Field" (subtitle "System · Non-deletable"). Scribe-seed amber warning banner.
Rules: delete allowed if isAdmin or `canDelete !== false`; hide allowed if `canHide !== false`.
Nested drawers: "create new field" inside composite/list config opens at zIndex+20; Advance List drawer at zIndex+30.
There is NO section picker in the field form: membership is set from the Section drawer or in-record "Add Field".

### 3.2 Add/Edit Section drawer (AdminSectionDrawer.tsx)
Same 540px right drawer, 220ms slide, Esc closes; X button in header (not floating). Subtitle "Sections group fields in record overview profiles"; title "New Section" / "Edit Section".
Body: Module multi-select; Contact Category (client); Process workflow selector; Admin Control (admin only: Scope Rules; Permissions Hide/Edit/Add/Delete); Section Name * (placeholder "e.g. Insurance Details", error "Section name is required."); Description (optional, "Briefly describe what this section contains"); "Fields in this section (N selected)" with "+ Add fields" popover ("Available Fields" filtered by contact category, scope rules, process; label plus mono key), drag-reorder list with grip + trash; empty state `No fields added yet. Click "Add fields" above.`; collapsible "Global Rules" (admin) / "Section Settings": Show always, User Visibility, team-member visibility picker (non-admin).
Footer: Cancel, "Create Section" / "Save Changes". Payload: source template/custom, `fieldKeys`, `reusableModules`, `processIds`, `contactCategories`, `permissions {canHide, canEdit, canAddFields, canDelete}`.

---

## 4. In-drawer "+ Add Field" / "+ Add Section"

DESIGN.md section 5: both are subtle grey text buttons, bottom-right of the container (`text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline`, `Plus` icon, no blue pills).

- "+ Add Field" (per section, DraggableOverviewSections) opens `SelectFieldsModal` (components/help/FieldManager.tsx): centered 520px modal, max-h 82vh, backdrop z 9999/10000; title "Select Fields"; search "Search {module} fields..."; collapsible groups per module (CONTACT, ...); contact-category dropdown "Category: ..."; "Process:/Workflow: All Processes/All Workflows" dropdown; 2-col checkbox grid with red `*` for required; per-group "Create Field" button; footer "N selected", "CANCEL", "APPLY"; toast "Fields updated". "Create Field" opens `CreateFieldModal` = thin wrapper of `AdminFieldDrawer` (default `isAdmin` true -> source "template"/createdIn "admin"; claim and team-member drawers pass `isAdmin={false}`); `onCreated` appends the new key to the selection.
- "+ Add Section" (bottom right next to Choose Layout) opens `AdminSectionDrawer` with `isAdmin={isUserAdmin}`; toast `Section "X" created`. A legacy `handleCreateSection` path exists (toast "Please enter a section name") that auto-opens the field picker.
- Does it add to the schema for all records? Creating a field: YES, it is added to the module registry (global). Applying fields to a section: updates only that layout. For Contacts it is saved per client (`customSections`, `visibleFieldKeys`); for registry custom sections it updates `section.fieldKeys` (global); claim drawer persists to org-level `mantra_claim_sections_<org>`. Creating a section from a record drawer registers it in `mantra_section_registry_v1` for the module (global), but record data is per record.
- Claim drawer quirk: "Configure Sections" dropdown on Overview tab has "Add Registered Fields", "Create Custom Field", "Add New Section"; new/selected fields are appended to `sections[0]` (no section choice).
- TeamMemberDrawer (components/TeamMemberDrawer.tsx): uses the same registry, `SelectFieldsModal` (`onlyModules=["teamMember"]`), Edit/Delete section icons, toasts "Fields updated", "Field removed", "Section removed", and sets `hasUnsavedChanges`.
- FormBuilder (pages/FormBuilder.tsx ~369, 2229) can create registry client/appointment fields inline (`addCustomField`, sets `sourceFormId`), toast `Custom field "X" created and added`, "Link to Registry Field" mapping.

---

## 5. Drawer anatomy and interaction rules

### 5.1 Admin field/section drawers
- Fixed overlay, backdrop `bg-black/40` (click closes), Esc closes (keydown listener ~2105).
- Panel 540px (max 100%), 100vh, right-anchored, `slideInFromRight 220ms cubic-bezier(0.16,1,0.3,1)`, shadow `-4px 0 40px rgba(0,0,0,0.14)`, z-index 10001.
- Floating outside-left dark close button (`-left-10`, 40px, #1E293B, title "Close (Esc)") on the field drawer.
- Header pearl `#FCFCFD`; body scrolls `p-6 space-y-5`; footer sticky (header at ~2540, footer ~6422-6490, save ~2214-2420, validate ~2140).
- Form-style with explicit Cancel / Save Changes; no dirty prompt on close (backdrop/Esc discard silently).

### 5.2 Shared shells
- `components/ui/DrawerShell.tsx`: props isOpen, onClose, title, subtitle, icon, `width` (default "max-w-[70vw]"), zIndex 600, headerRight, tabs, bodyClassName, footer, `isGenerating` (confirm "PDF generation in progress — cancel?"), isModal. Portals to body, locks body scroll, `bg-black/40 backdrop-blur-xs`, `duration-300 ease-out`, floating left close X, pearl header, tab bar, scrollable body (default `p-6 space-y-6`), sticky footer (`p-4 border-t bg-gray-50`).
- `components/ui/drawer.tsx` (CustomSideDrawer): default `sm:max-w-xl`, zIndex 9999, 300ms translate-x slide, unmount after 300ms, Esc closes, backdrop `bg-slate-900/40 backdrop-blur-xs`, floating close `-left-10 w-10 h-10 rounded-l-full bg-[#1E293B]`, header `px-6 bg-[#FCFCFD]`, optional tabs bar.
- `components/ui/Modal.tsx`: centered; sizes sm/md/md-plus/lg/xl/2xl/voice-lib/custom-field (560px); zIndex 10002; Esc and backdrop close; footer right-aligned.
- DESIGN.md section 7 spec for profile drawers: width `w-full max-w-[580px]` (or 540px on laptops), fixed right, header actions Cancel (`px-3.5 py-1.5 rounded-xl border`) and Save Changes (`bg-[#1E293B] text-white`), body `flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50/50`, cards (BASIC INFO ... dynamic custom section cards) and bottom "+ Add Section".

### 5.3 Record drawers (edit-in-place vs form)
- Contact (`pages/ClientProfile.tsx`): fixed panel, backdrop `bg-black/30 z-40` (click closes), panel z-50, `w-[92vw] lg:w-[84vw] xl:w-[76vw]` max 1340px min 780px, bg #F8FAFC; floating left rail (Close X; Check "Save Contact" for new; Send "Send Patient Portal Invite" for existing). Header avatar initials + name + "New Contact" or "email · phone". Tabs: Overview, Processes, Forms, Appointments, Notes, Invoices, Documents, Product/Services (underline active #1456f0). Overview = DraggableOverviewSections (1 or 2 cols by activity-shutter state) + Activity sidebar. Existing contact: edit-in-place, immediate autosave per field via `handleFieldValueChange`; no Save/Cancel, no dirty tracking. New contact: staged until the Check button (`handleSaveNewClient`; only validation "Please enter a client name"; id `CL-###`; toast "Client created successfully!"). Required is not enforced on contact save.
- Claim (`components/claims/ClaimDetailDrawer.tsx`): overlay `bg-black/40 backdrop-blur-xs`, panel 86vw (min 900, max 1500), `slide-in-from-right duration-300`, floating close, pearl header (title `{patient}_Claim_{date}` or "New Insurance Claim"; subtitle "#CLM... · Insurance & Claims"), `ChevronStageRibbon`, tabs Overview / Documents / "CPT & Diagnoses". Create mode: sticky footer "Save as Draft" and "Create Claim". Existing claim: edit-in-place autosave to `mantra_claim_fieldvalues_<id>`, mirroring `client_name`->`patientName`, `billed_amount`->`totalCharge`; `handleSaveExistingChanges` is dead code; Esc is NOT handled.
- Team member (`TeamMemberDrawer.tsx`): `Drawer` maxWidth `max-w-[1020px] w-full`; absolute bottom bar with Cancel and "Save Changes" (shows "Saved" with Check for 2.5s); `hasUnsavedChanges` flag only restyles the button, no close-guard; toast "Profile updated successfully". Remove member uses `window.confirm`.
- Pattern summary: settings/admin drawers = form with Cancel/Save; entity record drawers = edit-in-place autosave (existing) + staged create with explicit Create/Save; team/org drawers = form with Save Changes.

---

## 6. Custom fields in tables, filters, create forms, imports

- Table (`components/ui/TableComponent.tsx`): column customizer is a gear in the header: popover "Customize Columns" / "Toggle visibility and reorder", checkbox per column, up/down arrows (no drag), "Reset", "Done"; guard toast "At least one column must be visible"; state is component-local (not persisted; `tableId` prop exists but unused in what was read); rows 20/50/100. Columns are code-defined per page (Contacts: Name, Email, Phone, Source, Responsible, Last Contact, Activity, Status; Claims: Claim ID, Title, Stages, Client, Insurance Payer, Service Date, Billed Amount). Custom fields do NOT automatically become table columns.
- Filters: Contacts builds its filter-field list from `getAllFields("client")` filtered by org (excluding processes/responsible, plus "Company Size"), so custom fields ARE filterable there. Claims filters are status tabs, payer filter and search only.
- Create forms: custom fields appear in drawer sections (create mode for contact/claim uses the same section engine); Appointments page shows `getAllFields("appointment").filter(source==="custom")` and a field picker (`apptVisibleFieldKeys` in sessionStorage).
- Imports: Contact webhook import field mapper merges `getAllFields("client")` with default fields (name, email, phone, country, processes, stage, responsible, status). CSV import is a simulated stub (toasts "Importing clients from ...", "Sample CSV template downloaded").
- Other consumers of the registry: VariablePickerButton (`{{key}}` or `{{module.key}}` tokens; teamMember uses `teamMember.key`), CustomReportBuilderModal, DocumentSelectFieldsModal, FormBuilder.

---

## 7. Validation and required gating

- Field drawer: only "Field name is required" (inline red) plus toasts "Min Value cannot be greater than Max Value", "Default value (N) cannot be less than Min Value (M)", "Default value (N) cannot exceed Max Value (M)". No duplicate-key check.
- Section drawer: "Section name is required."
- Runtime renderer: number clamps and shows "Allowed range: a to b" / "Value must be between ... (Current: N)"; date shows "Allowed bounds"; composite min/max entries messages. No `maxChars` or `validation`-string enforcement.
- Required gating is by stage, not by save: `lib/processFieldValidation.ts`: `isFieldValueEmpty` (null/undefined, trimmed "", "—", "-", empty array, empty object); `isFieldRequiredForStage` (required AND (no `requiredStages` OR includes "all" OR matches stage name case-insensitively)); `getMissingRequiredProcessFields({module, currentStageName, allFields, fieldValues})` (section-level required was removed).
- `components/deals/RequiredFieldsModal.tsx`: title "Required Fields Needed", badge "N field(s) required", text "To move {client} to stage {stage} in {process}, please complete the required fields below."; per-field input by type (select, yes/no, textarea, date, money, number, email, tel, text); error `${label} is required.`; Cancel; Esc/backdrop close.
- Claims: `handleStageSelect` (ClaimDetailDrawer) and `handleStageChange` (pages/Claims.tsx) call the check; missing fields open the modal; on confirm values persist then `executeStageSelect` runs (`moveClaimToStage`, `appendActivity` stage_update, toast `Claim moved to "X"`). Create claim has no required check beyond what the drawer does; contact save checks only the name.
- Highlighting: `highlightRequiredKeys` marks fields with an amber "Required" badge.

---

## 8. Known quirks (do not copy blindly, but know them)
- `updateCustomSection` no-ops on system sections though UI offers "Edit section".
- Section delete from a record drawer is registry-wide.
- Claim "Add Field" appends to the first section.
- Admin "Layouts" tab is mock; `handleSaveExistingChanges` is dead.
- Required not enforced on contact save; `validation` string and `maxChars` not enforced.
- Admin-created vs tenant-created differ only in source/createdIn and the Admin Control block.
- File/media fields have no real upload.
- Not read in depth: form-builder/* FieldRenderer (types: email, textarea, select, multiselect, checkbox, radio, file, date, time, phone, address, signature, rating, toggle, color, password, html, number, section/page break), FieldInputRendererDemo, sidebarTemplateStore.

---

## 9. How RCM.MA should implement it

Baseline assumed: sections with typed fields stored per claim.

### 9.1 Gap list (priority order)
P0 (needed to "work like MA"):
1. Per-module field registry and section registry separate from record data; system vs custom (and template) with `source`; system fields editable only via override; system sections immutable.
2. Stable `key` per field (auto-slug on create, then immutable; add the uniqueness check MA lacks); values stored by key per claim (`claim.fieldValues[key]`).
3. Full type catalogue and one `FieldInputRenderer` dispatcher (text, paragraph, richtext, email, tel, number, money, date/time, yes_no, rating, link, list with static/dynamic options, crm_bind to patients/payers/providers, group/table, file, signature).
4. Field drawer: 540px right drawer, 220ms slide, backdrop click and Esc close, floating close button, pearl header, sticky footer "Cancel" / "Create Field" | "Save Changes", Field Name required, type picker, per-type panel, placeholder, "Tool tip", default, Field Settings accordion (Required, Required on Stages, Show always, User Visibility).
5. Section drawer: name required, description, ordered field list with add/remove/drag, "Create Section" / "Save Changes".
6. Settings > Sections / Fields page: Fields | Sections tabs, entity select (Claims first), search, filter presets, tables with System/Custom badges, Edit/Copy key/Delete, bulk delete skipping system rows, exact empty states and toasts.
7. Claim drawer renders sections from registry: drag sections and fields, collapse chevron, rename, remove-from-section, per-section "+ Add Field", bottom "+ Add Section" (grey text-button style per DESIGN.md section 5), "Select Fields" modal with Create Field.
8. Required gating on stage change: `requiredStages` + `RequiredFieldsModal` ("Required Fields Needed"), `isFieldValueEmpty` semantics, amber Required badge.
9. Edit-in-place autosave for existing claims and a staged create with explicit "Create Claim"/"Save as Draft", matching MA's drawer behaviour (and decide explicitly about dirty-guard since MA has none).
10. Event-driven sync (registry-updated events + storage event) so Settings changes reflect live in open drawers.

P1:
11. Per-user layout customization (columns 1-12, collapsed by default, reset) and org layout templates.
12. Visibility rules (all/department/user) and permissions (canHide/canEdit/canDelete) with read-only system field view ("System Field", "Close").
13. Scoping rules (by organization/location/process/payer) and contact-category equivalent (claim type / payer).
14. Dynamic defaults (today +/- offset), formula/string fields.
15. Cross-module reusable fields; list option write-back ("Add options if not available").
16. Custom fields as table columns and filters (MA only partially does this; implementing it for claims would exceed MA, but stakeholders will expect it).
17. Import mapping that includes custom fields (MA's CSV import is a stub).

P2 / avoid copying: dead code, mock Layouts tab, silent no-op on system section edit, appending to sections[0], unenforced `maxChars`/`validation`, fake file upload.

### 9.2 Minimal data model for RCM.MA
```
FieldDef { id, module:"claim", key, label, inputType, required, requiredStages?:string[], placeholder?, tooltip?, defaultValue?, options?|optionsSource?, config{...per type}, source:"system"|"custom"|"template", sectionId?, visibility?, permissions?, createdAt }
SectionDef { id, module:"claim", title, description?, fieldKeys:string[], source, order }
Claim.fieldValues: Record<fieldKey, any>
storage: registry keys per module; events on write
```
Reads: `getAllFields(module)` = custom + system(with overrides); `getAllSections(module)` = system + custom; render each section's `fieldKeys` in order, skipping unknown keys; apply user layout overlay last.
Writes: field create -> registry (global); add to section -> section.fieldKeys (global for registry sections) ; delete field -> strip from all sections.
