'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { LayoutGrid, type LucideIcon } from 'lucide-react';
import { usePortal, findNavItem } from './PortalContext';

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Defaults to the sidebar icon for the current page */
  icon?: LucideIcon;
  /** Small label above the title — defaults to the sidebar section */
  eyebrow?: string;
  /** Buttons / filters shown on the right */
  actions?: ReactNode;
  /** Optional extra row under the header */
  children?: ReactNode;
};

/** Shared header card used at the top of every portal page. */
export default function PageHeader({ title, subtitle, icon, eyebrow, actions, children }: Props) {
  const config = usePortal();
  const pathname = usePathname();
  const nav = findNavItem(config, pathname);
  const Icon = icon || nav?.icon || LayoutGrid;
  const label = eyebrow ?? nav?.section ?? config?.name ?? '';

  return (
    <header className="relative mb-6 overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-sm">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#8ED26B]/[0.12] via-white/0 to-transparent" />
      <div className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-[#8ED26B]/10 blur-3xl" />

      <div className="relative flex flex-col gap-4 px-5 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8ED26B] to-[#5FA83F] text-white shadow-md shadow-[#8ED26B]/30">
            <Icon size={22} />
          </div>
          <div className="min-w-0">
            {label && <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#4E9A2E]">{label}</p>}
            <h1 className="mt-0.5 truncate text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">{title}</h1>
            {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
          </div>
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2 lg:justify-end">{actions}</div>}
      </div>

      {children && <div className="relative border-t border-gray-100 bg-gray-50/60 px-5 py-3 sm:px-6">{children}</div>}
    </header>
  );
}
