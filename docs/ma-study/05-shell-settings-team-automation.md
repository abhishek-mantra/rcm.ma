# 05 - MA Shell, Settings, Team, Process/Automation (behaviour spec)

Source: `C:\MantraAssist\MantraAssist` (read-only). Paths below are relative to `src/` unless noted. Line refs are approximate (+/-5) and taken from the files as read. "Real" means wired into the running app; "legacy" means present but unused.

Stack: React 18 + TS + Vite + Tailwind v4, react-router data router (`app/routes.tsx`), sonner toasts, lucide icons. No backend: everything is localStorage/sessionStorage plus `window` CustomEvents used as pub/sub. Fonts: Outfit (titles), DM Sans (body), JetBrains Mono (ids/timestamps). Canvas `#fafafa`, navy `#1E293B`, brand blue `#1456f0`.

---

## 1. Sidebar (`app/components/layout/Sidebar.tsx`, 1539 lines)

### 1.1 Frame and collapse
- Widths: expanded `w-64` (256px), collapsed `w-[68px]`, `transition-[width] duration-300`.
- `collapsed` lives in `SidebarContext.tsx` (plain state, default `false`, NOT persisted; reload = expanded).
- Floating circular toggle at `absolute -right-2.5 top-[60px]`, aria-label "Expand sidebar" / "Collapse sidebar"; hidden while in configure mode.
- Auto-collapse: on entering `/settings*` (Sidebar ~538-545) and on `/process` or `/workflows` (~742-746), so those pages get full width.
- The top-bar brand cell tracks the sidebar width (MainLayout 71-105): 68px shows `Ma-symbol-mark.png` (click expands, title "Expand sidebar"); 256px shows `ma_logo.png` linking to "/".

### 1.2 Org switcher (sidebar header)
- Expanded: card with initial avatar, org name (fallback "Demo Mantra"), ChevronsUpDown. Dropdown header "Organizations", check on current org, toast `Switched to ${org.name}`, footer link "Manage Organizations" -> `/settings/organization`.
- Collapsed: 40px avatar with portaled flyout of the same list.
- See section 6 for what switching does.

### 1.3 Body, accordion, rail
- Expanded body = accordion sections. Header `text-[11px] font-bold tracking-wider` with chevron down/right. Items `text-[13px]`. Active item `bg-[#1E293B] text-white`. Badge = emerald pill `bg-emerald-50 text-emerald-700`.
- Accordion state `expandedSections` is local `useState` seeded from `section.defaultExpanded`; NOT persisted across reload. A section auto-expands when it contains the active path (~729-739). Empty sections are hidden. `settings` section and `settings-security` item are excluded from the main nav (they live under Settings).
- Title fallbacks: id `billing` -> "REVENUE & INSIGHTS", `automation` -> "CUSTOMIZATIONS", else id uppercased.
- Collapsed rail: only items with `visible && isFeatured` (deduped, settings excluded) as 40px icon buttons; active = navy. A "View more" chevron expands the sidebar.
- Rail tooltips: `SidebarPortalTooltip` portaled to `document.body`, z-999999, placed at `rect.right + 10`, dark `#0F172A` with left arrow, optional emerald badge.
- Bottom, collapsed: Settings icon, then user avatar flyout (Profile / Configure menu / Log out).
- Bottom, expanded: "Settings" link -> `/settings/organization` (active when path starts with `/settings`); user card (initials, name, role) whose upward menu has Profile (dispatches `mantra-open-user-profile-drawer`), Configure menu, Log out (`logout()`, toast "Logged out successfully", navigate `/login`).

### 1.4 Default menu (`SidebarMenuContext.tsx` 38-95, `DEFAULT_SIDEBAR_CONFIG` version 9, `defaultStartPage "/"`)
- WORKSPACE (`defaultExpanded: true`; all featured except Resources): Overview `/`, Contact `/clients`, Call Logs `/call-logs`, Chats `/chats`, Process `/deals`, Tasks `/tasks`, Resources `/resources` (not featured), Appointments `/appointments`, AI Scribe `/scribe`.
- REVENUE & INSIGHTS (id `billing`, collapsed): Product & Services `/services`, Invoice `/invoices`, Insurance & Claims `/claims`, Reports `/reports`.
- CUSTOMIZATIONS (id `automation`, collapsed): Workflows `/process`, Automation `/automation`, Knowledge Base `/knowledge-base`, Webforms `/web-forms`.
- SETTINGS (id `settings`, rendered only in Settings left nav): Organization, Team, Sections / Fields, Integrations, AI Voices / Models, AI Receptionist, Audit Logs `/settings/audit-logs`, Notifications, Billing.
- Model: `NavItemConfig {id,label,iconName,path,visible,isFeatured,badge,isWorkflow,workflowId}`, `NavSectionConfig {id,title,defaultExpanded,items}`, `SidebarMenuConfig {sections,version,defaultStartPage,templateId,templateName,isCustomizedByUser}`.
- Persistence key `mantra_sidebar_config_${orgId||"default"}` (SidebarMenuContext ~391). A user's custom layout is kept only if `templateId` matches the resolved admin template AND `isCustomizedByUser`; otherwise the admin template wins. Every mutation sets `isCustomizedByUser: true`. Re-syncs on `SIDEBAR_TEMPLATES_EVENT`, `organizationChanged`, `mantra_organization_changed`, `storage`.
- Mutators: `toggleSectionDefaultExpanded`, `addSection` (inserted before settings), `addToSidebar` (dedupe by id/path, `visible:true, isFeatured:true`), `removeFromSidebar`, `isInSidebar`, `addToWorkspace`.

### 1.5 Active rules (`isPathActive`, Sidebar 586-726)
1. Exact full path+query match, case-insensitive.
2. Items with a query string match on process/workflow param (`doesProcOrWfMatch`), or category / channel / tab params.
3. A generic item (no query) is NOT highlighted when a sibling matches the specific query.
4. `processes`/`deals` match any `/deals*`; `workflows` matches `/process*`; otherwise prefix match.

### 1.6 Plan gating
Each item calls `getWorkspaceFeatureGate(orgId, path, industryCategory)` (`lib/featureGating.ts`). If blocked the click is prevented and `UpgradeFeatureDrawer` opens; "Explore plans" -> `/settings/billing/plans?category=&tier=`. `ROUTE_TO_MODULE`: /calls,/call-logs->telephony; /chats->messaging; /process,/workflows->workflows; /ai-scribe,/scribe->scribe; /payments,/invoices,/claims->billing; /web-forms,/documents->documents. `/` and `/settings*` never gated. A plan's `modules` list is strict.

