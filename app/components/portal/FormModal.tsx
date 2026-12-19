'use client';

import { useEffect, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';

type Props = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  /** Sticky footer (buttons) */
  footer?: ReactNode;
  /** Tailwind max-width for the dialog, e.g. "sm:max-w-lg" */
  size?: string;
  /** Block closing (e.g. while saving) */
  busy?: boolean;
  children: ReactNode;
};

/** Popup used for create / edit forms across the portals. */
export default function FormModal({ open, onClose, title, subtitle, icon: Icon, footer, size = 'sm:max-w-lg', busy, children }: Props) {
  useEffect(() => {
    if (!open) return;
    document.body.classList.add('overflow-hidden');
    return () => document.body.classList.remove('overflow-hidden');
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/50 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}
      onKeyDown={e => { if (e.key === 'Escape' && !busy) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        autoFocus
        className={`flex max-h-[96vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:max-h-[92vh] sm:rounded-2xl ${size}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 bg-gradient-to-r from-[#8ED26B]/15 via-white to-white px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {Icon && (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#8ED26B] text-white shadow-sm">
                <Icon size={20} />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-gray-900">{title}</h2>
              {subtitle && <p className="truncate text-xs text-gray-500">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-gray-50/70 px-5 py-5 sm:px-6">{children}</div>

        {footer && (
          <div className="flex flex-col-reverse gap-3 border-t border-gray-100 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
