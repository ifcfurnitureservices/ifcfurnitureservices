'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, ChevronRight, ChevronDown, CalendarDays, Settings, LogOut, Plus } from 'lucide-react';
import { usePortal, findNavItem, readPortalUser } from './PortalContext';
import type { PortalUser } from './types';

export default function PortalTopbar({ onMenuClick }: { onMenuClick: () => void }) {
  const config = usePortal();
  const pathname = usePathname();
  const router = useRouter();
  const nav = findNavItem(config, pathname);
  const [user, setUser] = useState<PortalUser>({ name: 'User', email: '', initials: 'U' });
  const [today, setToday] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Browser-only values are read after mount to avoid hydration mismatches
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (config) setUser(readPortalUser(config.storageKey));
    setToday(new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }));
  }, [config]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  if (!config) return null;

  const handleLogout = () => {
    localStorage.removeItem(config.storageKey);
    router.push(config.logoutPath);
  };

  const quick = config.quickAction;

  return (
    <div className="sticky top-0 z-30 h-16 border-b border-gray-200/80 bg-white/85 backdrop-blur-md">
      <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            onClick={onMenuClick}
            aria-label="Open menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 md:hidden"
          >
            <Menu size={18} />
          </button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            <span className="hidden text-gray-400 sm:inline">{config.name}</span>
            {nav && (
              <>
                <ChevronRight size={14} className="hidden shrink-0 text-gray-300 sm:inline" />
                <span className="hidden text-gray-400 lg:inline">{nav.section}</span>
                <ChevronRight size={14} className="hidden shrink-0 text-gray-300 lg:inline" />
                <span className="truncate font-semibold text-gray-900">{nav.name}</span>
              </>
            )}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {today && (
            <span className="hidden items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-500 lg:inline-flex">
              <CalendarDays size={14} className="text-[#8ED26B]" /> {today}
            </span>
          )}
          {quick && pathname !== quick.href && (
            <Link
              href={quick.href}
              className="hidden items-center gap-1.5 rounded-lg bg-[#8ED26B] px-3 py-1.5 text-xs font-bold text-white shadow-sm shadow-[#8ED26B]/30 transition hover:brightness-95 sm:inline-flex"
            >
              <Plus size={14} /> {quick.label}
            </Link>
          )}

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen(o => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="flex items-center gap-2 rounded-xl border border-transparent py-1 pl-1 pr-2 transition hover:border-gray-200 hover:bg-gray-50"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#8ED26B] to-[#5FA83F] text-xs font-bold text-white">
                {user.initials}
              </span>
              <span className="hidden max-w-[140px] truncate text-sm font-semibold text-gray-800 sm:block">{user.name}</span>
              <ChevronDown size={14} className={`hidden text-gray-400 transition sm:block ${menuOpen ? 'rotate-180' : ''}`} />
            </button>

            {menuOpen && (
              <div role="menu" className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
                <div className="border-b border-gray-100 bg-gray-50/70 px-4 py-3">
                  <p className="truncate text-sm font-semibold text-gray-900">{user.name}</p>
                  <p className="truncate text-xs text-gray-500">{user.email || config.name}</p>
                </div>
                <div className="p-1.5">
                  {config.settingsPath && (
                    <Link
                      href={config.settingsPath}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-gray-700 transition hover:bg-gray-50"
                    >
                      <Settings size={15} className="text-gray-400" /> Settings
                    </Link>
                  )}
                  <button
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-red-600 transition hover:bg-red-50"
                  >
                    <LogOut size={15} /> Logout
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