### 1.7 Configure mode (`isConfiguring`)
- Forces expanded sidebar. Top: "Add Section" (dashed; placeholder "e.g. OPERATIONS", titles uppercased) and "Add Item" (opens `AddToSidebarModal`).
- Per section: rename pencil (on hover), move up/down chevrons, delete (only if id starts `section-` or section empty; items fall to workspace/first section).
- Per item: HTML5 drag-drop between sections (`moveItem`), grip, icon, label (struck through when hidden), gear popover: "Hide from menu"/"Show in menu", "Hide while collapsed"/"Show while collapsed" (star = featured), "Rename page". Empty section shows "Drag items here".
- Footer: `ChooseLayoutControl` (entity `sidebar`), "Reset" (re-applies admin template, saves pref `__standard__`, toast "Sidebar reset to Standard Layout"), "Done" (toast "Sidebar navigation saved").
- `AddToSidebarModal` ("Add to Sidebar"): item name, icon picker (`SIDEBAR_ICON_CHOICES`), searchable grouped page picker: Contacts (per category), Workflows & Processes (per workflow), Appointments tabs, Chats channels, Tasks tabs, Workspace & Revenue, Settings. (`ConfigureMenuModal.tsx` is only used for `getSidebarIcon`.)

### 1.8 Layout templates (per role/user/department)
- Admin templates: `lib/sidebarTemplateStore.ts`, key `mantra_admin_sidebar_templates`; default `tpl-default-global` "Standard Organization Baseline". Shape `AdminSidebarTemplate {id,name,description,isSystem,isActive,defaultStartPage,scopingRules,sections}`. `resolveSidebarTemplateForOrg` scores templates by industryCategory/industry/location rules (global baseline score 0, unconstrained rule 0.1, more constraints higher). Admin UI `pages/admin/AdminSidebarConfig.tsx`. Store auto-migrates (adds Tasks, AI Receptionist, Notifications; strips settings-security/numbers).
- User/org layouts: `lib/layoutTemplatesStore.ts`. Entities `client|appointment|invoice|process|sidebar`. `OrgLayoutTemplate {id,entity,orgId,name,audienceMode "me"|"all"|"specific",userIds,departmentNames,createdBy*,payload,updatedAt}`. Keys `ma_org_layout_templates_v1`, `ma_user_layout_prefs_v1`; event `ma_layout_templates_updated`. User pref `{selectedLayoutId, personalPayload}` keyed `orgId::userId::entity`.
- `isOrgAdminRole`: systemadmin/admin/orgadmin/practice admin/owner/anything containing "admin". Admins see all org layouts; others only those applying to them.
- `resolveEffectiveLayout(entity, orgId, userId, department, isAdmin)` priority: (1) personalPayload, (2) pref.selectedLayoutId (`__standard__` -> null), (3) layout targeted at that user/department, (4) "all" layout, (5) own "me" layout, (6) null = standard. Sidebar applies it once per org/user key (Sidebar 413-431).
- `ChooseLayoutControl.tsx`: upward dropdown: "Standard Layout", "My Saved Layout", org layouts (edit pencil), "Create New Layout" (in-place edit; "Cancel"/"Save Layout"). Save modal "Save New Layout"/"Save Layout Changes": name; "Save for": "Only for Me" / "Organization" / "Choose Users" (users + departments). Validation toasts "Please enter a layout name", "Select at least one user or department".

---

## 2. Top bar

### 2.1 Header (`MainLayout.tsx` 71-114)
- 48px (`h-12 bg-white border-b`). Left: brand cell (see 1.1). Right: `#topbar-page-header` portal slot, then `AIAssistantCapsule`, then `TopBarNotificationBell`.
- `PageHeader.tsx` portals into the slot: title (`text-[15px] font-bold`) + `InfoTooltip` (subtitle as tooltip), global search, page `actions`, and a default "How it works" button (hidden on `/admin` or when custom actions given). Props: title, subtitle, children, actions, onHowItWorks, howItWorksLabel, hideHowItWorks.
- `Header.tsx` (org switcher + bell + profile) is legacy/unused. `OrganizationSwitcher.tsx` also legacy (3-step add-org wizard: Organization Details -> Process Setup -> Integrations Setup).
- Global overlays in MainLayout: profile `TeamMemberDrawer` (event `mantra-open-user-profile-drawer`; member resolved from team store by email/name; fallback "Admin User", admin@mantra.care, SystemAdmin), `TaskNurturePopup`, `HowItWorksModal` (event `open-how-it-works`).

### 2.2 Global search (`TopBarGlobalSearch.tsx`)
- Searches ONLY a static `QUICK_JUMP_ITEMS` list (~50 pages/tabs) in categories Workspace, Revenue & Insights, Customizations, Settings, Admin. Does NOT search records.
- Scoring: exact label 100, startsWith 80, includes 60, keyword exact 45 / prefix 35 / includes 20, path 10, category 5. Max 10 results.
- Keys: Ctrl/Cmd+K focus+open; Up/Down cycle; Enter navigates; Esc closes+blurs.
- UI: pill `h-8 w-64`, placeholder "Search pages, tabs...", "Ctrl K" kbd hint when empty, X when filled; popover `w-80`, header "Matching Pages & Tabs" + "N results", rows (icon, label, path, category chip). Empty: `No matching pages or tabs for "q"`.

