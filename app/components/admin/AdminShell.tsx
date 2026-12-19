'use client';

import { useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, ShoppingCart, CalendarClock, CreditCard, Layers, Receipt,
  UserCheck, BarChart3, Settings, Building2, HardHat, Users, ShieldCheck, Lock,
} from 'lucide-react';
import PortalShell from '@/app/components/portal/PortalShell';
import type { PortalConfig, PortalNavGroup } from '@/app/components/portal/types';
import { useCurrentUser } from '@/app/utils/UsecurrentUser';
import { APP_PAGES } from '@/app/utils/pages';

const ADMIN_NAV_GROUPS: PortalNavGroup[] = [
  {
    label: 'Overview',
    items: [{ name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, section: 'Overview' }],
  },
  {
    label: 'Orders',
    items: [
      { name: 'Furniture Orders', path: '/orders', icon: ShoppingCart, section: 'Orders' },
      { name: 'Orders Schedule', path: '/schedule', icon: CalendarClock, section: 'Orders' },
      { name: 'Transaction Details', path: '/execution-reports', icon: CreditCard, section: 'Orders' },
    ],
  },
  {
    label: 'Modular',
    items: [
      { name: 'Modular Interior Schedule', path: '/modular-admin-schedule', icon: Layers, section: 'Modular' },
      { name: 'Modular Transactions', path: '/modular-report', icon: Receipt, section: 'Modular' },
    ],
  },
  {
    label: 'Workforce & Insights',
    items: [
      { name: 'Executor Attendance', path: '/attendace', icon: UserCheck, section: 'Workforce' },
      { name: 'Reports', path: '/reports', icon: BarChart3, section: 'Insights' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { name: 'Settings', path: '/admin-settings', icon: Settings, section: 'Administration' },
      // Reached from Settings — not listed in the sidebar, but used for headers & breadcrumbs
      { name: 'Client Credentials', path: '/client-credentials', icon: Building2, section: 'Administration', hidden: true },
      { name: 'Executor Credentials', path: '/executors', icon: HardHat, section: 'Administration', hidden: true },
      { name: 'User Credentials', path: '/users', icon: Users, section: 'Administration', hidden: true },
      { name: 'Sub Admins', path: '/subadmins', icon: ShieldCheck, section: 'Administration', hidden: true },
    ],
  },
];

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { canAccess, loaded } = useCurrentUser();

  const config = useMemo<PortalConfig>(() => ({
    name: 'Admin Portal',
    navGroups: ADMIN_NAV_GROUPS,
    storageKey: 'adminUser',
    logoutPath: '/',
    settingsPath: '/admin-settings',
    quickAction: { label: 'New Order', href: '/orders' },
    mainClassName: 'p-4 sm:p-6 lg:p-8',
    canSee: item => {
      const page = APP_PAGES.find(p => p.path === item.path);
      return !page || canAccess(page.key);
    },
  }), [canAccess]);

  // Same page-permission rule the old admin layout used
  const pageKey = APP_PAGES.find(p => p.path === pathname)?.key;
  const allowed = !pageKey || canAccess(pageKey);

  return (
    <PortalShell config={config}>
      {!loaded ? (
        <div className="flex min-h-[50vh] flex-col items-center justify-center text-sm font-medium text-gray-400">
          <div className="mb-3 h-9 w-9 animate-spin rounded-full border-4 border-gray-200 border-t-[#8ED26B]" />
          Loading…
        </div>
      ) : allowed ? (
        children
      ) : (
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-500">
            <Lock size={22} />
          </div>
          <h2 className="text-base font-bold text-gray-900">No access</h2>
          <p className="mt-1 text-sm text-gray-500">You don&apos;t have access to this page. Contact your administrator.</p>
        </div>
      )}
    </PortalShell>
  );
}
