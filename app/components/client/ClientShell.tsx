'use client';

import type { ReactNode } from 'react';
import PortalShell from '@/app/components/portal/PortalShell';
import type { PortalConfig } from '@/app/components/portal/types';
import { CLIENT_NAV_GROUPS } from './clientNav';

const CLIENT_PORTAL: PortalConfig = {
  name: 'Client Portal',
  navGroups: CLIENT_NAV_GROUPS,
  storageKey: 'clientUser',
  logoutPath: '/',
  settingsPath: '/client-settings',
  quickAction: { label: 'New Order', href: '/order-intake' },
};

export default function ClientShell({ children }: { children: ReactNode }) {
  return <PortalShell config={CLIENT_PORTAL}>{children}</PortalShell>;
}