### 2.3 Notification bell + drawer
- Bell (`TopBarNotificationBell.tsx`): 22px icon, tooltip `N unread notification(s)` or "Notifications", badge `#1E293B` capped "9+". Opens on window event `mantra-open-notifications-drawer`.
- `NotificationDrawer.tsx` is an anchored dropdown `w-[380px]` (not a side drawer). Header "Notifications" + blue unread count; actions "Mark read" (all), trash "Clear history", close; Esc/outside-click close.
- Tabs: All / Unread (count) / Reminders (pending-for-me count, amber). Row: type icon (task CheckSquare blue, chat MessageCircle emerald, billing Receipt amber, reminder BellRing amber, else Bell), title, mono timestamp, blue dot if unread, 2-line message; unread bg `bg-blue-50/30`. Click: markAsRead, close, `navigate(item.link)` (patient portal remaps /tasks,/chats).
- Empty: "No notifications" / "You're completely caught up with all updates."
- Reminders tab: @mention reminders from client activity: "For you" chip, Done/Overdue/Pending badge, client link, "Mark Done", comments with mention input.
- Footer strip: "Get alerts while MantraAssist is open in the background", "How?" (-> Settings > Notifications), "Got it" (sessionStorage `mantra_dismiss_push_footer`).
- Model (`types/notification.ts`, `lib/notificationsStore.ts`): type `task|chat|process|billing|system|reminder`; fields id,type,title,message,timestamp,read,link,module,meta{taskId,conversationId,clientId,invoiceId,reminderId,targetUserId...}. Key `mantra_notifications_store`; events `mantra-notifications-updated`, `mantra-new-notification-popup`. `addNotification` stores only if `isModuleNotificationAllowed(module)`, fires popup + browser push.
- Popup (`NotificationPopup.tsx`): top-right toast `w-[356px]`, 60s auto-dismiss with progress bar, pauses on hover, click opens drawer.
- Seeds: "New Task Assigned" (/tasks?id=tsk-001), "New Message in Clinical Staff Group", "Task Review Requested", "Monthly Billing Reconciled".
- Preferences (Settings > Notifications, `NotificationsSettingsTab.tsx`, `lib/notificationSettingsStore.ts`, key `mantra_notification_settings_v1`): card "Notification Preferences" - "Choose what you're notified about and where. Changes save automatically and apply to this organization." + "Reset to defaults" (all on; toast "Notification preferences reset to defaults."). Card 1 browser push (request permission; toasts "Desktop push notifications enabled!" / "Notifications blocked by browser. Please allow in browser site settings."). Then one emerald switch per module (default all ON): appointments, billings, calls, chats, clients, dashboard, documentTemplates, integrations, knowledgeBase, processes, settings, tasks, webForms, each with a description line. Type aliases map task->tasks, chat->chats, billing->billings, process->processes, system->settings.

---

## 3. Roles, permissions, team

### 3.1 Auth and gating (what is really enforced)
- `context/AuthContext.tsx`: `user{id,name,email,role,department,permissions}`; default Admin User / admin@mantra.care / `SystemAdmin` / Administration. Resolved from URL `?memberId=`/`inviteUser`/`teamMemberId` (invite flow), else sessionStorage `user_data`, else localStorage. `switchUser`, `setRole`, `login`, `logout`.
- ONLY hard gates: `SettingsGuard` (`components/auth/SettingsGuard.tsx`): `role === "SystemAdmin"` else redirect "/" with toast "Access restricted: Settings requires System Admin privileges."; and plan feature gating (1.6). `ProtectedRoute` -> /login. Everything else (module Read/Add/Edit scopes) is STORED but barely enforced; `lib/permissions.ts` (`canDoAction`, `canAccess`, scope `own` compares `user.id === record.assignedToUserId`) is effectively unused.
- "View only" patterns: role `roleType: "observer"` (label "Observer (View & Monitor)"), `isReadOnly` prop on drawers, `PermissionSelect isObserver` mode disables create/delete/write.

### 3.2 Permission model (`types/permissions.ts`)
- `ActionScope = inherit|deny|own|role|department|all`; `ACTIONS = read, add, edit, delete, export, import`.
- `ItemPermissions` modules: clients, processes, calls, chats, knowledgeBase, settings, processSettings, webForms, appointments, services (+ optional aiScribe, billings, contacts, dashboard, documentTemplates, integrations, tasks). Dynamic overrides `processInstances[processId]` and `stageInstances["processId_stageId"]`.
- `Role {id,name,description,department,roleType "responsible"|"observer",isDefault,permissions}`. Stored in sessionStorage `settings_roles`.
- Seed roles (`RolesPermissionsDrawer.tsx` ~522+): Admin (default, all modules all), Manager (default, operational: read/add/edit/export/import all, delete own; settings denied), Specialist, Reception, Sales, Agent, "Auditor / Observer" (observer: "View and monitor all workflows and stages without create or delete permissions").
- `RolesPermissionsDrawer.tsx` (2112 lines, 50% width, 2 steps). Step 1 "Module access": columns Entity, Read, Add, Update, Delete, Export, Import, Automation; modules -> pipelines -> stages each inherit/override. Modules: Appointments, AI Scribe, Contacts, Invoice, Tasks, Processes, Calls, Chats, Clients, Dashboard, Documents, Document Templates, Integrations, Knowledge Base, Settings, Web Forms. Scope options: "All records" / "Department" / "Roles" / "Own only" / "Access denied" (ranks deny0 < own1 < role2 < department3 < all4; Update/Delete cannot exceed Read). Step 2 "Field access": module + pipeline selector; per field Inherit / Hidden / Read-only / Editable.
- Placeholders: name "e.g. Clinical Executive", description "e.g. Can oversee workflows and processes". Toasts "Permission Name is required.", `Permission "x" created/updated successfully.`
- Settings > Team > Permissions table: PERMISSION NAME, ACCESS TYPE ("Observer (View & Monitor)" amber / "Responsible (Full Access)" emerald), DESCRIPTION; row actions "Edit Permission", "Delete Permission" (hidden for isDefault/admin); primary "Create Permission".
- Legacy: `ManageTeamMember.tsx` (`PermissionLevel none|view|write|all` over dashboard, clients, calls, processes, numbers, billing, webhooks, settings); `AdminRolesPermissions.tsx` presets full/standard/viewOnly/blank; `config/navigation.ts` items may carry `roles?`.

### 3.3 Team store (`lib/teamStore.ts`)
- `TeamMember {id,name,email,phone,role,department,departments[],assignedDepartments[{department,role}],status:boolean,invitationStatus "pending"|"accepted",organizationId,canBookAppointments,calendarConnected,connectedCalendar,availability,daysOff,assignedServices,permissions,locations}`.
- Keys `mantra_team_members`, `settings_allUsers`; event `mantra_team_members_updated`; BroadcastChannel `mantra_team_chat_channel`. `cleanLegacyMembers` dedupes. Upsert by email or name (`addTeamMemberToStore`). Seeds: Admin User (Admin, Administration), Akshita Sharma (Ophthalmologist, Clinical Operations), Alice (Senior Surgeon, Customer Support), Charu Arora (Physician, Clinical Operations).

