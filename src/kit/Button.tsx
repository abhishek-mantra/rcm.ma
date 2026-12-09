import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import clsx from "clsx";

/** MA Button (ui/Button.tsx). Pill-shaped, navy gradient primary. Use for toolbar / page-level actions. */
export type ButtonVariant = "primary" | "blue" | "secondary" | "outline" | "ghost" | "destructive";
export type ButtonSize = "sm" | "md" | "lg" | "icon" | "default";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-gradient-to-r from-[#181e25] to-[#2c3e50] hover:from-[#222a35] hover:to-[#384c60] text-white shadow-xs hover:shadow-sm",
  blue: "bg-gradient-to-r from-[#1456f0] to-[#3b82f6] hover:from-[#1147cc] hover:to-[#2563eb] text-white shadow-xs hover:shadow-sm",
  secondary: "bg-white/80 hover:bg-white text-[#222222] border border-slate-200 shadow-2xs",
  outline: "border border-slate-200/90 bg-white/60 hover:bg-white text-[#45515e] hover:text-[#222222] shadow-2xs",
  ghost: "text-[#45515e] hover:text-[#222222] hover:bg-slate-100/70",
  destructive: "bg-gradient-to-r from-red-600 to-rose-600 text-white hover:from-red-700 hover:to-rose-700 shadow-xs",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "px-3.5 py-1.5 text-xs h-8",
  md: "px-4.5 py-2 text-xs h-9",
  lg: "px-6 py-2.5 text-sm h-11",
  icon: "h-9 w-9 p-0 rounded-full",
  default: "px-4.5 py-2 text-xs h-9",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", loading, children, className, disabled, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 select-none",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
      {children}
    </button>
  ),
);
Button.displayName = "Button";

/**
 * Drawer / form buttons (DESIGN.md 7.2): rounded-xl, text-xs. `DrawerCancelButton` + `DrawerSaveButton`
 * are what goes in a drawer header or footer.
 */
export function DrawerCancelButton({ className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...p}
      className={clsx("px-3.5 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer disabled:opacity-50", className)}
    >
      {children ?? "Cancel"}
    </button>
  );
}

export function DrawerSaveButton({ className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...p}
      className={clsx("px-4 py-1.5 rounded-xl bg-[#1E293B] text-white text-xs font-semibold hover:bg-slate-800 shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed", className)}
    >
      {children ?? "Save Changes"}
    </button>
  );
}
