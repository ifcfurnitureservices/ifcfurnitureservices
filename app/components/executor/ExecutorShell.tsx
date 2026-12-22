'use client';

import type { ReactNode } from 'react';
import { LayoutDashboard, ClipboardList } from 'lucide-react';
import PortalShell from '@/app/components/portal/PortalShell';
import type { PortalConfig } from '@/app/components/portal/types';

const EXECUTOR_PORTAL: PortalConfig = {
  name: 'Executor Portal',
  storageKey: 'executorUser',
  logoutPath: '/login',
  navGroups: [
    {
      label: 'Overview',
      items: [{ name: 'Dashboard', path: '/Executor-dashboard', icon: LayoutDashboard, section: 'Overview' }],
    },
    {
      label: 'Jobs',
      items: [
        { name: 'My Orders', path: '/my-orders', icon: ClipboardList, section: 'Jobs' },
        { name: 'Modular Job', path: '/carpenter-job', icon: ClipboardList, section: 'Jobs', hidden: true },
      ],
    },
  ],
};

export default function ExecutorShell({ children }: { children: ReactNode }) {
  return <PortalShell config={EXECUTOR_PORTAL}>{children}</PortalShell>;
}
