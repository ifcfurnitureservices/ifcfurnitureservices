// Shared reject-job reasons + helpers used by the executor (reject popup)
// and the admin panel (rejection details).

export type RejectCategory = 'Internal Issue' | 'Customer Issue';

export const REJECT_REASONS: Record<RejectCategory, string[]> = {
  'Internal Issue': ['Technician Pending', 'Delivery pending', 'Late Night Delivered'],
  'Customer Issue': [
    'Customer not responding',
    'Customer postponed',
    'Door locked',
    'Customer refused installation',
    'Customer Cancelled',
  ],
};

export const POSTPONED_REASON = 'Customer postponed';
export const DOOR_LOCKED_REASON = 'Door locked';

/** Order status written when an executor rejects a job — counted as "Failed Jobs". */
export const REJECTED_ORDER_STATUS = 'failed';

/** Statuses that count as failed / rejected everywhere. */
export const FAILED_STATUSES = ['failed', 'cancelled', 'rejected'];

/** Columns on `orders` holding the structured rejection (see supabase/migrations). */
export const REJECTION_DETAIL_COLUMNS = [
  'reject_category',
  'reject_reason',
  'rescheduled_date',
  'premises_image_url',
  'reject_notes',
  'rejected_at',
] as const;

export type RejectionDetails = {
  category: string | null;
  reason: string | null;
  rescheduledDate: string | null; // ISO YYYY-MM-DD
  premisesImageUrl: string | null;
  notes: string | null;
  raw: string | null;
};

export const isoToDDMMYYYY = (iso?: string | null) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}-${m}-${y}` : iso;
};

const ddmmyyyyToIso = (v: string) => {
  const m = v.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/**
 * Executor rejected (new flow sets status 'failed'; older rows only have
 * executive_response = 'rejected'). Completed jobs never count.
 */
export const isRejectedOrder = (o: { status?: string | null; executive_response?: string | null }) => {
  const st = (o.status || '').toLowerCase();
  if (st === 'completed' || st === 'done') return false;
  return o.executive_response === 'rejected' || FAILED_STATUSES.includes(st);
};

/** Status to show for an order in the executor views (rejected → 'failed'). */
export const effectiveOrderStatus = (o: { status?: string | null; executive_response?: string | null }) => {
  const st = (o.status || '').toLowerCase();
  if (o.executive_response === 'rejected' && !['completed', 'done', ...FAILED_STATUSES].includes(st)) {
    return REJECTED_ORDER_STATUS;
  }
  return o.status;
};

/** Builds the readable one-line summary stored in `rejection_reason`. */
export const buildRejectionSummary = (d: {
  category: string;
  reason: string;
  rescheduledDate?: string | null;
  premisesImageUrl?: string | null;
  notes?: string | null;
}) => {
  const parts = [`${d.category} — ${d.reason}`];
  if (d.rescheduledDate) parts.push(`Next date: ${isoToDDMMYYYY(d.rescheduledDate)}`);
  if (d.premisesImageUrl) parts.push(`Premises image: ${d.premisesImageUrl}`);
  if (d.notes) parts.push(`Notes: ${d.notes}`);
  return parts.join(' | ');
};

/**
 * Reads the rejection from the dedicated columns, falling back to parsing the
 * `rejection_reason` summary (older rows, or before the migration was run).
 */
export const getRejectionDetails = (o: Record<string, unknown>): RejectionDetails => {
  const str = (k: string) => (typeof o[k] === 'string' && (o[k] as string).trim() ? (o[k] as string).trim() : null);
  const raw = str('rejection_reason');
  const out: RejectionDetails = {
    category: str('reject_category'),
    reason: str('reject_reason'),
    rescheduledDate: str('rescheduled_date'),
    premisesImageUrl: str('premises_image_url'),
    notes: str('reject_notes'),
    raw,
  };

  if (raw && (!out.category || !out.reason)) {
    const [head, ...rest] = raw.split(' | ');
    const headMatch = head.match(/^(Internal Issue|Customer Issue)\s+—\s+(.+)$/);
    if (headMatch) {
      out.category ??= headMatch[1];
      out.reason ??= headMatch[2];
      for (const part of rest) {
        if (part.startsWith('Next date: ')) out.rescheduledDate ??= ddmmyyyyToIso(part.slice(11));
        else if (part.startsWith('Premises image: ')) out.premisesImageUrl ??= part.slice(16).trim();
        else if (part.startsWith('Notes: ')) out.notes ??= part.slice(7).trim();
      }
    } else {
      // Free-text reason from the old popup / admin override
      out.notes ??= raw;
    }
  }
  return out;
};
