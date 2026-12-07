import { X } from "lucide-react";
import clsx from "clsx";
import type { ReactNode } from "react";

export function Modal({
  open,
  title,
  titleClassName = "text-lg",
  children,
  footer,
  maxWidthClass = "max-w-lg",
  onClose
}: {
  open: boolean;
  title: string;
  titleClassName?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
      <div className={clsx("relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-lg border border-brandGold/30 bg-soft shadow-[0_28px_80px_rgba(17,17,17,0.28)] before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-brandGold", maxWidthClass)}>
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 pb-4 pt-5">
          <h2 className={clsx("font-semibold text-textPrimary", titleClassName)}>{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-lg p-2 text-textSecondary hover:bg-white hover:text-textPrimary">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {children}
        </div>
        {footer}
      </div>
    </div>
  );
}
