'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/app/utils/supabase/client';
import {
  ShieldCheck,
  Package,
  X,
  Loader2,
  Clock,
  Navigation,
  Briefcase,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  Phone,
  AlertTriangle,
  Filter,
  Search,
  MapPin,
  Layers,
  ListChecks,
  Hourglass,
  XCircle,
  UserRound,
  StickyNote,
} from 'lucide-react';
import PageHeader from '@/app/components/portal/PageHeader';
import { effectiveOrderStatus } from '@/app/utils/rejection';

// Haversine formula — straight-line distance in km
const getDistanceKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// Jobs from modular_projects are tagged source: 'modular' in fetchOrders
const isModularJob = (order: { source?: string }) => order?.source === 'modular';

// "2026-12-22" → "22 Dec 2026" (date-only strings are read as local dates)
const fmtJobDate = (raw?: string | null) => {
  if (!raw) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00`) : new Date(raw);
  return isNaN(d.getTime()) ? raw : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

// Schedule slots are 2 hours long and saved as their start "HH:MM"
const SLOT_STARTS = [9, 11, 13, 15, 17, 19];
const to12h = (h: number, m = 0) => `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
const fmtJobTime = (raw?: string | null) => {
  const m = raw?.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return raw || '';
  const h = Number(m[1]), min = Number(m[2]);
  return min === 0 && SLOT_STARTS.includes(h) ? `${to12h(h)} – ${to12h(h + 2)}` : to12h(h, min);
};

// Removed completed statuses to hide them entirely from the view
type StatusFilter = 'all' | 'pending' | 'failed';

// 1. EXTRACT LOGIC TO AN INNER CLIENT COMPONENT
function ExecutorOrdersContent() {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();

  // ── Auth & Session State ──
  const [activeSession, setActiveSession] = useState<{ type: 'executor' | 'user'; id: string; name: string; email: string; role?: string } | null>(null);

  // ── Orders State ──
  const [orders, setOrders] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  // ── Filter Bar State ──
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  
  // Defaulting to TODAY's date to only show current day orders by default
  const [filterDate, setFilterDate] = useState<string>(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  // ── Error / Block State ──
  const [actionError, setActionError] = useState('');

  // ── User Geolocation ──
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);

  // ── Mobile card expand/collapse state ──
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const toggleExpanded = (key: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  // ── Check if any order is currently strictly 'in_progress' ──
  const hasInProgress = orders.some(o => ['in_progress', 'ongoing'].includes((o.status || '').toLowerCase()));

  // ── Pick up ?filter= from the dashboard's metric cards on load ──
  useEffect(() => {
    const incoming = searchParams.get('filter') as StatusFilter | null;
    if (incoming && ['all', 'pending', 'failed'].includes(incoming)) {
      setStatusFilter(incoming);
    }
  }, [searchParams]);

  // ── Check Session on Mount ──
  const checkSession = () => {
    const eUser = localStorage.getItem('executorUser');
    const aUser = localStorage.getItem('adminUser');

    if (eUser) {
      const u = JSON.parse(eUser);
      setActiveSession({ type: 'executor', id: u.id, name: u.full_name || u.name || 'Executor', email: u.email, role: u.role });
    } else if (aUser) {
      const u = JSON.parse(aUser);
      setActiveSession({ type: 'user', id: u.id, name: u.full_name || u.name || 'Admin', email: u.email, role: u.role });
    } else {
      setActiveSession(null);
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    checkSession();
    const handleStorageChange = () => checkSession();
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // ── Fetch geolocation once on mount ──
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {}
    );
  }, []);

  // ── Fetch Orders ──
  useEffect(() => {
    if (activeSession) {
      fetchOrders();
    }
  }, [activeSession]);

  const fetchOrders = async () => {
    setLoadingOrders(true);
    let query = supabase.from('orders').select('*').order('created_at', { ascending: false });

    if (activeSession?.type === 'executor') {
      query = query.eq('assigned_executor_id', activeSession.id);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching assigned orders:', error);
    }

    let modularNormalized: any[] = [];
    let modularQuery = supabase
      .from('modular_projects')
      .select('*')
      .order('created_at', { ascending: false });

    if (activeSession?.type === 'executor') {
      modularQuery = modularQuery.eq('assigned_executor_id', activeSession.id);
    }

    const { data: modularData, error: modularError } = await modularQuery;

    if (modularError) {
      console.error('Error fetching assigned modular projects:', modularError);
    } else if (modularData) {
      modularNormalized = modularData.map((p: any) => ({
        source: 'modular',
        id: p.id,
        job_id: p.job_id,
        order_id: p.job_id,
        product_name: 'Modular Interior Installation',
        customer_name: p.customer_name,
        phone: p.phone,
        status: p.status,
        scheduled_date: p.scheduled_date,
        address: p.address,
        city: p.city,
        state: p.state,
        pincode: p.pincode,
        remarks: p.project_details,
        type_of_service: 'Modular Interior Installation',
        assigned_executor_id: p.assigned_executor_id,
        created_at: p.created_at,
        updated_at: p.updated_at,
        latitude: null,
        longitude: null,
      }));
    }

    // Filter out 'completed' or 'done' statuses completely so they never show up
    // Executor-rejected jobs count as Failed (older rows only have executive_response = 'rejected')
    const normalOrders = (data || []).map(o => ({ ...o, status: effectiveOrderStatus(o) }));
    const combined = [...normalOrders, ...modularNormalized]
      .filter(o => {
        const s = (o.status || '').toLowerCase();
        return s !== 'completed' && s !== 'done';
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      
    setOrders(combined);
    setLoadingOrders(false);
  };

  // ── Safe Open Job Logic (WITH CARPENTER ROUTING & MULTI-JOB ALLOWANCE) ──
  const handleOpenJob = (e: React.MouseEvent | null, order: any, orderKey: string) => {
    if (e) e.stopPropagation();
    const statusStr = (order.status || 'pending').toLowerCase();
    
    // 🚨 TRAFFIC COP ROUTING LOGIC 🚨
    // Route by where the job comes from — modular_projects → carpenter flow,
    // orders table → furniture flow. (Not by the executor's role: a Carpenter
    // can also be assigned normal furniture orders.)
    const isCarpenter = isModularJob(order);

    const isFinished = ['failed', 'cancelled', 'rejected'].includes(statusStr);
    
    // Block opening pending/assigned jobs if one is actively being worked on
    // IMPORTANT: This block ONLY runs for Delivery (!isCarpenter). Carpenters bypass this entirely.
    if (!isCarpenter && hasInProgress && statusStr !== 'in_progress' && !isFinished) {
      setActionError('Please complete your current active job before accepting another.');
      window.scrollTo({ top: 0, behavior: 'smooth' }); // Scroll to top to see banner
      setTimeout(() => setActionError(''), 4500);
      return;
    }

    // Decide the correct base folder URL based on role
    const basePath = isCarpenter ? '/carpenter-job' : '/my-orders';

    // Jobs already in progress go straight to the execution screen
    if (['in_progress', 'ongoing', 'snag_reopened', 'awaiting_countertop', 'countertop_completed'].includes(statusStr)) {
      router.push(`${basePath}/${orderKey}/execute`);
      return;
    }

    // Pending/Assigned jobs go to the details screen to accept
    router.push(`${basePath}/${orderKey}`);
  };

  // ── Filtered Data (status + optional date filter) ──
  const matchesStatus = (order: (typeof orders)[number], filter: StatusFilter) => {
    const status = (order.status || 'pending').toLowerCase();
    if (filter === 'pending') return ['pending', 'scheduled', 'assigned', 'in_progress', 'ongoing', 'snag_reopened', 'awaiting_countertop', 'countertop_completed'].includes(status);
    if (filter === 'failed') return ['failed', 'cancelled', 'rejected'].includes(status);
    return true;
  };

  const matchesDate = (order: (typeof orders)[number]) => {
    if (!filterDate) return true;
    const orderDateRaw = order.scheduled_date || order.created_at;
    const parsed = orderDateRaw ? new Date(orderDateRaw) : null;
    const orderDate = parsed && !isNaN(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : null;
    return orderDate === filterDate;
  };

  const searchTerm = search.trim().toLowerCase();
  const matchesSearch = (order: (typeof orders)[number]) =>
    !searchTerm ||
    [order.customer_name, order.job_id, order.order_id, order.phone, order.city, order.product_name, order.address]
      .some((v) => String(v ?? '').toLowerCase().includes(searchTerm));

  const dateOrders = orders.filter((o) => matchesDate(o) && matchesSearch(o));
  const filteredOrders = dateOrders.filter(order => matchesStatus(order, statusFilter));
  const statusCounts: Record<StatusFilter, number> = {
    all: dateOrders.length,
    pending: dateOrders.filter(o => matchesStatus(o, 'pending')).length,
    failed: dateOrders.filter(o => matchesStatus(o, 'failed')).length,
  };

  const todayIso = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const FILTER_TABS = [
    { key: 'all' as const, label: 'All Jobs', short: 'All Jobs', icon: ListChecks, tone: 'text-sky-600 bg-sky-50' },
    { key: 'pending' as const, label: 'Pending & Active', short: 'Pending', icon: Hourglass, tone: 'text-amber-600 bg-amber-50' },
    { key: 'failed' as const, label: 'Failed / Cancelled', short: 'Failed', icon: XCircle, tone: 'text-red-600 bg-red-50' },
  ];

  const statusAccent = (statusStr: string) =>
    statusStr === 'in_progress' || statusStr === 'ongoing' ? 'before:bg-blue-500' :
    statusStr === 'failed' || statusStr === 'cancelled' || statusStr === 'rejected' || statusStr === 'snag_reopened' ? 'before:bg-red-500' :
    statusStr === 'awaiting_countertop' || statusStr === 'countertop_completed' ? 'before:bg-purple-500' :
    'before:bg-amber-400';

  const statusText = (o: { status?: string | null }) => (o.status || 'pending').replace(/_/g, ' ');

  const statusBadgeClasses = (statusStr: string) =>
    statusStr === 'in_progress' || statusStr === 'ongoing' ? 'bg-blue-50 text-blue-700 border-blue-200' :
    statusStr === 'failed' || statusStr === 'cancelled' || statusStr === 'rejected' ? 'bg-red-50 text-red-700 border-red-200' :
    statusStr === 'snag_reopened' ? 'bg-red-50 text-red-700 border-red-200' :
    statusStr === 'awaiting_countertop' || statusStr === 'countertop_completed' ? 'bg-purple-50 text-purple-700 border-purple-200' :
    'bg-amber-50 text-amber-700 border-amber-200';

  const statusDotClasses = (statusStr: string) =>
    statusStr === 'in_progress' || statusStr === 'ongoing' ? 'bg-blue-500' :
    statusStr === 'failed' || statusStr === 'cancelled' || statusStr === 'snag_reopened' ? 'bg-red-500' :
    statusStr === 'awaiting_countertop' || statusStr === 'countertop_completed' ? 'bg-purple-500' :
    'bg-amber-500';

  return (
    <main className="flex-1 max-w-[90rem] w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8">
      <PageHeader title="My Orders" subtitle="Your assigned jobs — open one to view details or start execution" />

      {/* ================================= ERRORS ================================= */}
      {actionError && (
        <div className="mb-4 flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-700 text-sm font-bold px-4 py-3 rounded-xl shadow-sm anim-fade">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {/* ================================= STATUS CARDS + TOOLBAR ================================= */}
      {activeSession && !loadingOrders && (
        <div className="mb-5 sm:mb-6 space-y-3">
          {/* Summary cards (counts only — filter with the Status dropdown) */}
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {FILTER_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <div key={tab.key} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 rounded-2xl border border-gray-200 bg-white p-3 sm:p-5 shadow-sm">
                  <span className={`flex h-9 w-9 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl ${tab.tone}`}>
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xl sm:text-3xl font-black leading-none tabular-nums text-gray-900">{statusCounts[tab.key]}</span>
                    <span className="mt-1 block text-[11px] sm:text-xs font-bold text-gray-500 leading-tight truncate">
                      <span className="sm:hidden">{tab.short}</span>
                      <span className="hidden sm:inline">{tab.label}</span>
                    </span>
                  </span>
                </div>
              );
            })}
          </div>

          {/* Toolbar: search + date */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 rounded-2xl border border-gray-200 bg-white p-2.5 shadow-sm">
            <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, Job ID, phone or city"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-10 pr-9 text-sm font-medium text-gray-800 placeholder-gray-400 outline-none focus:border-[#8ED26B] focus:bg-white focus:ring-2 focus:ring-[#8ED26B]/20"
              />
              {search && (
                <button onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-700">
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Status filter dropdown */}
            <div className="relative shrink-0">
              <Filter size={15} className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${statusFilter === 'all' ? 'text-gray-400' : 'text-[#4E9A2E]'}`} />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                aria-label="Filter by status"
                className={`appearance-none rounded-xl border py-2.5 pl-9 pr-9 text-sm font-bold outline-none cursor-pointer focus:ring-2 focus:ring-[#8ED26B]/20 focus:border-[#8ED26B] max-w-[11rem] sm:max-w-none ${
                  statusFilter === 'all' ? 'border-gray-200 bg-gray-50 text-gray-700' : 'border-[#8ED26B] bg-[#edfae3] text-[#2f6b1a]'
                }`}
              >
                {FILTER_TABS.map((tab) => (
                  <option key={tab.key} value={tab.key}>{tab.label} ({statusCounts[tab.key]})</option>
                ))}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <div className="min-w-0 flex-1 lg:flex-none overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
                <div className="inline-flex flex-nowrap items-center gap-1 rounded-xl bg-gray-100 p-1">
                  <button
                    onClick={() => setFilterDate(todayIso)}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-bold transition-all ${
                      filterDate === todayIso ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    onClick={() => setFilterDate('')}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-bold transition-all ${
                      !filterDate ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    All Dates
                  </button>
                  <label className={`shrink-0 flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition-all cursor-pointer ${
                    filterDate && filterDate !== todayIso ? 'bg-white shadow-sm ring-1 ring-gray-200' : ''
                  }`}>
                    <CalendarDays size={15} className="shrink-0 text-gray-400" />
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      aria-label="Pick a date"
                      className="w-[8.25rem] bg-transparent text-sm font-semibold text-gray-700 outline-none"
                    />
                  </label>
                </div>
              </div>
              <span className="hidden sm:inline shrink-0 whitespace-nowrap pl-1 pr-2 text-xs font-bold text-gray-500">
                <span className="text-gray-900">{filteredOrders.length}</span> of {orders.length}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ================================= EMPTY / AUTH / LOADING STATES ================================= */}
      {!activeSession ? (
        <div className="bg-white rounded-3xl border border-gray-200 p-8 sm:p-16 text-center shadow-sm max-w-2xl mx-auto mt-6 sm:mt-10">
          <ShieldCheck size={48} className="mx-auto text-gray-200 mb-4 sm:mb-5 sm:w-14 sm:h-14" />
          <h2 className="text-xl sm:text-2xl font-bold text-gray-800 mb-2">Please sign in</h2>
          <p className="text-sm sm:text-base text-gray-500 font-medium">Log in to see the jobs assigned to you.</p>
        </div>
      ) : loadingOrders ? (
        <div className="space-y-3">
          {[0, 1, 2].map((k) => (
            <div key={k} className="h-24 rounded-2xl border border-gray-100 bg-white shadow-sm animate-pulse" />
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-gray-200 border-dashed p-8 sm:p-14 text-center shadow-sm mb-10">
          <Package size={44} className="mx-auto text-gray-200 mb-4" />
          <h2 className="text-base sm:text-lg font-bold text-gray-700 mb-1">No jobs found</h2>
          <p className="text-sm text-gray-400 max-w-md mx-auto mb-5">
            {filterDate === todayIso ? 'Nothing matches for today.' : 'Nothing matches these filters.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {filterDate && (
              <button onClick={() => setFilterDate('')} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50">
                Show all dates
              </button>
            )}
            {(search || statusFilter !== 'all') && (
              <button onClick={() => { setSearch(''); setStatusFilter('all'); }} className="rounded-xl bg-gray-900 px-4 py-2 text-sm font-bold text-white hover:bg-gray-800">
                Clear filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* ================================= MOBILE / TABLET: CARDS (< lg) ================================= */}
          <div className="flex flex-col gap-3 lg:hidden mb-10">
            {filteredOrders.map((order) => {
              const addressQuery = encodeURIComponent(`${order.address || ''} ${order.city || ''} ${order.pincode || ''}`.trim());
              const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${addressQuery}`;
              const orderKey = order.id ?? order.job_id ?? order.order_id;
              const distanceKm = order.latitude && order.longitude && userLocation ? getDistanceKm(userLocation.lat, userLocation.lng, order.latitude, order.longitude) : null;
              const statusStr = (order.status || 'pending').toLowerCase();
              const isExpanded = expandedIds.has(orderKey);
              const isCarpenter = isModularJob(order);

              return (
                <article
                  key={orderKey}
                  className={`relative overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm before:absolute before:inset-y-0 before:left-0 before:w-1 ${statusAccent(statusStr)}`}
                >
                  {/* Summary */}
                  <button onClick={() => toggleExpanded(orderKey)} aria-expanded={isExpanded} className="w-full text-left pl-4 pr-3.5 pt-3.5 pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold font-mono text-gray-400 truncate">{order.job_id || 'No Job ID'}</p>
                        <h3 className="mt-0.5 text-[15px] font-bold leading-snug text-gray-900 line-clamp-2">{order.product_name || 'Service Request'}</h3>
                      </div>
                      <span className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${statusBadgeClasses(statusStr)}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${statusDotClasses(statusStr)}`} />
                        {statusText(order)}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-gray-700 min-w-0">
                        <UserRound size={13} className="shrink-0 text-gray-400" />
                        <span className="truncate">{order.customer_name || 'N/A'}</span>
                      </span>
                      <span className="flex items-center gap-1.5 font-semibold text-gray-700 min-w-0">
                        <MapPin size={13} className="shrink-0 text-gray-400" />
                        <span className="truncate">{order.city || '—'}{distanceKm !== null ? ` · ${distanceKm.toFixed(1)} km` : ''}</span>
                      </span>
                      <span className="col-span-2 flex items-center gap-1.5 font-semibold text-gray-700 min-w-0">
                        <Clock size={13} className="shrink-0 text-[#5FA83F]" />
                        <span className="truncate">
                          {fmtJobDate(order.scheduled_date) || 'Date TBD'}
                          {order.scheduled_time ? <span className="text-gray-500 font-medium"> · {fmtJobTime(order.scheduled_time)}</span> : null}
                        </span>
                      </span>
                    </div>
                  </button>

                  {/* Expanded details */}
                  {isExpanded && (
                    <div className="mx-4 mb-3 space-y-2.5 rounded-xl bg-gray-50 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                          isCarpenter ? 'border-purple-200 bg-purple-50 text-purple-700' : 'border-[#8ED26B]/40 bg-[#edfae3] text-[#4E9A2E]'
                        }`}>
                          {isCarpenter ? <Layers size={10} /> : <Briefcase size={10} />} {order.type_of_service || (isCarpenter ? 'Modular' : 'Standard')}
                        </span>
                        {!isCarpenter && (order.order_id || order.id) && (
                          <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-gray-500 border border-gray-200">
                            ORD {order.order_id || order.id?.substring(0, 8)}
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Address</p>
                        <p className="mt-0.5 font-medium leading-relaxed text-gray-700">{order.address || 'No address'}</p>
                        <p className="text-[11px] font-semibold text-gray-500">{[order.city, order.state, order.pincode].filter(Boolean).join(', ')}</p>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Phone</p>
                          <p className="font-semibold text-gray-700">{order.phone || '—'}</p>
                        </div>
                        <div className="min-w-0 text-right">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Assigned to</p>
                          <p className="font-semibold text-gray-700 truncate">{order.assigned_executor_name || activeSession.name}</p>
                        </div>
                      </div>
                      {order.remarks && (
                        <div className="rounded-lg border border-amber-100 bg-amber-50 p-2.5 text-amber-800">
                          <p className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-600"><StickyNote size={11} /> Instructions</p>
                          <p className="font-medium leading-snug">{order.remarks}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Quick actions — always visible */}
                  <div className="flex items-center gap-2 border-t border-gray-100 px-3 py-2.5 pl-4">
                    {order.phone ? (
                      <a href={`tel:${order.phone}`} aria-label={`Call ${order.customer_name || 'customer'}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#8ED26B]/40 bg-[#edfae3] text-[#4E9A2E] active:scale-95">
                        <Phone size={16} />
                      </a>
                    ) : null}
                    {order.address ? (
                      <a href={mapsUrl} target="_blank" rel="noopener noreferrer" aria-label="Open in Maps" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600 active:scale-95">
                        <Navigation size={16} />
                      </a>
                    ) : null}
                    <button
                      onClick={() => toggleExpanded(orderKey)}
                      aria-label={isExpanded ? 'Hide details' : 'Show details'}
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                        isExpanded ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-500'
                      }`}
                    >
                      <ChevronDown size={17} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                    <button
                      onClick={(e) => handleOpenJob(e, order, orderKey)}
                      className="ml-auto flex h-10 flex-1 max-w-[11rem] items-center justify-center gap-1.5 rounded-xl bg-gray-900 px-4 text-xs font-black uppercase tracking-wider text-white shadow-sm active:scale-[0.98] active:bg-[#5FA83F]"
                    >
                      Open Job <ChevronRight size={15} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* ================================= DESKTOP: EXPANDABLE ROWS (lg+) ================================= */}
          <div className="hidden lg:block bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden mb-10">
            <div className="grid grid-cols-[minmax(0,2.3fr)_minmax(0,1.6fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto] items-center gap-4 bg-gray-50 border-b border-gray-200 pl-7 pr-6 py-3 text-[10px] font-black uppercase tracking-wider text-gray-400">
              <span>Job</span>
              <span>Customer</span>
              <span>Schedule</span>
              <span>Status</span>
              <span className="w-[176px] text-right">Action</span>
            </div>

            <div className="divide-y divide-gray-100">
              {filteredOrders.map((order) => {
                const addressQuery = encodeURIComponent(`${order.address || ''} ${order.city || ''} ${order.pincode || ''}`.trim());
                const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${addressQuery}`;
                const orderKey = order.id ?? order.job_id ?? order.order_id;
                const distanceKm = order.latitude && order.longitude && userLocation ? getDistanceKm(userLocation.lat, userLocation.lng, order.latitude, order.longitude) : null;
                const statusStr = (order.status || 'pending').toLowerCase();
                const isCarpenter = isModularJob(order);
                const isExpanded = expandedIds.has(orderKey);

                return (
                  <div
                    key={orderKey}
                    className={`relative before:absolute before:inset-y-0 before:left-0 before:w-1 ${statusAccent(statusStr)} transition-colors ${isExpanded ? 'bg-[#fbfdf9]' : 'hover:bg-gray-50/70'}`}
                  >
                    {/* Summary row */}
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpanded(orderKey)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleExpanded(orderKey); } }}
                      className="grid grid-cols-[minmax(0,2.3fr)_minmax(0,1.6fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto] items-center gap-4 pl-7 pr-6 py-4 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#8ED26B]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${isCarpenter ? 'bg-purple-50 text-purple-600' : 'bg-[#edfae3] text-[#4E9A2E]'}`}>
                          {isCarpenter ? <Layers size={18} /> : <Package size={18} />}
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-bold text-gray-900 text-sm truncate" title={order.product_name || ''}>{order.product_name || 'Service Request'}</h3>
                          <p className="text-[11px] font-bold text-gray-400 font-mono truncate">{order.job_id || 'No Job ID'}</p>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-800 truncate">{order.customer_name || 'N/A'}</p>
                        <p className="text-xs font-semibold text-gray-500 truncate">
                          {order.city || '—'}{distanceKm !== null ? ` · ${distanceKm.toFixed(1)} km` : ''}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm font-bold text-gray-800">
                          <CalendarDays size={14} className="text-[#5FA83F] shrink-0" />
                          <span className="truncate">{fmtJobDate(order.scheduled_date) || 'Date TBD'}</span>
                        </p>
                        <p className="text-xs font-semibold text-gray-500 ml-5 truncate">{order.scheduled_time ? fmtJobTime(order.scheduled_time) : 'Time TBD'}</p>
                      </div>

                      <div>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border ${statusBadgeClasses(statusStr)}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusDotClasses(statusStr)}`} />
                          {statusText(order)}
                        </span>
                      </div>

                      <div className="flex w-[176px] items-center justify-end gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); handleOpenJob(null, order, orderKey); }}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-gray-900 hover:bg-[#5FA83F] text-white text-[11px] font-black uppercase tracking-wider rounded-xl transition-colors shadow-sm active:scale-95"
                        >
                          Open Job <ChevronRight size={13} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); toggleExpanded(orderKey); }}
                          title={isExpanded ? 'Hide details' : 'Show details'}
                          aria-label={isExpanded ? 'Hide details' : 'Show details'}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                            isExpanded ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400 hover:text-gray-800'
                          }`}
                        >
                          <ChevronDown size={16} className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* Expanded details */}
                    {isExpanded && (
                      <div className="pl-7 pr-6 pb-5">
                        <div className="grid grid-cols-2 xl:grid-cols-4 gap-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Job Reference</p>
                            <p className="text-xs font-bold text-gray-500 font-mono">JOB <span className="text-gray-800">{order.job_id || 'N/A'}</span></p>
                            {!isCarpenter && (
                              <p className="text-xs font-bold text-gray-500 font-mono mt-0.5">ORD <span className="text-gray-800">{order.order_id || order.id?.substring(0, 8)}</span></p>
                            )}
                            <span className={`inline-flex items-center gap-1 mt-2 text-[10px] font-bold px-2 py-0.5 rounded border ${
                              isCarpenter ? 'text-purple-700 bg-purple-50 border-purple-200' : 'text-[#4E9A2E] bg-[#edfae3] border-[#8ED26B]/40'
                            }`}>
                              {isCarpenter ? <Layers size={10} /> : <Briefcase size={10} />} {order.type_of_service || 'Standard'}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Customer</p>
                            <p className="text-sm font-bold text-gray-800 break-words">{order.customer_name || 'N/A'}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs font-semibold text-gray-500">{order.phone || '—'}</span>
                              {order.phone && (
                                <a
                                  href={`tel:${order.phone}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#edfae3] text-[#4E9A2E] border border-[#8ED26B]/40 text-[10px] font-bold hover:bg-[#8ED26B] hover:text-white transition-colors"
                                >
                                  <Phone size={10} /> Call
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Location</p>
                            <p className="text-xs font-semibold text-gray-700 leading-relaxed break-words">{order.address || 'No address'}</p>
                            <p className="text-[11px] font-bold text-gray-400 mt-0.5">{[order.city, order.state, order.pincode].filter(Boolean).join(', ')}</p>
                            <div className="flex items-center gap-2 mt-2 flex-wrap">
                              {order.address && (
                                <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[10px] font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-100 hover:bg-blue-100 transition-colors">
                                  <Navigation size={12} /> Map View
                                </a>
                              )}
                              {distanceKm !== null && (
                                <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-2 py-1 rounded-md">{distanceKm.toFixed(1)} km away</span>
                              )}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Schedule</p>
                            <p className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
                              <Clock size={13} className="text-[#5FA83F]" /> {fmtJobDate(order.scheduled_date) || 'Date TBD'}
                            </p>
                            <p className="text-xs font-semibold text-gray-500 ml-5">{order.scheduled_time ? fmtJobTime(order.scheduled_time) : 'Time TBD'}</p>
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mt-3 mb-0.5">Assigned To</p>
                            <p className="text-xs font-bold text-gray-700">{order.assigned_executor_name || activeSession.name}</p>
                          </div>

                          {order.remarks && (
                            <div className="col-span-2 xl:col-span-4 text-xs font-semibold text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-100 leading-relaxed">
                              <span className="uppercase tracking-wider text-[10px] font-black flex items-center gap-1 mb-0.5 text-amber-600"><StickyNote size={11} /> Instructions</span>
                              {order.remarks}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

    </main>
  );
}

// 2. MAIN EXPORT WRAPPED IN SUSPENSE
export default function ExecutorOrdersPage() {
  return (
    <Suspense fallback={
      <div className="flex flex-col items-center justify-center h-56 sm:h-64 space-y-4 bg-white m-8 rounded-3xl border border-gray-100 shadow-sm">
        <Loader2 size={36} className="animate-spin text-[#8ED26B]" />
        <p className="text-xs sm:text-sm font-bold text-gray-400 uppercase tracking-widest">Loading Dashboard...</p>
      </div>
    }>
      <ExecutorOrdersContent />
    </Suspense>
  );
}