import type { LucideIcon } from 'lucide-react';

export type PortalNavItem = {
  name: string;
  path: string;
  icon: LucideIcon;
  /** Small label shown above page titles + in the breadcrumb */
  section: string;
  /** Reachable page that should not be listed in the sidebar (e.g. sub-pages of Settings) */
  hidden?: boolean;
};

export type PortalNavGroup = { label: string; items: PortalNavItem[] };

export type PortalConfig = {
  /** e.g. "Client Portal" */
  name: string;
  navGroups: PortalNavGroup[];
  /** localStorage key that holds the logged-in user */
  storageKey: string;
  /** Where to go after logout */
  logoutPath: string;
  /** Profile-menu "Settings" link */
  settingsPath?: string;
  /** Green quick-action button in the top bar */
  quickAction?: { label: string; href: string };
  /** Hide items the current user may not open */
  canSee?: (item: PortalNavItem) => boolean;
  /** Padding etc. for the <main> area */
  mainClassName?: string;
};

export type PortalUser = { name: string; email: string; initials: string };
