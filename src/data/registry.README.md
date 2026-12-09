# Field & section registry (`src/data/registry.ts`)

MA-style registry for the claim drawer. Replaces `customFields.ts` (now a thin legacy shim, do not use in new code).
Renderer: `FieldInput` in `src/kit/FieldInput.tsx` (exported from `kit`). Spec: `docs/ma-study/02-sections-fields-drawers.md`.

## Model

- **FieldDef** `{ id, module:"claim", key, label, inputType, required, requiredStages, placeholder?, tooltip?, helpText?, defaultValue?, options?, allowAddOptions?, config{currency,min,max,maxLength,decimals,ratingMax}, source:"system"|"custom", systemBinding?, readOnly?, visibility:"all"|roleIds[], createdAt }`
- **SectionDef** `{ id, module, title, description?, fieldKeys[], source, order, collapsedByDefault }` (fieldKeys are already filtered to known keys, in order)
- `inputType`: text, paragraph, email, tel, number, money, date, datetime, yes_no, rating, link, list, multiselect, user, payer, clinic, file. Catalogue for the type picker: `INPUT_TYPES` (grouped), `inputTypeLabel`. Also `CURRENCIES`, `CURRENCY_SYMBOL`, `STAGE_OPTIONS` ({id,label}, ids = StageKey), `ROLE_OPTIONS` (persona ids exec/tpa/lead/am).
- `key` = slug of the label (`slugKey`), made unique case-insensitively against all fields (`uniqueKey`), **immutable**. Values are stored by key.
- **System** fields/sections are built in. System fields are editable only through overrides (label, required, requiredStages, placeholder, tooltip, helpText, defaultValue, visibility, options, allowAddOptions); never deletable; inputType/key/binding fixed. System sections: title/description immutable, not deletable, but their field membership, order and collapsedByDefault can change. Custom fields/sections are fully editable.
- System sections: `patient` Patient & policy, `claim` Claim details, `payerPreauth` Pre-auth & submission, `decision` Decision & payment (new), `internal` Internal notes.
- System field keys (legacy-compatible camelCase): patient, policyNo, payer, clinic, doctor, service, amount, claimType, raisedAt, assignedTo, dateOfService, diagnosisCodes, procedureCodes, preauthRef, preauthApproved, submissionChannel, submissionRef, payerClaimNo, denialReason (list; **required at stage `rejected`** by default), denialCode, paidAmount, paidDate, utr, cf_internal_note.
- **systemBinding** (path into ClaimCase): patient, policyNo, payerId, clinicId, doctor, service, amount, claimType, raisedAt (date string), assignedTo, preauth.ref, preauth.approved, submission.channel, submission.ref. Fields without a binding (denial*, paid*, utr, payerClaimNo, codes, dateOfService, notes) live in the values store; for some, `getFieldValue` falls back to case data when nothing is stored (claimType, diagnosis/procedureCodes from `case.codes`, dateOfService from raisedAt, paidAmount from decision.approved once settled, paidDate from settledAt).

## Read API

| | |
|---|---|
| `useFields()` / `useSections()` | hooks; system first then custom; sections sorted by `order` |
| `useRegistry()` | `{fields, sections, byKey}` |
| `useField(key)` | one def (re-renders on change) |
| `getFields() getSections() getFieldByKey(keyOrId) getSectionById(id) getSectionOfField(key) getUnplacedFields()` | non-hook reads (for stores/handlers). `getUnplacedFields` feeds the "Select Fields" modal |
| `isFieldVisibleToRole(def, roleId)` | `visibility` check (lead always sees) |

## Field write API

- `validateFieldDefinition(draft)` -> error string or null ("Field name is required", min > max, default out of range). Call it to show errors inline.
- `createField(input, {sectionId?})` -> `FieldDef | null` (null = invalid). `input = {label, inputType, ...}`. Creating is global; pass `sectionId` to also place it.
- `updateField(keyOrId, patch)` -> boolean. `config` is merged. See rules above for system fields.
- `resetFieldOverrides(key)` -> drops a system field's override.
- `duplicateField(key)` -> new custom field "X (copy)" placed after the original.
- `deleteField(key)` -> boolean (false for system). Strips the key from **every** section, purges its stored values and hidden-field prefs.
- `addFieldOption(key, option)` -> persists a new option on a list/multiselect ("Add options if not available"); FieldInput calls this itself when `allowAddOptions`.

## Section write API

- `createSection({title, description?, fieldKeys?, collapsedByDefault?})` -> `SectionDef | null` (null when title empty: show "Section name is required.").
- `updateSection(id, {title, description, collapsedByDefault, fieldKeys, order})` -> boolean. On a **system** section title/description are ignored and it returns `false` (collapsedByDefault/order/fieldKeys still apply).
- `deleteSection(id)` -> boolean (custom only). Its fields stay in the registry as unplaced.
- `addFieldToSection(sectionId, key, index?)` -> boolean. A field lives in one section, so this also *moves* it from another. Use for "+ Add Field", Select Fields apply, and cross-section drag.
- `removeFieldFromSection(sectionId, key)`; `reorderSectionFields(sectionId, keys[])`; `reorderSections(ids[])`.

## Per-user layout overlay

