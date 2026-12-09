/**
 * RCM.MA UI kit: adapted copies of MantraAssist components (markup/classes identical to MA).
 * Import everything from "../kit" (or "@/kit"). See README.md in this folder.
 */
export { TableComponent } from "./TableComponent";
export type { TableColumn, TableRowAction, TableRowSubAction, TableBulkAction, TableComponentProps } from "./TableComponent";
export { ChevronStageRibbon, CHEVRON_PALETTE, categorizeChevronStage } from "./ChevronStageRibbon";
export type { ChevronStage } from "./ChevronStageRibbon";
export { SegmentedStageBar } from "./SegmentedStageBar";
export type { SegmentedStageBarProps } from "./SegmentedStageBar";
export { DrawerShell, DrawerTabs } from "./DrawerShell";
export type { DrawerShellProps, DrawerSize, DrawerTab } from "./DrawerShell";
export { PageHeader, TOPBAR_SLOT_ID } from "./PageHeader";
export type { PageHeaderProps } from "./PageHeader";
export { PageTopBar } from "./PageTopBar";
export type { PageTopBarProps, FilterTag, FilterPreset, FilterFieldConfig, TopBarMode, TopBarViewToggle, PrimaryActionConfig } from "./PageTopBar";
export { PillTabs } from "./PillTabs";
export type { TabItem } from "./PillTabs";
export { Modal } from "./Modal";
export type { ModalProps } from "./Modal";
export { Button, DrawerCancelButton, DrawerSaveButton } from "./Button";
export type { ButtonProps } from "./Button";
export { PillButton } from "./PillButton";
export { Tooltip } from "./Tooltip";
export { Badge, EntityAvatar } from "./Badge";
export type { BadgeTone } from "./Badge";
export { default as MetricCapsuleRow, MetricCapsule } from "./MetricCapsuleRow";
export type { MetricCapsuleItem } from "./MetricCapsuleRow";
export { FieldInputRenderer, FormField, FieldGrid, SectionCard, AddFieldButton, AddSectionButton, INPUT_BOX, INPUT_TEXT, FIELD_LABEL } from "./Fields";
export type { FieldDef, FieldType, FieldOption, FieldInputRendererProps, SectionCardProps } from "./Fields";
export { FieldInput, FieldControl } from "./FieldInput";
export type { FieldInputProps, UploadedFile } from "./FieldInput";
// Toasts live in components/ui (one host, mounted by Layout). Re-exported for convenience.
export { toast, ToastHost } from "../components/ui";