### 3.4 Team tab (Settings.tsx ~5380-5520)
- `PageTopBar` modes: Users (count) / Departments (count) / Permissions (count). Search placeholders "Search users..." / "Search departments..." / "Search permissions...". Filter presets "All Team Members", "With Department"; filter fields "Name / Email", "Department". Primary action "Add User" / "Create Department" / "Create Permission". Gear circle opens `TeamOrgChartDrawer` ("Organization & Team Flowchart").
- Users table columns: NAME (blue link -> drawer), DEPARTMENTS (purple chips, "+N more", "Unassigned"), EMAIL, CREATED AT, STATUS (Active/Inactive pill), CREDITS, USAGE BALANCE; checkboxes. Row actions: "Copy Invitation Link", "Edit", "Make Administrator"/"Remove Administrator", "Remove".
- Departments table: DEPARTMENT NAME, DESCRIPTION, ASSIGNED USERS chips; actions "Assign Users", "Edit Department", "Delete Department"; empty "No departments found. Click 'Create Department' to add one."

### 3.5 Invite (`components/team/AddTeamMemberDrawer.tsx`)
- Title "Add Team Member", subtitle "Fill in the details below to add a new user". Fields: Name* ("Enter team member name"), Email* ("Enter email address"), department + role selectors (roles from `settings_roles`, default "Admin"), checkbox "Allow appointment booking for this team member", "Available Locations" (required if booking allowed).
- Validation toasts: "Please fill in all required fields", "Please enter a valid email address", "Please select at least one available location for appointment booking".
- Save: member created `status:false, invitationStatus:"pending"`; link `${origin}/chats?memberId=${id}&invite=1` copied; toast `Team member "x" added & invitation link copied!` with "Copy Link". Success view: "Team Member Invited" / "Invitation Sent Automatically!", "Direct User Invitation Link", "Copy Link"/"Copied!", "Open in New Tab", "Done". Button "Add Team Member"/"Adding...".

### 3.6 Profile / member drawer (`components/TeamMemberDrawer.tsx`, 2527 lines; also the sidebar "Profile")
- Tabs: Personal Info, Calendar, Availability & Days Off (only if `canBookAppointments`), Services, Security (`SecurityTab`). Left identity card with "ADMINISTRATOR" badge; actions "Reset password", "Resend invite" (if Invited/inactive), "Suspend account"/"Reactivate account", "Remove team member".
- Personal Info "BASIC INFO": FULL NAME, EMAIL, PHONE, GENDER, DATE OF BIRTH, DEPARTMENTS, LANGUAGE, COUNTRY, TIMEZONE, STATUS (Active/Inactive switch); custom fields/sections through `FieldRegistry` (module `team`) with "+ Add Field"/"+ Add Section". `CORE_TEAM_KEYS` ~374. Defaults role Admin, dept Clinical Operations, gender Male, language English, country USA, timezone UTC, status true. Save toast "Profile updated successfully". Header Cancel / Save Changes. Drawer `max-w-[580px]`, 9x9 navy avatar, emerald status pill (DESIGN.md s7).

---

## 4. Settings navigation and pages (`pages/Settings.tsx`, 13103 lines)

- Routes (all inside `SettingsGuard`): `settings`, `settings/:tab`, `settings/:tab/:subtab`, `settings/billing/:subtab`, `settings/team/:id` (ManageTeamMember, legacy), `billing`.
- Layout: "hanging" left nav `w-60` (collapsible to `w-[64px]`, toggle `-right-2.5`), white `rounded-2xl`, sticky. Items come from the sidebar config `settings` section ordered by SETTINGS_ORDER (settings-org, team, sections, integrations, voices, reception, audit, notifications, billing) with a fallback list. Content has `PageHeader` with "System Admin" badge + "How it works".
- `mapPathToTab`: team/users/roles->users (roles sets team sub-tab), billing/plans/payments/credit-usage/transactions/overview->billing, voices/voice-config->voice-config (sub models|voices), reception->reception, numbers->integrations(telephony), sections-fields/custom-fields/layout->custom-fields, integrations, audit-logs, notifications, default organization.
- Page titles/subtitles:
  - Organization: "Manage organization details, profile, timezone, and business settings"
  - Team: "Manage team members, roles, access permissions, and invites"
  - Billing: "Manage subscription plan, invoices, payment methods, and credit balance"
  - AI Voices / Models: "Configure AI receptionist voice, language models, and speech parameters"
  - AI Receptionist: "Configure kiosk branding, persona, self-service toggles, and receptionist terminals"
  - Sections / Fields: "Manage layout, custom fields, and client profile schema"
  - Integrations: "Connect your CRM, calendar, electronic health record, and external tools"
  - Audit Logs: "View detailed activity and security audit trail across your organization"
  - Security: "Configure security, authentication policies, and spam call protection"
- Anatomy per page:
  - Organization: `OrganizationDetailDrawer inline`: pill tabs general / availability / security (capitalized, segmented). General has card sections (`rounded-2xl border-[#E2E8F0] p-5 shadow-xs`) "BASIC INFO" (ORGANIZATION LOGO, ORGANIZATION NAME, INDUSTRY CATEGORY, INDUSTRY, LOCATION), billing block (Billing Address, BILLING CONTACT NAME/EMAIL), reorderable sections with per-section "edit" -> section drawer. `handleSaveOrganization` validates name and email. Availability = weekly Monday..Sunday hours. Security = MFA ("Preferred MFA Method").
  - Team: section 3.4.
  - Sections / Fields (~7391): `PageTopBar` modes Fields | Sections; entity select: Organizations, Contact, Call Logs, Processes, Appointments, Services, Invoices, Insurance & Claims, Forms, Team; contact category select with "+ Add Category"; search "Search fields..." / "Search sections..."; presets "All Fields", "Required Fields". Field editor has "Marked as required" + "Required on Stages" (see 5.5).
  - Integrations (~7936): `PageTopBar` with integration type dropdown and search; `IntegrationConfigDrawer`, `MailboxAccountsSection`.
  - AI Voices / Models (~7007): Models | Voices segmented toggle, 20 default voices, emerald toggles.
  - AI Receptionist (~8280): `ReceptionSettingsTab`.
  - Billing (~5550+): subtabs overview / plans / payments / credit-usage / transactions (credit usage: team-usage, credit-transactions, how-it-works).
  - Notifications: section 2.3.
  - Audit Logs: section 7.
- Tables follow DESIGN.md: header gradient `from-[#181e25] to-[#2c3e50]`, rows `h-[32px]`, hover `#F1F5F9`, selected `#E8F0FE`, pagination 20/50/100, cards `rounded-2xl border-[#E2E8F0] p-5 shadow-xs`.
- `PageTopBar` (`components/layout/PageTopBar.tsx`) is the universal list toolbar: left modes/leftElement, search input with filter tags and "Clear all", presets popover (Presets title, "Add field", "Restore default fields", "Save filter"), view toggles, "Filters" toggle, Import / Export icon buttons, secondary actions, primary action.

