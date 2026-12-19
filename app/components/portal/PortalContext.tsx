'use client';

import { createContext, useContext } from 'react';
import type { PortalConfig, PortalNavItem, PortalUser } from './types';

export const PortalContext = createContext<PortalConfig | null>(null);

export const usePortal = () => useContext(PortalContext);

export const findNavItem = (config: PortalConfig | null, pathname: string | null): PortalNavItem | undefined =>
  config?.navGroups
    .flatMap(g => g.items)
    .find(i => pathname === i.path || pathname?.startsWith(`${i.path}/`));

export const readPortalUser = (storageKey: string): PortalUser => {
  const fallback: PortalUser = { name: 'User', email: '', initials: 'U' };
  try {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return fallback;
    const user = JSON.parse(stored);
    const raw: string = user.full_name || user.name || user.email?.split('@')[0] || 'User';
    const name = raw.charAt(0).toUpperCase() + raw.slice(1);
    const initials = name.split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2) || 'U';
    return { name, email: user.email || '', initials };
  } catch {
    return fallback;
  }
};
