import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { Tooltip } from "./Tooltip";

/** DOM id of the slot inside the shell's top bar. Layout renders it. */
export const TOPBAR_SLOT_ID = "topbar-page-header";

export interface PageHeaderProps {
  title: string;
  /** Shown as an (i) tooltip next to the title. */
  subtitle?: string;
  /** Right side of the top bar, before the global search: page-level buttons. */
  actions?: ReactNode;
  children?: ReactNode;
}

/**
 * MA PageHeader. Renders NOTHING in place: it portals the page title (and `actions`) into the shell's 48px top bar
 * (#topbar-page-header, inside Layout). So a page never draws its own big H1. Put it anywhere in the page JSX.
 */
export function PageHeader({ title, subtitle, actions, children }: PageHeaderProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (typeof document === "undefined" || !mounted) return null;
  const container = document.getElementById(TOPBAR_SLOT_ID);
  if (!container) return null;

  return createPortal(
    <div className="flex items-center justify-between w-full gap-3 min-w-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <h1 className="text-sm sm:text-[15px] font-bold text-gray-900 tracking-tight shrink-0 whitespace-nowrap" style={{ fontFamily: "Outfit, sans-serif" }} title={subtitle}>
          {title}
        </h1>
        {subtitle && (
          <Tooltip text={subtitle} placement="bottom">
            <Info className="w-3.5 h-3.5 text-slate-400 hover:text-slate-600 cursor-help" />
          </Tooltip>
        )}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {actions}
        {children}
      </div>
    </div>,
    container,
  );
}

export default PageHeader;