`useLayoutPrefs(userId = "me")` -> `{ prefs, columns, isCollapsed(section), isHidden(sectionId,key), visibleKeys(section), setCollapsed(id,bool), setFieldHidden(sectionId,key,bool), setColumns(1..12), reset() }`.
Non-hook equivalents: `setSectionCollapsed, setFieldHidden, setLayoutColumns, resetLayoutPrefs`. "Hide" in a field menu and "Customize Layout" write here; "Reset to default" = `reset()`. Persisted in `rcm_ma_layout_prefs_v1`.

## Values

- `useFieldValues(caseId)` -> `Record<key, value>` (stable empty object when none). `getStoredValues(caseId)`.
- `setFieldValue(caseId, key, value)` (`undefined` removes), `setFieldValues(caseId, map)`.
- `getFieldValue(case, key)`: bound system fields read the ClaimCase, all others the values store (with the fallbacks above).
- Writing a **bound** field: `const p = bindingPatch(case, key, v); p ? updateCase(case.id, p) : setFieldValue(case.id, key, v)`. `isBoundField(def)` tells which. `bindingPatch` coerces numbers, `assignedTo ""` -> null, `raisedAt` date -> timestamp. (Registry does not import store.ts on purpose, to avoid a cycle.)
- `getDefaultValues(now?)`, `resolveDefaultValue(def, now?)`: defaults for staging a new claim. Date/datetime accept `"today"`, `"today+7"`, `"today-3"` (`isDynamicDate`).
- `formatFieldValue(def, value, currency?)` -> display text (money with symbol, Yes/No, names for user/payer/clinic, "—" when empty).
- Value shapes: text/paragraph/email/tel/link string; number/money number (or ""); date `YYYY-MM-DD`; datetime `YYYY-MM-DDTHH:mm`; yes_no `"Yes"|"No"` (booleans are read too); rating number; list string; multiselect string[]; user staff id; payer payer id; clinic clinic id; file `{name,size,type?}[]` (names only, no content stored).

## Validation and stage gating

- `isFieldValueEmpty(v)`: undefined, null, "", "—", "-", [], {} are empty (0 and false are not).
- `validateField(def, value, {checkRequired?})` -> message or null. Required: `"<label> is required."`; number/money min/max; rating range; maxLength; email/tel/link formats. MA gates required on stage change, not on plain save, so for autosave pass `{checkRequired:false}`.
- `isFieldRequiredForStage(def, stageId)`: `required && (requiredStages empty || includes "all" || includes stageId)`.
- `getMissingRequiredFields(case, stageId, pending?)` -> `FieldDef[]`: required for that stage via the defs **or** via `localStorage["rcm_ma_stage_required_v1"]` (`{[stageId]: fieldKey[]}`, read defensively), and still empty. `pending` = values typed in the modal but not saved yet. Feed the result to the "Required Fields Needed" modal; amber badge via `FieldInput highlightRequired`.

## Sync, persistence, reset

Keys: `rcm_ma_field_registry_v1` ({custom, overrides}), `rcm_ma_section_registry_v1`, `rcm_ma_layout_prefs_v1`, `rcm_ma_field_values_v2`. Every write emits `window` CustomEvent **`rcm-registry-updated`** (`detail.kind`: fields|sections|prefs|values|reset) and the hooks re-render; the `storage` event reloads from other tabs. One-time migration (flag `rcm_ma_registry_migrated_v1`) imports `rcm_ma_fields_v1` custom fields/sections (new keys slugged from labels, section ids kept) and `rcm_ma_field_values_v1` values (checkbox booleans -> "Yes"/"No", `bi_*` overlays dropped); old keys are left in place.
`resetRegistry()` (definitions + prefs), `resetFieldValues()`, `resetAllFieldData()` (everything + legacy keys, used by Settings "reset demo").

## FieldInput (`import { FieldInput, FieldControl } from "../kit"`)

```tsx
<FieldInput def={def} value={getFieldValue(c, def.key)} onChange={v => ...} onBlur={...}
            readOnly={!canEdit} error={validateField(def, v, {checkRequired:false})}
            compact highlightRequired currency={cur} userOptions={...} hideLabel />
```
Dispatches on `def.inputType`. Includes label, red asterisk, (i) tooltip, amber "Required" badge + border (`highlightRequired` and required and empty), help text, error, maxLength counter (enforced via `maxLength`), number/money clamp on blur with "Allowed range", money currency prefix (`currency` prop overrides `config.currency`, pass the clinic's), yes/no pills (click again clears), rating stars, list select with "Add option" when `allowAddOptions` (written back to the registry), multiselect chips, user/payer/clinic selects (STAFF/PAYERS/CLINICS from refdata; `userOptions` overrides), link with open icon, file (names only, honest "preview is not stored in this demo" note). Wide types (paragraph, file, multiselect) add `col-span-2` for use in `FieldGrid`. `FieldControl` is the bare input. The old `FormField/FieldInputRenderer` in `kit/Fields.tsx` still work.

## Legacy shim (`src/data/customFields.ts`)

Keeps `useSchema, useCustomValues, setCustomValue, addSection, renameSection, removeSection, moveSection, addField, updateField, removeField, resetSchema, resetCustomFields, FIELD_TYPES` compiling for existing pages (field id == registry key). Migrate pages to the registry API and then delete it.
