'use client';

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/app/utils/supabase/client';
import {
  ArrowLeft,
  Loader2,
  MapPin,
  Phone,
  Mail,
  Navigation,
  Briefcase,
  FileText,
  CheckCircle2,
  XCircle,
  Calendar,
  Clock,
  Package,
  Hash,
  Link as LinkIcon,
  Image as ImageIcon,
  X,
  AlertTriangle,
  Eye,
  Car,
  Camera,
  RefreshCw
} from 'lucide-react';
import RejectionDetailsCard from '@/app/components/RejectionDetailsCard';
import {
  REJECT_REASONS,
  POSTPONED_REASON,
  DOOR_LOCKED_REASON,
  REJECTED_ORDER_STATUS,
  REJECTION_DETAIL_COLUMNS,
  buildRejectionSummary,
  isoToDDMMYYYY,
  type RejectCategory,
} from '@/app/utils/rejection';

const toLocalIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function JobDetailPage() {
  const supabase = createClient();
  const params = useParams();
  const router = useRouter();
  const orderId = params?.id as string;

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // ── Accept / Reject UI state ──
  const [submitting, setSubmitting] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectCategory, setRejectCategory] = useState<RejectCategory | ''>('');
  const [rejectNotes, setRejectNotes] = useState('');
  const [postponedDate, setPostponedDate] = useState('');
  const [minPostponeDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalIso(d);
  });
  const [premisesFile, setPremisesFile] = useState<File | null>(null);
  const [premisesPreview, setPremisesPreview] = useState<string | null>(null);
  const premisesInputRef = useRef<HTMLInputElement | null>(null);
  const postponeDateRef = useRef<HTMLInputElement | null>(null);
  const [actionError, setActionError] = useState('');

  // ── Journey Modal ──
  const [journeyModalOpen, setJourneyModalOpen] = useState(false);
  const redirectTimer = useRef<NodeJS.Timeout | null>(null);


  // Cleanup redirect timer on unmount
  useEffect(() => {
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, []);

  useEffect(() => {
    if (orderId) fetchOrder();
  }, [orderId]);

  const fetchOrder = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single();

    if (error || !data) {
      setNotFound(true);
    } else {
      setOrder(data);
    }
    setLoading(false);
  };

  // ── LOCK: once a job has been accepted (this includes 'in_progress'), the
  // executor should never land on / stay on this detail page again — they
  // must go straight to the execution page instead. This runs as soon as
  // `order` is available (and also right after handleAccept updates it).
  useEffect(() => {
    if (!order) return;
    const st = (order.status || '').toLowerCase();
    const isCompletedStatus = st === 'completed' || st === 'done';
    const isAcceptedStatus = order.executive_response === 'accepted';
    if (isAcceptedStatus && !isCompletedStatus) {
      router.replace(`/my-orders/${orderId}/execute`);
    }
  }, [order, orderId, router]);

  // ── Accept Job: accept, start travel time, go to the execution screen.
  // (No selfie needed any more.) ──
  const acceptJob = async () => {
    if (submitting) return;
    setSubmitting(true);
    setActionError('');
    const now = new Date();

    try {
      // 1. Mark accepted and set 'in_progress'
      const { error: sErr } = await supabase
        .from('orders')
        .update({
          executive_response: 'accepted',
          status: 'in_progress',
          responded_at: now.toISOString()
        })
        .eq('id', orderId);

      if (sErr) {
        console.error('Error accepting job:', sErr);
        setActionError(`Could not accept the job: ${sErr.message}`);
        setSubmitting(false);
        return;
      }

      // 2. Start travel time against job_execution
      const { error: iErr } = await supabase.from('job_execution').insert({
        order_id: orderId,
        travel_start_time: now.toISOString(),
      });

      if (iErr && iErr.code === '23505') {
        // Row already exists — just update it
        await supabase
          .from('job_execution')
          .update({ travel_start_time: now.toISOString() })
          .eq('order_id', orderId);
      }

      // 3. Journey animation, then redirect
      setSubmitting(false);
      setJourneyModalOpen(true);
      redirectTimer.current = setTimeout(() => {
        router.push(`/my-orders/${orderId}/execute`);
      }, 2800);
    } catch (err) {
      console.error('Error accepting job:', err);
      setActionError('Something went wrong while accepting the job. Please try again.');
      setSubmitting(false);
    }
  };

  const resetRejectForm = () => {
    setRejectCategory('');
    setRejectReason('');
    setRejectNotes('');
    setPostponedDate('');
    setPremisesFile(null);
    if (premisesPreview) URL.revokeObjectURL(premisesPreview);
    setPremisesPreview(null);
    setActionError('');
  };

  const closeRejectModal = () => {
    if (submitting) return;
    setRejectModalOpen(false);
    resetRejectForm();
  };

  const chooseRejectCategory = (cat: RejectCategory) => {
    if (cat === rejectCategory) return;
    setRejectCategory(cat);
    setRejectReason('');
    setPostponedDate('');
    setPremisesFile(null);
    if (premisesPreview) URL.revokeObjectURL(premisesPreview);
    setPremisesPreview(null);
    setActionError('');
  };

  const chooseRejectReason = (reason: string) => {
    setRejectReason(reason);
    setActionError('');
    if (reason === POSTPONED_REASON) {
      // Open the calendar straight away so the executor can pick the customer's new date
      setTimeout(() => {
        const el = postponeDateRef.current;
        if (!el) return;
        el.focus();
        try { el.showPicker?.(); } catch { /* some browsers block showPicker — focus is enough */ }
      }, 50);
    }
    if (reason === DOOR_LOCKED_REASON && !premisesFile) {
      setTimeout(() => premisesInputRef.current?.click(), 50);
    }
  };

  const handlePremisesFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setActionError('Please take or choose a photo of the premises.');
      return;
    }
    if (premisesPreview) URL.revokeObjectURL(premisesPreview);
    setPremisesFile(file);
    setPremisesPreview(URL.createObjectURL(file));
    setActionError('');
  };

  const handleReject = async () => {
    if (!rejectCategory) {
      setActionError('Choose whether this is an Internal Issue or a Customer Issue.');
      return;
    }
    if (!rejectReason) {
      setActionError('Select a reason for rejecting this job.');
      return;
    }
    if (rejectReason === POSTPONED_REASON && !postponedDate) {
      setActionError('Pick the next date the customer has given.');
      return;
    }
    if (rejectReason === DOOR_LOCKED_REASON && !premisesFile) {
      setActionError('Take a photo of the locked premises to continue.');
      return;
    }

    setSubmitting(true);
    setActionError('');

    // Upload the premises photo (Door locked)
    let premisesUrl: string | null = null;
    if (rejectReason === DOOR_LOCKED_REASON && premisesFile) {
      const ext = premisesFile.name.split('.').pop() || 'jpg';
      const path = `${orderId}/premises/door-locked-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('job-proofs')
        .upload(path, premisesFile, { upsert: true });
      if (uploadErr) {
        setActionError(`Premises photo upload failed: ${uploadErr.message}`);
        setSubmitting(false);
        return;
      }
      premisesUrl = supabase.storage.from('job-proofs').getPublicUrl(path).data?.publicUrl || null;
    }

    const rescheduledDate = rejectReason === POSTPONED_REASON ? postponedDate : null;
    const notes = rejectNotes.trim() || null;
    const nowIso = new Date().toISOString();

    const basePayload = {
      executive_response: 'rejected',
      status: REJECTED_ORDER_STATUS, // → shows under "Failed Jobs"
      rejection_reason: buildRejectionSummary({
        category: rejectCategory,
        reason: rejectReason,
        rescheduledDate,
        premisesImageUrl: premisesUrl,
        notes,
      }),
      responded_at: nowIso,
    };
    const detailPayload = {
      reject_category: rejectCategory,
      reject_reason: rejectReason,
      rescheduled_date: rescheduledDate,
      premises_image_url: premisesUrl,
      reject_notes: notes,
      rejected_at: nowIso,
    };

    let { error } = await supabase
      .from('orders')
      .update({ ...basePayload, ...detailPayload })
      .eq('id', orderId);

    // The detail columns come from supabase/migrations/…_order_rejection_details.sql.
    // If that hasn't been run yet, still save the rejection (the summary in
    // rejection_reason carries every detail and the admin panel can read it).
    let payload: Record<string, unknown> = { ...basePayload, ...detailPayload };
    for (let attempt = 0; error && attempt < 2; attempt++) {
      const missingColumns = error.code === 'PGRST204' || REJECTION_DETAIL_COLUMNS.some(c => error?.message?.includes(c));
      // 23514 = check constraint: the database doesn't allow status 'failed' yet.
      // executive_response = 'rejected' still puts the job under Failed Jobs.
      const statusNotAllowed = error.code === '23514' && 'status' in payload;
      if (!missingColumns && !statusNotAllowed) break;

      console.warn('Saving rejection without some fields — run the order_rejection_details migration.', error.message);
      payload = { ...payload };
      if (missingColumns) REJECTION_DETAIL_COLUMNS.forEach(c => delete payload[c]);
      if (statusNotAllowed) delete payload.status;
      ({ error } = await supabase.from('orders').update(payload).eq('id', orderId));
    }

    if (error) {
      console.error('Error rejecting job:', error);
      setActionError(`Could not reject the job: ${error.message}`);
    } else {
      setRejectModalOpen(false);
      resetRejectForm();
      await fetchOrder();
    }
    setSubmitting(false);
  };

  const handleGoToExecution = () => {
    setJourneyModalOpen(true);
    redirectTimer.current = setTimeout(() => {
      router.push(`/my-orders/${orderId}/execute`);
    }, 2800);
  };

  // ── Loading State ──
  if (loading) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#f8fafc] flex flex-col items-center justify-center space-y-4">
        <Loader2 size={40} className="animate-spin text-[#8ED26B]" />
        <p className="text-sm font-bold text-gray-400 uppercase tracking-widest">Loading Job...</p>
      </div>
    );
  }

  // ── Not Found State ──
  if (notFound || !order) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#f8fafc] flex flex-col items-center justify-center text-center px-6">
        <Package size={56} className="text-gray-200 mb-4" />
        <h2 className="text-lg font-bold text-gray-700 mb-2">Job Not Found</h2>
        <p className="text-sm text-gray-400 mb-6 max-w-sm">
          This job may have been removed or the link is incorrect.
        </p>
        <Link
          href="/my-orders"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white shadow-sm"
          style={{ backgroundColor: '#8ED26B' }}
        >
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>
      </div>
    );
  }

  const status = (order.status || 'pending').toLowerCase();
  const isCompleted = status === 'completed' || status === 'done';
  const isAccepted = order.executive_response === 'accepted';

  // ── LOCK screen: while the redirect effect above kicks in, don't flash the
  // full detail page (with Accept/Reject etc.) for an already-accepted job.
  if (isAccepted && !isCompleted) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#f8fafc] flex flex-col items-center justify-center space-y-4">
        <Loader2 size={40} className="animate-spin text-[#8ED26B]" />
        <p className="text-sm font-bold text-gray-400 uppercase tracking-widest">Opening Job Execution...</p>
      </div>
    );
  }

  const addressQuery = encodeURIComponent(
    `${order.address || ''} ${order.city || ''} ${order.pincode || ''}`.trim()
  );
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${addressQuery}`;

  const isRejected = order.executive_response === 'rejected';
  const isPending = !isAccepted && !isRejected;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f8fafc] flex flex-col font-sans text-gray-800">
      <style>{`
        @keyframes routePulse {
          0%, 100% { transform: scale(1); opacity: 0.6; }
          50% { transform: scale(1.8); opacity: 0; }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(24px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes fadeText {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .anim-slide-up { animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .anim-fade-text-1 { animation: fadeText 0.5s ease-out 0.3s both; }
        .anim-fade-text-2 { animation: fadeText 0.5s ease-out 0.6s both; }
        .anim-fade-text-3 { animation: fadeText 0.5s ease-out 0.9s both; }
        .route-ring { animation: routePulse 1.8s ease-out infinite; }
      `}</style>

      {/* ================================= HEADER ================================= */}
      <header className="sticky top-16 z-20 bg-white/80 backdrop-blur-xl border-b border-gray-100/80 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 sm:h-20 flex items-center gap-3 sm:gap-4">
          <button
            onClick={() => router.push('/my-orders')}
            className="p-2 sm:p-2.5 rounded-xl bg-gray-50 border border-gray-200/60 hover:bg-gray-100 transition-all text-gray-600 shrink-0"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-wider">
              Job ID: <span className="text-gray-700">{order.job_id || order.order_id}</span>
            </p>
            <h1 className="text-sm sm:text-lg font-black text-gray-900 truncate">
              {order.product_name || 'Service Request'}
            </h1>
          </div>
          {isCompleted && (
            <span className="shrink-0 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[9px] sm:text-[11px] font-bold uppercase tracking-wider bg-green-50 text-green-700 border border-green-200 flex items-center gap-1 sm:gap-1.5">
              <CheckCircle2 size={12} className="sm:w-[13px] sm:h-[13px]" /> <span className="hidden xs:inline">Completed</span>
            </span>
          )}
          {isAccepted && !isCompleted && (
            <span className="shrink-0 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[9px] sm:text-[11px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 sm:gap-1.5">
              <CheckCircle2 size={12} className="sm:w-[13px] sm:h-[13px]" /> Accepted
            </span>
          )}
          {isRejected && (
            <span className="shrink-0 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[9px] sm:text-[11px] font-bold uppercase tracking-wider bg-red-50 text-red-700 border border-red-200 flex items-center gap-1 sm:gap-1.5">
              <XCircle size={12} className="sm:w-[13px] sm:h-[13px]" /> Rejected
            </span>
          )}
        </div>
      </header>

      {/* ================================= MAIN ================================= */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-8 flex flex-col gap-4 sm:gap-6 pb-28">

        {/* Status Row */}
        <div className="flex flex-wrap items-center gap-3">
          <span className={`px-3 py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold uppercase tracking-wider shadow-sm border ${
            isCompleted ? 'bg-green-50 text-green-700 border-green-200' :
            ['in_progress', 'ongoing'].includes(status) ? 'bg-blue-50 text-blue-700 border-blue-200' :
            ['pending', 'scheduled'].includes(status) ? 'bg-amber-50 text-amber-700 border-amber-200' :
            'bg-gray-50 text-gray-600 border-gray-200'
          }`}>
            Job Status: {order.status?.replace('_', ' ') || 'Pending'}
          </span>
        </div>

        {/* Desktop Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">

          {/* ── LEFT COLUMN (Customer, Address, Schedule) ── */}
          <div className="lg:col-span-7 space-y-4 sm:space-y-6">

            {/* Customer Information */}
            <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-sm">
              <h2 className="text-[11px] sm:text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 sm:mb-4">Customer Information</h2>
              <div className="space-y-3">
                <p className="text-base sm:text-lg font-black text-gray-900">{order.customer_name || 'Name not provided'}</p>
                <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                  {order.phone && (
                    <a
                      href={`tel:${order.phone}`}
                      className="flex-1 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#f4fcf0] border border-green-100 text-[#5aaa3a] font-bold text-sm hover:bg-green-50 transition-colors"
                    >
                      <Phone size={16} className="shrink-0" /> <span className="truncate">{order.phone}</span>
                    </a>
                  )}
                  {order.email && (
                    <div className="flex-1 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-gray-50 border border-gray-100 text-gray-600 font-semibold text-sm min-w-0">
                      <Mail size={16} className="shrink-0" /> <span className="truncate">{order.email}</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Address & Navigation */}
            <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-sm">
              <h2 className="text-[11px] sm:text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 sm:mb-4 flex items-center gap-1.5">
                <MapPin size={14} className="text-[#8ED26B]" /> Job Location
              </h2>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-800 leading-relaxed">
                    {order.address || 'Address not provided'}
                  </p>
                  <p className="text-xs font-semibold text-gray-500 mt-1">
                    {[order.city, order.state, order.pincode].filter(Boolean).join(', ')}
                  </p>
                  {order.landmark && (
                    <p className="text-xs text-gray-400 mt-1">Landmark: {order.landmark}</p>
                  )}
                  {order.location_details && (
                    <p className="text-xs text-gray-400 mt-1">{order.location_details}</p>
                  )}
                </div>
                {order.address && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 flex items-center justify-center gap-2 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 px-4 py-2.5 rounded-xl border border-blue-100 transition-colors w-full sm:w-auto"
                  >
                    <Navigation size={16} /> Navigate
                  </a>
                )}
              </div>
            </section>

            {/* Schedule */}
            <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-sm">
              <h2 className="text-[11px] sm:text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 sm:mb-4">Schedule</h2>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase mb-1 flex items-center gap-1">
                    <Calendar size={11} /> Date
                  </p>
                  <p className="text-sm font-black text-gray-800">{order.scheduled_date || 'TBD'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase mb-1 flex items-center gap-1">
                    <Clock size={11} /> Time
                  </p>
                  <p className="text-sm font-black text-gray-800">{order.scheduled_time || 'TBD'}</p>
                </div>
              </div>
            </section>

          </div>

          {/* ── RIGHT COLUMN (Job Details, Instructions) ── */}
          <div className="lg:col-span-5 space-y-4 sm:space-y-6">

            {/* Job / Product Information */}
            <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-sm">
              <h2 className="text-[11px] sm:text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 sm:mb-4 flex items-center gap-1.5">
                <Briefcase size={14} className="text-[#8ED26B]" /> Job Information
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase mb-1">Service Type</p>
                  <p className="text-xs sm:text-sm font-bold text-gray-800 break-words">{order.type_of_service || '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase mb-1">Product</p>
                  <p className="text-xs sm:text-sm font-bold text-gray-800 break-words">{order.product_name || '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase mb-1 flex items-center gap-1">
                    <Hash size={11} /> SKU
                  </p>
                  <p className="text-xs sm:text-sm font-bold text-gray-800 break-words">{order.sku || '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase mb-1">Quantity</p>
                  <p className="text-xs sm:text-sm font-bold text-gray-800">{order.quantity ?? '—'}</p>
                </div>
                {order.product_link && (
                  <div className="col-span-2">
                    <p className="text-[10px] font-bold text-gray-400 uppercase mb-1 flex items-center gap-1">
                      <LinkIcon size={11} /> Product Link
                    </p>
                    <a
                      href={order.product_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs sm:text-sm font-bold text-blue-600 hover:underline break-all"
                    >
                      {order.product_link}
                    </a>
                  </div>
                )}
              </div>

              {order.image_url && (
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <p className="text-[10px] font-bold text-gray-400 uppercase mb-2 flex items-center gap-1">
                    <ImageIcon size={11} /> Product Image
                  </p>
                  <div className="relative w-full max-w-xs h-36 sm:h-40 rounded-xl overflow-hidden border border-gray-100 bg-gray-50 flex items-center justify-center">
                    <img
                      src={order.image_url}
                      alt={order.product_name || 'Product'}
                      className="max-w-full max-h-full object-contain"
                      loading="lazy"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Admin Instructions */}
            {order.remarks && (
              <section className="bg-amber-50/50 rounded-2xl border border-amber-100 p-4 sm:p-5">
                <h2 className="text-[11px] sm:text-xs font-bold text-amber-600 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FileText size={14} /> Instructions
                </h2>
                <p className="text-sm font-medium text-gray-700 leading-relaxed">{order.remarks}</p>
              </section>
            )}

            {/* Rejection reason */}
            {isRejected && <RejectionDetailsCard order={order} title="Your Rejection Details" />}

          </div>
        </div>

        {/* Action Error */}
        {actionError && !rejectModalOpen && !journeyModalOpen && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-100 text-red-600 text-sm font-semibold px-4 py-3 rounded-xl">
            <AlertTriangle size={16} className="shrink-0" /> {actionError}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════
            ACTION FOOTER — this page is now only ever reached while a job is
            still Pending (Accepted jobs redirect straight to /execute above).
            ═══════════════════════════════════════════════════════════════════════ */}

        {/* Pending — Show Accept + Reject */}
        {isPending && !isCompleted && (
          <section className="fixed sm:sticky bottom-0 sm:bottom-4 left-0 md:left-auto right-0 mt-auto bg-white/95 backdrop-blur-xl border-t sm:border border-gray-200 sm:rounded-2xl p-3 sm:p-4 shadow-lg grid grid-cols-2 gap-2.5 sm:gap-3 max-w-3xl sm:mx-auto w-full z-10">
            <button
              onClick={acceptJob}
              disabled={submitting}
              className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm font-bold text-white shadow-sm transition-all disabled:opacity-60 active:scale-[0.98]"
              style={{ backgroundColor: '#8ED26B' }}
            >
              {submitting && !rejectModalOpen ? <Loader2 size={18} className="shrink-0 animate-spin" /> : <CheckCircle2 size={18} className="shrink-0" />}
              <span className="truncate">{submitting && !rejectModalOpen ? 'Accepting...' : 'Accept Job'}</span>
            </button>
            <button
              onClick={() => { resetRejectForm(); setRejectModalOpen(true); }}
              disabled={submitting}
              className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm font-bold text-red-600 bg-red-50 border border-red-100 hover:bg-red-100 transition-all disabled:opacity-60 active:scale-[0.98]"
            >
              <XCircle size={18} className="shrink-0" /> <span className="truncate">Reject Job</span>
            </button>
          </section>
        )}

        {/* Completed — Show "View Details" */}
        {isCompleted && (
          <section className="fixed sm:sticky bottom-0 sm:bottom-4 left-0 md:left-auto right-0 mt-auto bg-white/95 backdrop-blur-xl border-t sm:border border-gray-200 sm:rounded-2xl p-3 sm:p-4 shadow-lg max-w-3xl sm:mx-auto w-full z-10">
            <Link
              href={`/my-orders/${orderId}/execute`}
              className="flex items-center justify-center gap-2.5 px-5 py-3.5 sm:py-4 rounded-xl text-sm sm:text-base font-black text-white shadow-lg transition-all hover:shadow-xl sm:hover:scale-[1.02] active:scale-[0.98]"
              style={{ backgroundColor: '#8ED26B' }}
            >
              <Eye size={20} className="shrink-0" /> View Completed Details
            </Link>
            <p className="text-center text-[10px] sm:text-[11px] text-gray-400 font-medium mt-2">
              View photos, timer logs, signature and full execution report
            </p>
          </section>
        )}

      </main>

      {/* ================================= REJECT MODAL ================================= */}
      {rejectModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:px-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) closeRejectModal(); }}
          onKeyDown={(e) => { if (e.key === 'Escape') closeRejectModal(); }}
        >
          <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-xl max-w-lg w-full max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" tabIndex={-1} autoFocus>
            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-gray-100">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <XCircle size={20} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-gray-900">Reject This Job</h3>
                  <p className="text-xs sm:text-sm text-gray-500">Pick the issue type and reason. The admin team will see it.</p>
                </div>
              </div>
              <button onClick={closeRejectModal} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400" aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              {/* Step 1 — Category */}
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-2">1. Issue Type</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {(Object.keys(REJECT_REASONS) as RejectCategory[]).map((cat) => {
                    const active = rejectCategory === cat;
                    const Icon = cat === 'Internal Issue' ? Briefcase : Phone;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => chooseRejectCategory(cat)}
                        className={`flex items-center gap-2.5 rounded-xl border-2 px-3.5 py-3 text-left transition-all ${
                          active ? 'border-red-400 bg-red-50 text-red-700' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                        }`}
                      >
                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-red-100' : 'bg-gray-100'}`}>
                          <Icon size={16} />
                        </span>
                        <span className="text-sm font-bold leading-tight">{cat}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2 — Reason */}
              {rejectCategory && (
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-2">2. Reason</p>
                  <div className="space-y-2">
                    {REJECT_REASONS[rejectCategory].map((reason) => {
                      const active = rejectReason === reason;
                      return (
                        <div key={reason}>
                          <label
                            className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 cursor-pointer transition-all ${
                              active ? 'border-red-300 bg-red-50/60' : 'border-gray-200 hover:bg-gray-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="reject-reason"
                              checked={active}
                              onChange={() => chooseRejectReason(reason)}
                              className="w-4 h-4 accent-red-600 shrink-0"
                            />
                            <span className={`text-sm font-semibold flex-1 ${active ? 'text-red-700' : 'text-gray-700'}`}>{reason}</span>
                            {reason === POSTPONED_REASON && <Calendar size={15} className="text-gray-400 shrink-0" />}
                            {reason === DOOR_LOCKED_REASON && <Camera size={15} className="text-gray-400 shrink-0" />}
                          </label>

                          {/* Customer postponed → next date */}
                          {active && reason === POSTPONED_REASON && (
                            <div className="mt-2 ml-7 rounded-xl border border-gray-200 bg-gray-50 p-3">
                              <label className="text-xs font-bold text-gray-600 block mb-1.5">Next date given by customer *</label>
                              <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-2 focus-within:ring-2 focus-within:ring-red-100 focus-within:border-red-300">
                                <Calendar size={16} className="text-gray-400 shrink-0" />
                                <input
                                  ref={postponeDateRef}
                                  type="date"
                                  min={minPostponeDate}
                                  value={postponedDate}
                                  onChange={(e) => { setPostponedDate(e.target.value); setActionError(''); }}
                                  onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* ignore */ } }}
                                  className="w-full bg-transparent text-sm font-semibold text-gray-800 outline-none"
                                />
                              </div>
                              {postponedDate && (
                                <p className="text-[11px] font-semibold text-gray-500 mt-1.5">Rescheduled to <span className="text-gray-800 font-bold">{isoToDDMMYYYY(postponedDate)}</span></p>
                              )}
                            </div>
                          )}

                          {/* Door locked → premises photo */}
                          {active && reason === DOOR_LOCKED_REASON && (
                            <div className="mt-2 ml-7 rounded-xl border border-gray-200 bg-gray-50 p-3">
                              <p className="text-xs font-bold text-gray-600 mb-2">Premises photo *</p>
                              {premisesPreview ? (
                                <div className="relative">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={premisesPreview} alt="Premises" className="w-full max-h-52 object-cover rounded-lg border border-gray-200" />
                                  <button
                                    type="button"
                                    onClick={() => premisesInputRef.current?.click()}
                                    className="absolute bottom-2 right-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 text-xs font-bold text-gray-700 shadow border border-gray-200"
                                  >
                                    <RefreshCw size={13} /> Retake
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => premisesInputRef.current?.click()}
                                  className="w-full flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-gray-300 bg-white py-6 text-gray-500 hover:border-red-300 hover:text-red-600 transition-colors"
                                >
                                  <Camera size={22} />
                                  <span className="text-xs font-bold">Take Premises Photo</span>
                                </button>
                              )}
                              <input
                                ref={premisesInputRef}
                                type="file"
                                accept="image/*"
                                capture="environment"
                                onChange={handlePremisesFile}
                                className="hidden"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional notes */}
              {rejectReason && (
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-2">3. Notes <span className="normal-case font-semibold">(optional)</span></p>
                  <textarea
                    value={rejectNotes}
                    onChange={(e) => setRejectNotes(e.target.value)}
                    rows={3}
                    placeholder="Anything the admin team should know..."
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-red-100 focus:border-red-300 resize-none"
                  />
                </div>
              )}

              {actionError && (
                <p className="text-xs font-semibold text-red-500 flex items-center gap-1.5">
                  <AlertTriangle size={14} className="shrink-0" /> {actionError}
                </p>
              )}
            </div>

            {/* Footer */}
            <div className="flex gap-3 px-5 sm:px-6 py-4 border-t border-gray-100">
              <button
                onClick={closeRejectModal}
                disabled={submitting}
                className="flex-1 px-4 py-3 rounded-xl text-sm font-bold text-gray-600 bg-gray-50 border border-gray-200 hover:bg-gray-100 transition-colors disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={handleReject}
                disabled={submitting}
                className="flex-1 px-4 py-3 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================= JOURNEY STARTED MODAL ================================= */}
      {journeyModalOpen && (
        <div className="fixed inset-0 z-[60] bg-gradient-to-b from-blue-50/95 via-white/95 to-green-50/95 backdrop-blur-md flex items-center justify-center px-4">
          <div className="text-center max-w-sm w-full anim-slide-up">
            {/* Animated Icon */}
            <div className="relative w-28 h-28 sm:w-32 sm:h-32 mx-auto mb-6 sm:mb-8">
              {/* Pulsing ring */}
              <div className="absolute inset-0 rounded-full bg-blue-100 route-ring" />
              <div className="absolute inset-3 rounded-full bg-blue-50 route-ring" style={{ animationDelay: '0.4s' }} />
              {/* Center circle */}
              <div className="absolute inset-6 rounded-full bg-gradient-to-br from-blue-500 to-green-500 flex items-center justify-center shadow-xl">
                <Car size={36} className="text-white sm:w-10 sm:h-10" />
              </div>
            </div>

            {/* Text lines with staggered animation */}
            <h2 className="text-xl sm:text-2xl font-black text-gray-900 mb-3 anim-fade-text-1">
              Journey Started
            </h2>
            <p className="text-sm sm:text-base font-semibold text-gray-600 mb-2 anim-fade-text-2">
              Taking you to the execution screen
            </p>
            <p className="text-xs sm:text-sm text-gray-400 font-medium anim-fade-text-3">
              Travel time has begun. Log your arrival, before/after photos, and capture the customer's signature there.
            </p>

            {/* Animated dots */}
            <div className="flex items-center justify-center gap-2 mt-6 sm:mt-8 anim-fade-text-3">
              <div className="w-2 h-2 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '0ms' }} />
              <div className="w-2 h-2 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '150ms' }} />
              <div className="w-2 h-2 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        </div>
      )}

    </div>
  );
}