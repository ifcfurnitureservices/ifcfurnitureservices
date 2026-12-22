'use client';

import { XCircle, CalendarClock, Camera, StickyNote, Tag } from 'lucide-react';
import { getRejectionDetails, isoToDDMMYYYY } from '@/app/utils/rejection';

type Props = {
  order: Record<string, unknown>;
  title?: string;
  /** Hide the outer card styles when nested inside another card */
  bare?: boolean;
};

/** Structured view of an executor's job rejection (category, reason, new date, premises photo, notes). */
export default function RejectionDetailsCard({ order, title = 'Rejection Details', bare = false }: Props) {
  const d = getRejectionDetails(order);
  if (!d.category && !d.reason && !d.notes && !d.premisesImageUrl && !d.rescheduledDate) return null;

  return (
    <div className={bare ? '' : 'rounded-2xl border border-red-100 bg-red-50/50 p-4 sm:p-5'}>
      <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-600">
        <XCircle size={14} /> {title}
      </h3>

      <div className="space-y-3">
        {(d.category || d.reason) && (
          <div className="flex flex-wrap items-center gap-2">
            {d.category && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-red-700">
                <Tag size={11} /> {d.category}
              </span>
            )}
            {d.reason && <span className="text-sm font-bold text-gray-800">{d.reason}</span>}
          </div>
        )}

        {d.rescheduledDate && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
            <CalendarClock size={16} className="shrink-0 text-amber-600" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Rescheduled — next date from customer</p>
              <p className="text-sm font-black text-amber-900">{isoToDDMMYYYY(d.rescheduledDate)}</p>
            </div>
          </div>
        )}

        {d.premisesImageUrl && (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">
              <Camera size={12} /> Premises Photo (door locked)
            </p>
            <a href={d.premisesImageUrl} target="_blank" rel="noopener noreferrer" className="block w-max max-w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={d.premisesImageUrl}
                alt="Locked premises"
                className="max-h-56 max-w-full rounded-xl border border-gray-200 object-cover shadow-sm transition-opacity hover:opacity-90"
              />
            </a>
          </div>
        )}

        {d.notes && (
          <div className="rounded-xl border border-gray-100 bg-white p-3">
            <p className="mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-400">
              <StickyNote size={11} /> Notes
            </p>
            <p className="text-sm leading-relaxed text-gray-700">{d.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}
