'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, X } from 'lucide-react';
import { usePortal, readPortalUser } from './PortalContext';
import type { PortalUser } from './types';

export default function PortalSidebar({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const config = usePortal();
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<PortalUser>({ name: 'User', email: '', initials: 'U' });

  // Close the drawer on mobile after navigating
  useEffect(() => {
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (config) setUser(readPortalUser(config.storageKey));
  }, [config]);

  if (!config) return null;

  const handleLogout = () => {
    localStorage.removeItem(config.storageKey);
    router.push(config.logoutPath);
  };

  const groups = config.navGroups
    .map(g => ({ ...g, items: g.items.filter(i => !i.hidden && (!config.canSee || config.canSee(i))) }))
    .filter(g => g.items.length > 0);

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 z-40 bg-gray-900/50 backdrop-blur-sm md:hidden" onClick={onClose} />
      )}

      <aside
        className={`fixed inset-y-0 right-0 z-50 flex h-screen w-72 max-w-[85vw] flex-col border-l border-gray-200/80 bg-white transition-transform duration-300 ease-in-out md:left-0 md:right-auto md:w-64 md:max-w-none md:border-l-0 md:border-r ${
          isOpen ? 'translate-x-0 shadow-2xl' : 'translate-x-full md:translate-x-0'
        }`}
      >
        {/* Logo — same height as the top bar */}
        <div className="relative flex h-16 items-center border-b border-gray-200/80 px-5">
          <div className="relative h-10 w-full pr-8 md:pr-0">
            <Image src="/logo.jpeg" alt="INSTAFITCORE" fill className="object-contain object-left" priority />
          </div>
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="absolute right-3 flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 md:hidden"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {groups.map(group => (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-gray-400">{group.label}</p>
              <div className="space-y-0.5">
                {group.items.map(item => {
                  const Icon = item.icon;
                  const isActive = pathname === item.path || pathname?.startsWith(`${item.path}/`);
                  return (
                    <Link
                      key={item.path}
                      href={item.path}
                      aria-current={isActive ? 'page' : undefined}
                      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
                        isActive ? 'bg-[#8ED26B]/12 text-gray-900' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                      }`}
                    >
                      {isActive && <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-[#8ED26B]" />}
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all duration-200 ${
                          isActive
                            ? 'bg-gradient-to-br from-[#8ED26B] to-[#5FA83F] text-white shadow-sm shadow-[#8ED26B]/40'
                            : 'bg-gray-100 text-gray-500 group-hover:bg-gray-200 group-hover:text-gray-700'
                        }`}
                      >
                        <Icon size={16} />
                      </span>
                      <span className={`truncate ${isActive ? 'font-semibold' : ''}`}>{item.name}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-gray-200/80 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-gray-50 px-3 py-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8ED26B] to-[#5FA83F] text-xs font-bold text-white">
              {user.initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-gray-800">{user.name}</p>
              <p className="truncate text-[11px] text-gray-400">{user.email || config.name}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              aria-label="Logout"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-red-50 hover:text-red-600"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
