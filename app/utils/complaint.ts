// Job closing outcomes for furniture jobs: Success or Complaint.
// Both close the job (status 'completed'); `job_outcome` tells them apart.

export const COMPLAINT_CATEGORY = 'Product Issue';

export const COMPLAINT_REASONS = [
  'Partial return',
  'Full return',
  'Wrong delivery',
  'Product Damage',
  'Missing Component',
] as const;

export const COMPLAINT_MIN_PHOTOS = 1;
export const COMPLAINT_MAX_PHOTOS = 6;

/** Columns on `orders` (see supabase/migrations/…_job_outcome_complaints.sql). */
export const OUTCOME_COLUMNS = [
  'job_outcome',
  'complaint_category',
  'complaint_reason',
  'complaint_images',
  'complaint_notes',
  'complaint_at',
] as const;

export type ComplaintDetails = {
  category: string | null;
  reason: string | null;
  images: string[];
  notes: string | null;
  at: string | null;
};

export const isComplaintOrder = (o: { job_outcome?: string | null } | null | undefined) =>
  (o?.job_outcome || '').toLowerCase() === 'complaint';

export const getComplaintDetails = (o: Record<string, unknown>): ComplaintDetails => {
  const str = (k: string) => (typeof o[k] === 'string' && (o[k] as string).trim() ? (o[k] as string).trim() : null);
  const imgs = Array.isArray(o.complaint_images) ? (o.complaint_images as unknown[]).filter((x): x is string => typeof x === 'string' && !!x) : [];
  return {
    category: str('complaint_category'),
    reason: str('complaint_reason'),
    images: imgs,
    notes: str('complaint_notes'),
    at: str('complaint_at'),
  };
};

/** True when a Supabase error means the outcome columns don't exist yet. */
export const isMissingOutcomeColumnError = (err: { code?: string; message?: string } | null | undefined) =>
  !!err && (err.code === 'PGRST204' || OUTCOME_COLUMNS.some((c) => err.message?.includes(c)));
