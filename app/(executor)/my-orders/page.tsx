'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/app/utils/supabase/client';
import {
  User,
  ShieldCheck,
  Package,
  X,
  Loader2,
  Clock,
  Navigation,
  Briefcase,
  ChevronRight,
  ChevronDown,
  Filter,
  CalendarDays,
  Phone,
  AlertTriangle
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

  const dateOrders = orders.filter(matchesDate);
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

  const FILTER_TABS: { key: StatusFilter; label: string; dot: string }[] = [
    { key: 'all', label: 'All Jobs', dot: 'bg-gray-400' },
    { key: 'pending', label: 'Pending & Active', dot: 'bg-amber-500' },
    { key: 'failed', label: 'Failed / Cancelled', dot: 'bg-red-500' },
  ];

  const statusBadgeClasses = (statusStr: string) =>
    statusStr === 'in_progress' || statusStr === 'ongoing' ? 'bg-blue-50 text-blue-700 border-blue-200' :
    statusStr === 'failed' || statusStr === 'cancelled' ? 'bg-red-50 text-red-700 border-red-200' :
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

      {/* ================================= FILTER BAR & ERRORS ================================= */}
      {actionError && (
        <div className="mb-4 flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-700 text-sm font-bold px-4 py-3 rounded-xl shadow-sm anim-fade">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {activeSession && !loadingOrders && (
        <div className="mb-5 sm:mb-6 rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
            <div className="flex min-w-max flex-nowrap items-center gap-2 p-2 sm:gap-3">
              {/* Status tabs */}
              <span className="hidden shrink-0 items-center gap-1.5 pl-2 pr-1 text-[10px] font-black uppercase tracking-wider text-gray-400 sm:inline-flex">
                <Filter size={13} /> Status
              </span>
              <div role="tablist" className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gray-100 p-1">
                {FILTER_TABS.map(tab => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStatusFilter(tab.key)}
                      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-bold transition-all ${
                        active ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-800'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${tab.dot}`} />
                      {tab.label}
                      <span className={`min-w-[1.5rem] rounded-md px-1.5 py-0.5 text-center text-[11px] font-black ${
                        active ? 'bg-[#8ED26B] text-white' : 'bg-white text-gray-500'
                      }`}>
                        {statusCounts[tab.key]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <span className="h-8 w-px shrink-0 bg-gray-200" />

              {/* Date filter */}
              <span className="hidden shrink-0 items-center gap-1.5 px-1 text-[10px] font-black uppercase tracking-wider text-gray-400 sm:inline-flex">
                <CalendarDays size={13} /> Date
              </span>
              <div className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gray-100 p-1">
                <button
                  onClick={() => setFilterDate(todayIso)}
                  className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-bold transition-all ${
                    filterDate === todayIso ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  Today
                </button>
                <button
                  onClick={() => setFilterDate('')}
                  className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-bold transition-all ${
                    !filterDate ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-800'
                  }`}
                >
                  All Dates
                </button>
                <label className={`flex items-center gap-2 rounded-lg px-3 py-1.5 transition-all ${
                  filterDate && filterDate !== todayIso ? 'bg-white shadow-sm ring-1 ring-gray-200' : ''
                }`}>
                  <CalendarDays size={15} className="shrink-0 text-gray-400" />
                  <input
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className="w-[8.5rem] bg-transparent text-sm font-semibold text-gray-700 outline-none"
                  />
                  {filterDate && (
                    <button onClick={() => setFilterDate('')} title="Clear date" className="shrink-0 text-gray-400 transition-colors hover:text-red-500">
                      <X size={14} />
                    </button>
                  )}
                </label>
              </div>

              {/* Result count */}
              <span className="ml-auto shrink-0 whitespace-nowrap pl-3 pr-2 text-xs font-bold text-gray-500">
                Showing <span className="text-gray-900">{filteredOrders.length}</span> of {orders.length} jobs
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ================================= EMPTY / AUTH / LOADING STATES ================================= */}
      {!activeSession ? (
        <div className="bg-white rounded-3xl border border-gray-200 p-8 sm:p-16 text-center shadow-sm max-w-2xl mx-auto mt-6 sm:mt-10">
          <ShieldCheck size={48} className="mx-auto text-gray-200 mb-4 sm:mb-5 sm:w-14 sm:h-14" />
          <h2 className="text-xl sm:text-2xl font-bold text-gray-800 mb-2">Secure Access Required</h2>
          <p className="text-sm sm:text-base text-gray-500 mb-6 sm:mb-8 font-medium">Please authenticate using the header menu to access the dispatch matrix.</p>
        </div>
      ) : loadingOrders ? (
        <div className="flex flex-col items-center justify-center h-56 sm:h-64 space-y-4 bg-white rounded-3xl border border-gray-100 shadow-sm">
          <Loader2 size={36} className="animate-spin text-[#8ED26B]" />
          <p className="text-xs sm:text-sm font-bold text-gray-400 uppercase tracking-widest">Compiling Database...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-gray-200 border-dashed p-8 sm:p-16 text-center shadow-sm mb-10">
          <Package size={48} className="mx-auto text-gray-200 mb-4 sm:w-14 sm:h-14" />
          <h2 className="text-base sm:text-lg font-bold text-gray-600 mb-2">Registry Empty</h2>
          <p className="text-sm text-gray-400 max-w-md mx-auto">No job records match the selected operational filters.</p>
        </div>
      ) : (
        <>
          {/* ================================= MOBILE: CARD LIST (< lg) ================================= */}
          <div className="flex flex-col gap-2.5 lg:hidden mb-10">
            {filteredOrders.map((order) => {
              const addressQuery = encodeURIComponent(`${order.address || ''} ${order.city || ''} ${order.pincode || ''}`.trim());
              const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${addressQuery}`;
              const orderKey = order.id ?? order.job_id ?? order.order_id;
              const distanceKm = order.latitude && order.longitude && userLocation ? getDistanceKm(userLocation.lat, userLocation.lng, order.latitude, order.longitude) : null;
              const statusStr = (order.status || 'pending').toLowerCase();
              const isExpanded = expandedIds.has(orderKey);
              
              const isCarpenter = isModularJob(order);

              return (
                <div key={orderKey} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">

                  {/* ── Always-visible summary row ── */}
                  <button
                    onClick={() => toggleExpanded(orderKey)}
                    className="w-full text-left p-3.5 flex items-start gap-3"
                  >
                    <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${statusDotClasses(statusStr)}`} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-gray-900 text-sm leading-snug truncate">
                          {order.product_name || 'Service Request'}
                        </h3>
                        <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider border ${statusBadgeClasses(statusStr)}`}>
                          {order.status?.replace('_', ' ') || 'Pending'}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-gray-500 truncate mt-0.5">{order.customer_name || 'N/A'}</p>
                      <div className="flex items-center gap-2.5 mt-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-gray-500">
                          <Clock size={11} className="text-[#8ED26B]" />
                          {order.scheduled_date || 'TBD'}
                        </span>
                        {distanceKm !== null && (
                          <span className="text-[10px] font-bold text-gray-400">{distanceKm.toFixed(1)} km away</span>
                        )}
                      </div>
                    </div>

                    <ChevronRight
                      size={16}
                      className={`shrink-0 mt-1 text-gray-300 transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}
                    />
                  </button>

                  {/* ── Expanded details ── */}
                  {isExpanded && (
                    <div className="px-3.5 pb-3.5 border-t border-gray-100 pt-3">

                      <div className="flex flex-col gap-0.5 mb-3">
                        <span className="text-[10px] font-bold text-gray-400 tracking-wider font-mono">
                          JOB: <span className="text-gray-600">{order.job_id || 'N/A'}</span>
                        </span>
                        {!isCarpenter && (
                           <span className="text-[10px] font-bold text-gray-400 tracking-wider font-mono">
                             ORD: <span className="text-gray-600">{order.order_id || order.id?.substring(0, 8)}</span>
                           </span>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#5aaa3a] bg-[#edfae3] px-2 py-0.5 rounded border border-[#8ED26B]/30 w-max mb-3">
                        <Briefcase size={10} /> {order.type_of_service || 'Standard'}
                      </span>

                      {/* Customer */}
                      <div className="flex items-center justify-between gap-2 py-2.5 border-t border-gray-100">
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-gray-800 block truncate">{order.customer_name || 'N/A'}</span>
                          <span className="text-[11px] font-semibold text-gray-500">{order.phone || '—'}</span>
                        </div>
                        {order.phone && (
                          <a
                            href={`tel:${order.phone}`}
                            title={`Call ${order.customer_name || 'customer'}`}
                            className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#edfae3] text-[#5aaa3a] border border-[#8ED26B]/30 hover:bg-[#8ED26B] hover:text-white transition-colors"
                          >
                            <Phone size={11} />
                          </a>
                        )}
                      </div>

                      {order.remarks && (
                        <div className="text-[10px] font-semibold text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-100 leading-tight mb-2.5">
                          <span className="uppercase tracking-wider font-bold block mb-0.5 text-amber-600">Instructions</span>
                          {order.remarks}
                        </div>
                      )}

                      {/* Location */}
                      <div className="py-2.5 border-t border-gray-100">
                        <p className="text-xs font-semibold text-gray-700 leading-relaxed">{order.address || 'No address'}</p>
                        <p className="text-[10px] font-bold text-gray-400 mt-0.5 mb-2">{[order.city, order.state, order.pincode].filter(Boolean).join(', ')}</p>
                        <div className="flex items-center gap-2 flex-wrap">
                          {order.address && (
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 text-[10px] font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-100"
                            >
                              <Navigation size={12} /> Map View
                            </a>
                          )}
                          {distanceKm !== null && (
                            <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-2 py-1 rounded-md">
                              {distanceKm.toFixed(1)} km away
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Schedule */}
                      <div className="py-2.5 border-t border-gray-100">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
                          <Clock size={13} className="text-[#8ED26B] shrink-0" />
                          {order.scheduled_date ? `${order.scheduled_date}` : 'TBD'}
                          <span className="text-[11px] font-semibold text-gray-500">· {order.scheduled_time || 'Time TBD'}</span>
                        </div>
                      </div>
                      <div className="pb-1 border-t border-gray-100 pt-2.5">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-0.5">Assigned To</span>
                        <span className="text-xs font-bold text-gray-700">{order.assigned_executor_name || activeSession.name}</span>
                      </div>

                      {/* Action */}
                      <button
                        onClick={(e) => handleOpenJob(e, order, orderKey)}
                        className="mt-3 w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-gray-900 active:bg-[#8ED26B] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-md active:scale-[0.98]"
                      >
                        Open Job <ChevronRight size={14} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* ================================= DESKTOP: EXPANDABLE ROWS (lg+) ================================= */}
          <div className="hidden lg:block bg-white rounded-3xl shadow-sm border border-gray-200 overflow-hidden mb-10">
            {/* Column headings */}
            <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-4 bg-gray-50/80 border-b border-gray-100 px-6 py-3.5 text-[10px] font-black uppercase tracking-wider text-gray-400">
              <span>Job</span>
              <span>Customer</span>
              <span>Schedule</span>
              <span>Status</span>
              <span className="w-[188px] text-right">Action</span>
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
                  <div key={orderKey} className={`transition-colors ${isExpanded ? 'bg-[#fbfdf9]' : 'hover:bg-gray-50/60'}`}>
                    {/* ── Summary row ── */}
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpanded(orderKey)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleExpanded(orderKey); } }}
                      className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-4 px-6 py-4 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#8ED26B]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className={`w-2 h-2 rounded-full shrink-0 ${statusDotClasses(statusStr)}`} />
                        <div className="min-w-0">
                          <h3 className="font-bold text-gray-900 text-sm truncate">{order.product_name || 'Service Request'}</h3>
                          <p className="text-[11px] font-bold text-gray-400 font-mono truncate">JOB: <span className="text-gray-600">{order.job_id || 'N/A'}</span></p>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-800 truncate">{order.customer_name || 'N/A'}</p>
                        <p className="text-xs font-semibold text-gray-500 truncate">{order.city || order.phone || '—'}</p>
                      </div>

                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
                          <Clock size={13} className="text-[#8ED26B] shrink-0" />
                          {order.scheduled_date || 'TBD'}
                        </p>
                        <p className="text-[11px] font-semibold text-gray-500 ml-5 truncate">{order.scheduled_time || 'Time TBD'}</p>
                      </div>

                      <div>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border ${statusBadgeClasses(statusStr)}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusDotClasses(statusStr)}`} />
                          {order.status?.replace('_', ' ') || 'Pending'}
                        </span>
                      </div>

                      <div className="flex w-[188px] items-center justify-end gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); handleOpenJob(null, order, orderKey); }}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-gray-900 hover:bg-[#8ED26B] text-white text-[11px] font-black uppercase tracking-wider rounded-xl transition-all shadow-sm active:scale-95"
                        >
                          Open Job <ChevronRight size={13} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); toggleExpanded(orderKey); }}
                          title={isExpanded ? 'Hide details' : 'Show details'}
                          aria-label={isExpanded ? 'Hide details' : 'Show details'}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                            isExpanded ? 'bg-[#8ED26B] border-[#8ED26B] text-white' : 'bg-white border-gray-200 text-gray-500 hover:border-[#8ED26B] hover:text-[#5aaa3a]'
                          }`}
                        >
                          <ChevronDown size={16} className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* ── Expanded details ── */}
                    {isExpanded && (
                      <div className="px-6 pb-5">
                        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                          {/* Job */}
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Job Reference</p>
                            <p className="text-xs font-bold text-gray-500 font-mono">JOB: <span className="text-gray-800">{order.job_id || 'N/A'}</span></p>
                            {!isCarpenter && (
                              <p className="text-xs font-bold text-gray-500 font-mono mt-0.5">ORD: <span className="text-gray-800">{order.order_id || order.id?.substring(0, 8)}</span></p>
                            )}
                            <span className="inline-flex items-center gap-1 mt-2 text-[10px] font-bold text-[#5aaa3a] bg-[#edfae3] px-2 py-0.5 rounded border border-[#8ED26B]/30">
                              <Briefcase size={10} /> {order.type_of_service || 'Standard'}
                            </span>
                          </div>

                          {/* Customer */}
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Customer</p>
                            <p className="text-sm font-bold text-gray-800 break-words">{order.customer_name || 'N/A'}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs font-semibold text-gray-500">{order.phone || '—'}</span>
                              {order.phone && (
                                <a
                                  href={`tel:${order.phone}`}
                                  title={`Call ${order.customer_name || 'customer'}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#edfae3] text-[#5aaa3a] border border-[#8ED26B]/30 text-[10px] font-bold hover:bg-[#8ED26B] hover:text-white transition-colors"
                                >
                                  <Phone size={10} /> Call
                                </a>
                              )}
                            </div>
                          </div>

                          {/* Location */}
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Location</p>
                            <p className="text-xs font-semibold text-gray-700 leading-relaxed break-words">{order.address || 'No address'}</p>
                            <p className="text-[10px] font-bold text-gray-400 mt-0.5">{[order.city, order.state, order.pincode].filter(Boolean).join(', ')}</p>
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

                          {/* Schedule */}
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">Schedule</p>
                            <p className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
                              <Clock size={13} className="text-[#8ED26B]" /> {order.scheduled_date || 'TBD'}
                              <span className="font-semibold text-gray-500">· {order.scheduled_time || 'Time TBD'}</span>
                            </p>
                            <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 mt-3 mb-0.5">Assigned To</p>
                            <p className="text-xs font-bold text-gray-700">{order.assigned_executor_name || activeSession.name}</p>
                          </div>

                          {order.remarks && (
                            <div className="col-span-2 xl:col-span-4 text-xs font-semibold text-amber-700 bg-amber-50 p-3 rounded-xl border border-amber-100 leading-relaxed">
                              <span className="uppercase tracking-wider text-[10px] font-black block mb-0.5 text-amber-600">Instructions</span>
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