---

## 5. Process / Workflow / Automation

### 5.1 Workflow page (`pages/Process.tsx`, 8029 lines; store `lib/useProcessStore.ts`)
- Title "Workflow", subtitle "Design how your AI receptionist behaves at every step, from greeting to hand-off", badge "Workflow Architect", actions "Test Process", "How Workflow Works". (Docs/PRD differ: entity is a DROPDOWN not a pill; multiple processes per entity allowed.)
- `PageTopBar`: entity dropdown (`ENTITY_TABS` 1113-1119): client "Processes", appointment "Appointments", invoice "Invoices", insurance "Insurance & Claims", task "Tasks". Search "Search processes...". Presets "All Processes", "Active Processes", "Draft Processes". Primary action per entity: "Add Workflow", "Add Appointment Workflow", "Add Invoice Workflow", "Add Insurance & Claim Workflow", "Add Task Workflow". Export modal "Export Processes".
- Layout: left `w-80` list of process cards (expand to draggable stage list: edit, add-after, remove); right panel with process view and stage view.
- Process view: editable name/description, "Temporary Disable" toggle, pipeline ribbon in 3 categories (In Progress / success / lost) of `ChevronStageItem` (drag to reorder). Empty: "No stages defined for this process yet" with "+ Add Sequential Stage", "+ Add Final Stage". Partition line "Possible last stages".
- Stage view: segmented "General" | "Automations" (count badge), stage-name chip, "Add Automation", delete (Lock icon tooltip "Predefined stage cannot be deleted" when predefined, else trash). General tab: Action select (e.g. "Reach Out To The Client", "No Action"), outbound source, collapsible "When to move to this stage" (placeholder "Define the conditions or criteria for moving to this stage..."), "Enable Calling" toggle + call trigger drawer, Chatbot toggle, portal/receptionist toggle, caller pitch (single vs comprehensive).

