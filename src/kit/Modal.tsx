import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

/** MA Modal (ui/Modal.tsx). Centered dialog; header title, optional headerAction, body, optional footer. */
export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  headerAction?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: "sm" | "md" | "md-plus" | "lg" | "xl" | "2xl" | "custom-field";
  zIndex?: number;
}

const WIDTH = {
  sm: "max-w-sm",
  md: "max-w-md",
  "md-plus": "max-w-[500px]",
  "custom-field": "max-w-[560px]",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
  "2xl": "max-w-6xl",
};

export function Modal({ isOpen, onClose, title, headerAction, children, footer, maxWidth = "md", zIndex = 10002 }: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto" style={{ zIndex }} onClick={onClose}>
      <div role="dialog" className={`bg-card rounded-xl shadow-lg ${WIDTH[maxWidth]} w-full my-auto`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-6 border-b border-border gap-4">
          <h2 className="text-xl font-semibold text-foreground">{title}</h2>
          <div className="flex items-center gap-3">
            {headerAction}
            <button type="button" onClick={onClose} aria-label="Close" className="text-muted-foreground hover:text-foreground transition-colors p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-6">{children}</div>
        {footer && <div className="flex items-center justify-end gap-3 p-6 border-t border-border">{footer}</div>}
      </div>
    </div>
  );
}
