'use client';

import { useState, type ReactNode } from 'react';
import { PortalContext } from './PortalContext';
import PortalSidebar from './PortalSidebar';
import PortalTopbar from './PortalTopbar';
import type { PortalConfig } from './types';

/** Shared layout (sidebar + sticky top bar) for the Client, Admin and Executor portals. */
export default function PortalShell({ config, children }: { config: PortalConfig; children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <PortalContext.Provider value={config}>
      <div className="min-h-screen bg-gray-50">
        <PortalSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <div className="flex min-h-screen min-w-0 flex-col transition-all duration-300 md:ml-64">
          <PortalTopbar onMenuClick={() => setSidebarOpen(true)} />
          <main className={`min-w-0 flex-1 ${config.mainClassName || ''}`}>{children}</main>
        </div>
      </div>
    </PortalContext.Provider>
  );
}
