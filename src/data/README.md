# src/data: data layer

Module stores use `useSyncExternalStore` + localStorage. New stores are built on `persist.ts` (`createStore`): writes go to
localStorage, other tabs reload on the `storage` event, and every store registers a demo reset.
Call `initDataLayer()` once at start (main.tsx does): it starts notification generators, the automation engine and the 60 s tick
(SLA check + delayed rules). Everything below is safe to import from UI code.

| File | Storage key | API |
|---|---|---|
| `persist.ts` | n/a | `createStore(key, init, {revive?})` -> `{get,set,update,subscribe,use,reset}`; `onDemoReset(fn)`, `runDemoResets()`, `uid(prefix)` |
| `events.ts` | n/a (BroadcastChannel `rcm_ma_events`) | `emit(type, payload)`, `on(type\|"*", fn, {remote?})`, `withContext({depth,chain}, fn)`. Types: `claim.created`, `claim.stage_entered`, `claim.stage_exited`, `claim.assigned`, `claim.document_received`, `claim.ask_answered`, `clinic.message`, `sla.breached`, `field.updated`, `pipeline.stage_removed`. Remote (other tab) events reach only listeners with `{remote:true}` |
| `store.ts` | `rcm_ma_state_v2`, `rcm_ma_docs_v1`, `rcm_ma_moves_v1`, `rcm_ma_sla_fired_v1` | `useCases()`, `useCase(id)`, `getCases()`, `getCase(id)`, `moveStage(caseId, stage, {actor, cause, values?, force?})` -> `{ok, moved, case}` or `{ok:false, error, missing?}`, `getMissingRequired(case, stage)`, `useMoveLog(caseId?)`, `getMoveLog()`, `undoMove(moveId, actor?)`, `runAction(id, key, payload, actor, {cause?})`, `assignCases(ids, staffId\|null, actor?)`, `updateCase`, `setFieldValues(id, values, actor?)`, `addActivity(id, {type,text,author?})`, `addAsk(id, {title,detail,docKind?})`, `receiveDocument`, `removeDocument`, `fromClinic`, `intake`, `checkSla()`, `resetDemo()` |
| `init.ts` | n/a | `initDataLayer()`, `stopDataLayer()`, `resetAllDemoData()` (cases + every registered store) |
| `pipeline.ts` | `rcm_ma_pipeline_v1`, `rcm_ma_stage_required_v1` | `usePipeline()`, `getStages()`, `stageById/stageLabel/stageBall/stageColor`, `groupedStages()`, `addStage`, `updateStage`, `removeStage(id, replacementId)`, `reorderStages(ids)`, `moveStageBy(id, +/-1)`, `resetPipeline()`, `isStageDeletable`; required: `getRequired(stageId)`, `setRequired(stageId, keys)`, `useRequiredByStage()`, `resetRequired()`, `DEFAULT_REQUIRED`, `REQUIRED_FIELD_LABELS`, `STAGE_PRESET_COLORS` |
| `claimFields.ts` | n/a | `getFieldValue(case,key)`, `isEmptyValue`, `getMissingRequired`, `fieldApplies`, `applyFieldValues` (keys: policyNo, service, amount, eligibility, preauthRef, submissionRef, payerClaimNo, denialReason, paidAmount, paidDate, codes; other keys live in `case.fieldValues`) |
| `activity.ts` | on the case (`ClaimCase.activities`) | `addActivity`, `useActivities(caseId)`, `useCaseFeed(caseId)` (activities + timeline events, newest first), `buildFeed(case)` |
| `notifications.ts` | `rcm_ma_notifs_v1` | `notify({type,title,message,targetUserId?,caseId?,link?})`, `useNotifications(userId?)` -> `{items, unread}`, `markRead(id)`, `markAll(userId?)`, `clearNotifications(userId?)`. Types: claim, task, chat, billing, reminder, system |
| `audit.ts` | `rcm_ma_audit_v1` (cap 1000) | `recordAudit({module,action,target,summary,before?,after?,actor?})`, `useAudit()`, `filterAudit(entries, filters)`, `auditSince(preset)`, `auditToCsv(entries)`, `setActor(name)`, `getActor()` |
| `automations.ts` | `rcm_ma_auto_rules_v1`, `rcm_ma_auto_log_v1`, `rcm_ma_auto_pending_v1` | `useRules()`, `addRule`, `updateRule`, `removeRule`, `toggleRule`, `duplicateRule`, `validateRule`, `testRule(rule, case)`, `useRunLog(ruleId?)`, `ruleStats()`, `runDueJobs()`, `resetRules()`, catalogues `TRIGGERS`, `OPS`, `STEP_TYPES`, `RULE_FIELDS`, `MAX_CHAIN_DEPTH` |
| `teamStore.ts` | `rcm_ma_team_v2`, `rcm_ma_roles_v1` | `useRoles()`, `useTeam()`, `getRole(id)`, `can(roleId, module, action)`, `setPermission`, `addRole`, `updateRole`, `duplicateRole`, `removeRole`, `addMember` (invite), `editMember`, `setMemberStatus`, `removeMember`, `inviteLink(id)`, `memberById`, `PERM_MODULES/PERM_ACTIONS/SCOPES` |
| `permissions.ts` | n/a | existing helpers (`canSee`, `canAssign`, `actionBlock`, `canEditSettings` ...) now derived from the role matrix; new `scopeOf`, `canDo(p, module, action)`, `isViewOnly`, `canEditPipeline`, `canManageTeam`, `canViewAudit`, `canExport` |
| `settings.ts` | `rcm_ma_settings_v1` | unchanged API; saves are audited and reset with the demo |
| `refdata.ts` | n/a | `STAFF` / `WORKERS` are filled from the team store (updated in place); `EXTRA_PERSONAS` (admin, observer) |
| `queues.ts` | n/a | `STAGE_LABEL` / `STAGE_BALL` are live views over the pipeline (renames and custom stages show up) |

## Notes

- Stage changes go through `moveStage` (manual, rule, import) or `runAction` (cause `action`); both write a `StageMove`, an audit entry and emit `claim.stage_exited` then `claim.stage_entered`. `moveStage` also writes a "Stage moved to X" timeline event; same-stage moves are no-ops. Manual and rule moves are blocked by missing required fields (`error: "missing_required"`, `missing: [{key,label}]`); pass `values` to save and move in one call.
- `StageKey` is `BuiltinStageKey | string`: custom stage ids are plain strings. Code switching over stages needs a `default`.
- Automation rules: triggers, conditions (AND), optional delay, steps (update_stage, assign_to, notify, ask_clinic, add_note, set_field). Loop guard, depth cap 10, idempotency `caseId:ruleId:eventId`, save-time cycle check. Rule moves log cause `rule`.
- Seeded rules: enabled = SLA notify lead, Payer query notify lead, Rejected note + notify lead; disabled = Assign new India claims to Priya, Docs complete New -> To verify, Rejected ask clinic.
- Not part of `PERSONAS`: admin and observer exist as roles (`EXTRA_PERSONAS` offers personas for them).
