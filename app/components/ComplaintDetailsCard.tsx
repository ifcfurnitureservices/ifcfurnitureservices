'use client';

import { AlertTriangle, Camera, StickyNote, Tag } from 'lucide-react';
import { getComplaintDetails, isComplaintOrder } from '@/app/utils/complaint';

type Props = {
  order: Record<string, unknown>;
  title?: string;
};

/** Shows a job closed with a Complaint: category, reason, photos and notes. */
export default function ComplaintDetailsCard({ order, title = 'Complaint Details' }: Props) {
  if (!isComplaintOrder(order as { job_outcome?: string })) return null;
  const d = getComplaintDetails(order);

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5">
      <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700">
        <AlertTriangle size={14} /> {title}
      </h3>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-700">
            <Tag size={11} /> {d.category || 'Product Issue'}
          </span>
          {d.reason && <span className="text-sm font-bold text-gray-800">{d.reason}</span>}
        </div>

        {d.images.length > 0 && (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">
              <Camera size={12} /> Photos ({d.images.length})
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {d.images.map((src, i) => (
                <a key={src + i} href={src} target="_blank" rel="noopener noreferrer" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`Complaint photo ${i + 1}`}
                    className="aspect-square w-full rounded-xl border border-gray-200 object-cover shadow-sm transition-opacity hover:opacity-90"
                  />
                </a>
              ))}
            </div>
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
