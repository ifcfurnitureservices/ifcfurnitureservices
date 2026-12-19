import { LayoutDashboard, ShoppingCart, BarChart3, Sofa, Layers, Settings } from 'lucide-react';
import type { PortalNavGroup } from '@/app/components/portal/types';

export const CLIENT_NAV_GROUPS: PortalNavGroup[] = [
  {
    label: 'Overview',
    items: [{ name: 'Dashboard', path: '/client-dashboard', icon: LayoutDashboard, section: 'Overview' }],
  },
  {
    label: 'Orders',
    items: [
      { name: 'Furniture Orders', path: '/order-intake', icon: ShoppingCart, section: 'Orders' },
      { name: 'Reports', path: '/report', icon: BarChart3, section: 'Orders' },
    ],
  },
  {
    label: 'Modular',
    items: [
      { name: 'Modular Interior', path: '/modular-interior', icon: Sofa, section: 'Modular' },
      { name: 'Modular Reports', path: '/modular-reports', icon: Layers, section: 'Modular' },
    ],
  },
  {
    label: 'Account',
    items: [{ name: 'Settings', path: '/client-settings', icon: Settings, section: 'Account' }],
  },
];
