import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import clsx from "clsx";

/**
 * MA DrawerShell: right-side drawer, portaled to <body>.
 * Anatomy (DESIGN.md 7 + ProcessDetailDrawer): navy floating close tab on the left edge, pearl header
 * (avatar/icon + title + subtitle + headerRight), optional stage `ribbon`, optional `tabs` row, scrollable
 * body on slate-50/50, optional sticky footer.
 */
export type DrawerSize = "md" | "lg" | "xl";
/** md = 580px (MA standard), lg = 680px, xl = 760px. */
const SIZE_CLASS: Record<DrawerSize, string> = {
  md: "max-w-[580px]",
  lg: "max-w-[680px]",
  xl: "max-w-[760px]",
};

export interface DrawerShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Small icon rendered in a blue-50 square (MA default header icon). */
  icon?: ReactNode;
  /** Raw leading element instead of `icon`, e.g. <EntityAvatar />. */
  avatar?: ReactNode;
  size?: DrawerSize;
  /** Override the width class completely, e.g. "max-w-[70vw]". Wins over `size`. */
  width?: string;
  zIndex?: number;
  /** Right side of the header: status pill, Cancel / Save Changes buttons. */
  headerRight?: ReactNode;
  /** Stage bar under the header (<ChevronStageRibbon />). */
  ribbon?: ReactNode;
  /** Tabs row under the header / ribbon (<DrawerTabs />). */
  tabs?: ReactNode;
  /** Replace the default body padding. Default: "p-5 space-y-5 bg-slate-50/50". */
  bodyClassName?: string;
  footer?: ReactNode;
  children: ReactNode;
}

export function DrawerShell({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  avatar,
  size = "md",
  width,
  zIndex = 600,
  headerRight,
  ribbon,
  tabs,
  bodyClassName,
  footer,
  children,
}: DrawerShellProps) {
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const content = (
    <div className="fixed inset-0 flex justify-end overflow-hidden" style={{ zIndex }}>
      <div className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity" onClick={onClose} />

      <div
        role="dialog"
        className={clsx(
          "drawer-in relative w-full bg-white shadow-2xl h-full flex flex-col z-50 border-l border-slate-200/80 overflow-visible",
          width ?? SIZE_CLASS[size],
        )}
        style={{ fontFamily: "DM Sans, sans-serif" }}
      >
        {/* Floating outside-left close tab */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 -left-10 w-10 h-10 rounded-l-full bg-[#1E293B] hover:bg-slate-900 text-white shadow-lg flex items-center justify-center transition-colors cursor-pointer z-50"
          title="Close (Esc)"
          aria-label="Close drawer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Pearl-white header */}
        <div className={clsx("flex items-center justify-between gap-3 px-6 pt-5 bg-[#FCFCFD] flex-shrink-0", tabs || ribbon ? "pb-3" : "border-b border-slate-100 pb-4")}>
          <div className="flex items-center gap-3 min-w-0">
            {avatar}
            {!avatar && icon && (
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1456f0] flex items-center justify-center font-bold flex-shrink-0">{icon}</div>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate" style={{ fontFamily: "Outfit, sans-serif" }}>
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-slate-400 truncate mt-0.5" style={{ fontFamily: "Outfit, sans-serif" }}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {headerRight && <div className="flex items-center gap-2 shrink-0">{headerRight}</div>}
        </div>

        {ribbon && <div className={clsx("flex-shrink-0 px-6 py-2 bg-[#FCFCFD]", !tabs && "border-b border-slate-100")}>{ribbon}</div>}

        {tabs && <div className="flex-shrink-0 bg-[#FCFCFD] border-b border-slate-100 px-6">{tabs}</div>}

        <div className={clsx("flex-1 overflow-y-auto overflow-x-hidden min-h-0 scrollbar-thin-clean", bodyClassName ?? "p-5 space-y-5 bg-slate-50/50")}>{children}</div>

        {footer && <div className="flex items-center justify-between p-4 border-t border-gray-200 bg-gray-50 flex-shrink-0">{footer}</div>}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

export default DrawerShell;

/** Underline tabs row for a drawer (ProcessDetailDrawer: Overview / History / Documents). */
export interface DrawerTab {
  id: string;
  label: string;
  count?: number;
}
export function DrawerTabs({ tabs, active, onChange }: { tabs: DrawerTab[]; active: string; onChange: (id: string) => void }) {
  return (
    <div className="flex gap-7">
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={clsx("py-3 text-[13px] transition-colors flex items-center gap-1.5 relative cursor-pointer", on ? "text-[#1456f0] font-semibold" : "text-slate-400 hover:text-slate-700 font-medium")}
            style={{ fontFamily: "Outfit, sans-serif" }}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 && <span className={clsx("text-[11px] font-semibold", on ? "text-[#1456f0]" : "text-slate-400")}>({t.count})</span>}
            {on && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 rounded-full" />}
          </button>
        );
      })}
    </div>
  );
}