### 5.2 Stage and process model (Process.tsx 82-139; useProcessStore ~107)
- `Stage`: id, name, description, status, color, `systemCategory`, `isSystemCategoryRequired`, `isPredefined`, `isInitial/isFinal`, `stageCategory "in_progress"|"success"|"lost"`, `stagePosition "initial"|"intermediate"|"final"|null`, `intentTrigger/intentLabel`, `endPipelineOnReach`, `nextProcessTransitions[{targetProcessId,targetStageId,autoMove,condition,endCurrentProcess}]`, `workflowSteps`, `enableCalling`, `enableChatbot`, etc.
- `Process`: id, name, description, `entityType (client|appointment|invoice|insurance|claim|task)`, stages, scoping (industryCategory, industry, locations, rules), `permissions {canHide,canEdit,canAdd,canDelete}`, `source system|template|custom`, `draft`. Storage `process_store_processes`, event `processStore_updated`.
- `REQUIRED_SYSTEM_CATEGORIES` (useProcessStore ~381): client []; appointment [booked, rescheduled, completed, cancelled]; invoice [draft, paid, void]; insurance [draft, submitted, paid, failed]; claim [draft, submitted, paid, denied]; task [created, completed, overdue]. `isStageDeletable`: >=1 stage must remain, predefined cannot be deleted.
- Default claim process "Claims Management": Draft (#64748B), Submitted (#3B82F6), In Review (#8B5CF6, not required), Paid (#10B981, final), Denied (#EF4444, final). Insurance "Insurance and Claims": Draft & Intake (#64748B), Coverage Verified (#06B6D4), Submitted (837P) (#3B82F6), Under Review (#F59E0B), Paid & Settled (#10B981, success, final), Denied (#EF4444, lost, final). Appointment "Appointment Flow": Booked, Reminder, Completed, Reschedule, No-show. Invoice "Billing & Invoicing": Draft, Payment recorded, Paid, Overdue. Task "General Tasks": Task Created, Task Started, Task Completed, Task Overdue.

### 5.3 Add / edit / delete / reorder stage
- Add: modal "Create Stage" - Stage Name* (placeholder "e.g. Initial Outreach"), Description ("Describe what happens in this stage..."), Stage Color presets (`STAGE_PRESET_COLORS`). Name required, toast "Please enter a stage name". Defaults: red #EF4444 for lost, green #10B981 for success. `handleAddStage` (~3340-3430) placement: after chosen stage (`insertAfterStageId`) or at front for "initial"; lost stages to the end, success before first lost, in-progress before any outcome stage.
- Edit: "Edit Stage" modal (rename/recolor/reorder, allowed even for predefined stages).
- Delete: modal "Delete Stage". Required/predefined: lock, "Predefined Workflow Stage", "can be renamed, recolored, or reordered", Close only. Others: "Replacement stage for existing records:" select, "This action cannot be undone", destructive "Delete Stage"; toast "Stage removed".
- Reorder: drag in left list or on the ribbon.

### 5.4 Stage automations tab (`components/process/StageAutomationsTab.tsx`)
- Empty state "No Automations for {stage}", button "Add Stage Automation". Table: Automation Name, Trigger ("On Stage Entry"/"On Stage Exit" or a global rule badge "Updates to this stage"), Actions / Workflow, Status (toggle), Actions (edit/delete; toast "Stage automation deleted"). Rules for the stage come from `stageRules` (global rules whose trigger or target is the stage via `getStagesTargetedByAutomation`).
- Add/edit opens `FlowBuilderDrawer` (75vw; Esc closes; discard-confirm if the snapshot changed).

### 5.5 Required fields per stage
- Fields in `FieldRegistryContext` (`FieldDefinition` ~589): `required`, `requiredStages?: string[]` (stage names; "all" = every stage), `processIds`, `module`. Configured in Sections/Fields (`DraggableOverviewSections.tsx` ~1295-1345): "Marked as required" checkbox, "Required on Stages" multi-select with "All stages" toggle and "N of M" counter; toasts "Field marked as required/optional".
- `lib/processFieldValidation.ts`: `getMissingRequiredProcessFields({module,processId,processName,currentStageName,allFields,fieldValues})` -> `MissingRequiredField[] {key,label,sectionId}`; `isFieldRequiredForStage` case-insensitive on stage name; empty = undefined/null/""/"-"/"—"/[]/{}.
- Enforced on stage move in Deals (`handleUpdateLogStage` ~1710-1800), Appointments, Invoices, Claims, ClientProfile and detail drawers. Missing -> `RequiredFieldsModal` "Required Fields Needed" with Cancel / "Save & Move Stage"; on confirm the stage updates and toast "Stage moved to X with required fields saved". Table rows show a red "missing required" count badge with AlertTriangle (click opens modal).

### 5.6 Automations page (`pages/Automation.tsx`, 688 lines)
- `PageHeader` title "Automations", subtitle "Visual rule engine connecting lifecycle events directly to pipeline actions.", action "How Automations Work".
- 4 stat capsules (click filters): TOTAL AUTOMATIONS (n; "N paused"/"all active"), ACTIVE (n live), RUNS THIS WEEK (rules with lastRunAt within 7d; "7d total"), FAILED (health failed; "Needs action"/"All healthy").
- `PageTopBar`: search "Search rules, events, triggers..." (name, trigger label, description); presets All Rules / Active / Paused / Failed with counts; primary action "New Rule".
- Table (`tableId automation-rules-table`, 15 rows/page): Name (34%, with description), Trigger (24%; "Stage: X" if stage-scoped, else catalogue label), Activity (18%; "N runs", "Last: date" or "Never executed"), Last Updated (14%), Status (10%; switch aria "Enable automation"/"Disable automation"; track `bg-gray-900`). Row actions "View / Edit Rule", "Delete Rule" (confirm `Delete rule "x"?`, toast "Rule deleted"). Row click opens editor. Empty: "No automation rules found. Click 'New Rule' to create one."
- Rules visible: product-level (admin) rules only if scope matches org (category/industry/location).
- Editor = `AddAutomationDrawer` (flow builder). Create errors toast `err.message || "Failed to create rule"`; update "Failed to update rule". Header: editable name/description (placeholder "Automation name", "Explain what this automation accomplishes..."), save toast `Automation "x" saved as active|draft`; help "How Flow Builder Works".

### 5.7 Flow builder and catalogues
- Rule model (`lib/useAutomationStore.ts`): `AutomationRule {id,orgId,name,description,entityType,trigger{event,label,source,params},conditions[{id,field,op,value}],delay{value,unit},action{type:"moveToStage",processId,stageId},actions:WorkflowStep[],enabled,graph,lastRunAt,health "ok"|"failed"|"needs_attention",healthMessage,scoping,source product|custom|template,createdIn admin|client}`. Key `mantra_global_automation_rules_v1`, event `mantra_automation_rules_updated`. CRUD `createRule/updateRule/deleteRule/toggleRule`. Seed "Patient Check-In -> Care Journey".
- Triggers in the picker (`FlowBuilderTab.getTriggerCatalogItems`): Process Created/Updated, Client Created/Updated, Appointment Created/Updated, Invoice Created/Updated, Call Created/Updated, Task Created/Updated (each with "Fires when ..." description), plus Stage trigger: category + When entry|exit. Step-level triggers (`StepDetailDrawer`): "On Stage Enter", "On Stage Exit" (lanes On Stage Entry / In Call / Post Call).
- Runtime event catalogue (`EVENT_CATALOG`): client created, intent_matched, call_ended, entered_stage; appointment booked, rescheduled, cancelled, completed, no_show; invoice created, sent, viewed, partially_paid, paid, overdue, voided; insurance eligibility_checked, verified, failed; claim created, submitted, accepted, denied, paid; task created, updated, assigned, status_changed, completed, overdue.
- Flow nodes (`NODE_CATEGORIES`): Logic & Routing (Condition, Wait / Delay, Update to stage); Create CRM Entities (Create Appointment, Create Contact, Create Process, Duplicate Process, Create Task); Records & Billing (Generate Invoice, Generate Document); Communication (Send Email, Send SMS, Send WhatsApp, Send App Notification); Data & Assignment (Field Update, Assign Responsible, Webhook). Also Parallel branches.
- Step catalogue drawer (`StepCatalogDrawer`, "Add Action Step", "Choose an action to add to this automation flow", 55vw): categories All, Workflow Logic, Records, Communication, Data & Assignment, Webhook. Steps: Update to stage, End Workflow, Schedule Appointment, Generate Invoice, Generate Document, WhatsApp, SMS, Email, Field Update, Assign to a Human, Webhook Automation.
- Step detail (`StepDetailDrawer`): Trigger, Execution (Instant / Wait / In Parallel; "Wait runs this step only after the previous one finishes. Parallel runs it at the same time as other steps."), Delay (value + unit), connect-after predecessor, condition cases builder (AND/OR; field rules, intent rules In Call only). `WorkflowStep` (`types/workflow.ts`): id,name,stepKey,trigger,executionType,delayValue/Unit,connectAfterId,params,cases,branches,kind action|wait|condition|parallel,enabled,isFixed.
- Validation: `validateRuleEntityTarget` (a rule may move only to stages of its own entity; check-in client<->appointment allowed; errors `Entity mismatch: X rule cannot move records to Y process.`, `Target stage ... not found`); `checkRuleCycle` blocks "A rule cannot move to the exact stage that triggered it".
- Execution timing: `automationExecutionEngine.executeWorkflowSequence` runs steps in order, parallel branches concurrently, with delay (ms..month), logging `StepExecutionLog {stepId,status completed|skipped|failed,durationMs,error}`.

### 5.8 What happens on a stage move
1. UI calls move (e.g. `Deals.triggerStageMoveAutomation` ~1108 / `handleUpdateLogStage`), after required-field check (5.5).
2. `logStageMove({orgId,recordType,recordId,from/to stage id+name,processId/Name,cause{type manual|rule|intent|import|webhook, ruleId, ruleName}})` (useAutomationStore ~567-600): stores to `mantra_stage_moves_log_v1` (latest 500), event `mantra_stage_moves_updated`; emits on `eventBus`: `stage.entered`, `${recordType}.entered_stage`, and `stage.exited` (if from-stage). Also `appendActivity({type:"stage_change"})` for the timeline.
3. `ruleEngine.initializeRuleEngine` (subscribes to all bus events, skips ones with `causeRuleId`) -> `executeRulesForEvent` (`lib/ruleEngine.ts` 159-1040): `MAX_CHAIN_DEPTH = 10`; event-name normalisation; stage filter via `triggerStageId`/`triggerProcessId`; per rule: loop guard (`visitedRules`), idempotency key `recordId:ruleId:eventId` (cache 2000), entity-target validation (failure -> health "failed"), conditions (`equals,not_equals,contains,not_contains,starts_with,ends_with,greater_than,less_than,gte,lte,is_empty,is_not_empty`) + `trigger.params.triggerConditions`.
4. Top-level `moveToStage` logs a move with cause rule, then syncs entity via `appointmentService/invoiceService.moveToStage` or `moveClientToStage`. Then steps run in order: condition (gate), fieldupdate, update_to_stage, generate_invoice, generate_document, scheduleappointment, send_payment/send_invoice (default channel whatsapp).
5. On success `lastRunAt` + `health "ok"` saved; cascade emits `${recordType}.entered_stage` with `causeRuleId` at depth+1.
6. History/undo: `getStoredStageMoves`, `undoStageMove(id)` marks reverted and rolls entity stage back (appointments, invoices). `StageMovementTimelineModal` renders the history.
- Emitters: appointmentService, invoiceService, tasksStore, ClientProfile (field.updated, client.updated), patient check-in (client.checked_in).
- PRD principles: one door for stage changes, idempotent stage entry, cause tracking, loop guard + save-time cycle check, failures never undo facts (Failed + Retry), records store `currentStageId`.

---

## 6. Org / clinic switching (`context/OrganizationContext.tsx`)
- Org fields: id, name, industryCategory, industry, locations, country, currency, email, phone, status Active|Inactive, aiProvider (LiveKit|Dograh). Seeds: "Eye Mantra New" (eye-mantra), "Demo Mantra Care" (demo), "Heart Care Clinic" (1), "Zenith Wellness & Yoga" (2), "Skyline Realty Group" (3), "Apex Auto Care" (4).
- Keys `mantra_organizations_v1`, `mantra_active_org_id_v1`, `active_organization_name`, session override `mantra_org_session_override_v1`.
- `setActiveOrganization` dispatches `organizationChanged`, `mantra_organization_changed`, `storage`, `clientsStore_updated`, `processLogs_updated`, `mantra_appointments_changed`, `ma_services_changed`, `ma_knowledge_base_changed`, `mantra_invoices_changed`, `deals_updated`, so every store reloads its org-scoped data; sidebar re-resolves template (1.4/1.8). `addOrganization` id `Date.now()`, becomes active. Settings > Organization edits the active org via `OrganizationDetailDrawer`; "Manage Organizations" links there.

---

## 7. Audit log
- Store `lib/auditLogsStore.ts`: key `mantra_admin_audit_logs`, event `mantra-audit-logs-updated`. `AuditLogEntry {id,timestamp,actorId,actorName,actorEmail,actorRole,action,module,entityType,entityId,targetName,summary,before,after,ip,userAgent}`. Actions: created, updated, deleted, suspended, reactivated, login, export, assigned, unassigned, reset_password, invite_sent, refunded. Modules: Organizations, Users, Plans, Phone Numbers, Orders, Subscriptions, Telephony, Security, Roles, Templates, Tasks. `recordAuditLog(entry)` prepends (ip default 192.168.1.145, userAgent from browser). Seeded with ~8 demo entries. Immutable, read-only in UI. Note it records ADMIN mutations only; stage moves have a separate log (5.8).
- UI `pages/admin/AdminAuditLogs.tsx` (embedded via `<AdminAuditLogs isSettingsTab />` at Settings ~7926; also an admin page). `PageTopBar` search "Search audit logs by actor, entity, or summary..." (actor name/email, target, entityId, summary, ip), Export button (CSV; toasts "No logs to export", `Exported N audit log entries`), 4 selects: All Modules, All Actions (Created, Updated, Deleted, Login, Assigned, Unassigned, Invite Sent, Reset Pass), All Actors, date (All Time / Today / Last 7 Days / Last 30 Days).
- Table columns: TIMESTAMP, ACTOR, ACTION, MODULE, TARGET ENTITY, SUMMARY OF CHANGE, IP ADDRESS; no selection; row click opens detail `Drawer` with "Actor / Admin", "Target Entity" blocks and "State Change Diff (Before & After)" (two boxes).

---

## What RCM.MA must mirror

### A. Shell
1. 48px white top bar: brand cell whose width matches sidebar (256 expanded / 68 collapsed; collapsed logo click expands), a `#topbar-page-header` portal slot (title + info tooltip + search + page actions + "How it works"), then bell. Page headers must portal into it (no in-page H1 duplicates).
2. Sidebar: 256/68 with floating toggle, accordion sections (default expanded for the main one, auto-expand section holding the active route), featured-only icon rail with portaled dark tooltips, emerald badge pills, "View more" chevron, bottom Settings link + user card (Profile / Configure menu / Log out). Auto-collapse on Settings and pipeline-config pages. Persist collapsed/accordion state (MA does not; improve). Active = navy `#1E293B` white text; query-aware active matching with "generic item not active when a specific sibling matches".
3. Sections for claims: WORKSPACE (Overview, Claims, Tasks, Contacts/Insurers, Calls, Chats), REVENUE & INSIGHTS (Billing/Payments, Reports), CUSTOMIZATIONS (Claim Pipeline, Automations, Knowledge Base, Forms), SETTINGS (Organization, Team, Sections/Fields, Integrations, Audit Logs, Notifications, Billing) rendered in a separate Settings left nav (w-60, collapsible to 64px).
4. Configure-menu mode with add section/item, rename, hide, "show while collapsed" star, drag between sections, Reset, Done; sidebar config key per org; admin baseline template + per-user/department/org layout (Only for Me / Organization / Choose Users) with MA's resolve priority.
5. Global search = quick-jump over pages/tabs with MA's scoring, Ctrl/Cmd+K, Up/Down/Enter/Esc, max 10, "Matching Pages & Tabs". RCM.MA should ALSO search claims (claim no., patient, TPA) as an extra result group (MA does not).
6. Bell + anchored 380px dropdown: All / Unread / Reminders tabs, Mark read, Clear history, unread dot, deep-link on click; per-module notification toggles in Settings; toast-style popup with 60s progress. Notification types for claims: claim (stage change, query raised, denial), task, chat, billing, reminder, system.
7. Org switcher in sidebar header (card + "Organizations" list + "Manage Organizations"); switching fires a global reload event so every store re-reads its org-scoped data. For RCM.MA treat "org" as the hospital/provider client or TPA workspace.

### B. Roles and team (claims)
1. Roles to seed: Team Lead (manager-level: all claims read/add/edit/export, assign across team, delete own/department, can edit pipeline stages and automations), Claims Executive (own/department claims: read/add/edit own, no delete, no settings), TPA Coordinator (read/edit claims with TPA/insurer fields, queries and follow-ups, export), Account Manager (hospital/account scope read, billing and reports, no edit of claim data), plus Admin (all) and Auditor/Observer (`roleType: observer`, view only). Each role has name, description, department, `roleType responsible|observer`, `isDefault`.
2. Permission matrix per module (Claims, Contacts, Tasks, Billing, Reports, Pipeline settings, Automations, Settings...) x actions Read/Add/Update/Delete/Export/Import (+ Automation) with scopes "All records / Department / Roles / Own only / Access denied", Update/Delete capped by Read, stage-level overrides, and Step 2 field access Inherit / Hidden / Read-only / Editable (e.g. hide payout/commission from Executives; read-only settlement amounts).
3. Actually ENFORCE permissions in the UI (hide nav items, disable actions, hide fields) - MA mostly does not; at minimum mirror the `SettingsGuard` (admin-only Settings with toast "Access restricted: Settings requires System Admin privileges.") and observer read-only mode.
4. Team tab: modes Users / Departments / Permissions with counts, search, presets, "Add User" / "Create Department" / "Create Permission", users table (NAME link, DEPARTMENTS chips, EMAIL, CREATED AT, STATUS, ...) with row actions Copy Invitation Link / Edit / Make Administrator / Remove, departments table with Assign Users, permissions table with ACCESS TYPE chips.
5. Add Team Member drawer: Name*, Email*, department, role, invite link copy toast, pending/accepted invitation status, success view with link + "Open in New Tab".
6. Member/profile drawer (also opened from sidebar "Profile"): Personal Info (+ custom fields), Security, Reset password, Resend invite, Suspend/Reactivate, Remove; Active/Inactive switch. Add claims-specific fields: assigned TPAs/insurers, claim queue, capacity, specialisation.

### C. Claim pipeline stages config (editable)
1. A "Claim Pipeline" page (MA: Workflow page with entity dropdown; RCM.MA can default to claims with entities Claims / Tasks / Queries) listing pipelines (cards, name, description, "Temporary Disable", Add Workflow) and a ribbon of stages grouped In Progress / Success / Lost with drag-reorder and "Possible last stages" partition.
2. Stage model: id, name, description, color (preset palette), `systemCategory`, `isSystemCategoryRequired`, `isPredefined`, `stageCategory in_progress|success|lost`, `stagePosition`, `endPipelineOnReach`, `nextProcessTransitions`. Suggested claim stages: Draft, Docs Pending, Submitted to TPA, Query Raised, Under Review, Approved, Settled/Paid (success, final), Rejected/Denied (lost, final), Appeal. Required categories (cannot delete, can rename/recolor/reorder): draft, submitted, paid, denied.
3. Add stage modal "Create Stage" (Name*, Description, Color), placement rules (lost last, success before lost), Edit Stage, Delete Stage with replacement-stage select and lock for predefined stages.
4. Required fields per stage: field definition with `required` + `requiredStages` ("All stages" or a list), configured in Sections/Fields with "Required on Stages" N-of-M; stage move runs `getMissingRequiredProcessFields` and opens "Required Fields Needed" -> "Save & Move Stage"; list rows show a red missing-required badge. Claim examples: Policy number + TPA required from Submitted; Rejection reason required in Denied; Settlement amount + UTR required in Paid.
5. Stage view tabs General | Automations(count), and a stage move always goes through one function that logs a `StageMove` with cause (manual/rule/import/webhook), writes an activity entry, then emits `stage.entered` / `claim.entered_stage` / `stage.exited`; keep Undo from a move-history timeline.

### D. Automations page
1. Page "Automations" with 4 capsules (Total, Active, Runs this week, Failed), `PageTopBar` search + presets All Rules/Active/Paused/Failed + "New Rule", table Name / Trigger / Activity (runs, last run) / Last Updated / Status switch, row actions View/Edit and Delete, drawer flow builder (75vw) with unsaved-changes confirm.
2. Triggers: claim.created, submitted, accepted, denied, paid, query_raised, plus stage entered/exited (process + stage filter), task.created/overdue, field updated, call ended; each with description "Fires when ...".
3. Rule = trigger + conditions (the 12 operators above) + optional delay (minutes/hours/days) + steps. Steps: Update to stage (same-entity only), Field Update, Assign Responsible, Create Task, Send Email/SMS/WhatsApp/App Notification, Generate Document (claim letter / query reply), Webhook, Condition, Wait/Delay, Parallel, End Workflow. Execution types Instant / Wait / In Parallel.
4. Engine rules to keep: single event bus; `MAX_CHAIN_DEPTH = 10`; loop guard + idempotency key `recordId:ruleId:eventId`; save-time cycle check ("cannot move to the exact stage that triggered it"); entity-mismatch validation; `lastRunAt`, `health ok|failed|needs_attention`, failures flagged not rolled back; cascaded events carry `causeRuleId`.
5. Stage Automations tab: per-stage table (Automation Name, Trigger On Stage Entry/Exit, Actions, Status toggle, edit/delete) with empty state "No Automations for {stage}" / "Add Stage Automation".

### E. Settings, audit, org
1. Settings left nav + pages with MA's title/subtitle pattern; `Sections / Fields` editor per entity (Claims, Contacts, Hospitals, TPAs, Team) with Fields | Sections modes, "Required Fields" preset, required-on-stages.
2. Audit Logs page: search, Module/Action/Actor/Date filters, CSV export, table (TIMESTAMP, ACTOR, ACTION, MODULE, TARGET ENTITY, SUMMARY, IP) and detail drawer with Before/After diff. Record every role/permission, user, pipeline-stage, automation and org change via a `recordAuditLog` helper (MA only records some admin mutations, so wire it everywhere), and include stage moves from the move log.
3. Notifications settings with per-module switches and browser push permission card.
4. Persistence strategy if RCM.MA also has no backend: per-org localStorage keys (`<app>_<thing>_${orgId}`), CustomEvents for cross-component sync, and the same event fan-out on org switch.

### Known MA quirks NOT to copy
- Accordion/collapse state not persisted; permissions stored but unenforced; global search ignores records; legacy `Header.tsx`/`OrganizationSwitcher.tsx`/`ManageTeamMember.tsx`; docs say entity pill and single process per entity while code uses dropdown and multiple processes; audit store covers only admin modules.
