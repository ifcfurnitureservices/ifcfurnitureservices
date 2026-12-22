-- How an executor closed a furniture job: 'success' or 'complaint',
-- plus the complaint details (Product Issue → reason + photos).
-- Both outcomes keep status = 'completed'. Safe to run more than once.

alter table public.orders
  add column if not exists job_outcome        text,      -- 'success' | 'complaint'
  add column if not exists complaint_category text,      -- 'Product Issue'
  add column if not exists complaint_reason   text,      -- Partial return | Full return | Wrong delivery | Product Damage | Missing Component
  add column if not exists complaint_images   text[],    -- photo URLs (job-proofs bucket)
  add column if not exists complaint_notes    text,      -- optional executor notes
  add column if not exists complaint_at       timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.orders'::regclass
       and conname = 'orders_job_outcome_check'
  ) then
    alter table public.orders
      add constraint orders_job_outcome_check
      check (job_outcome is null or job_outcome in ('success', 'complaint'));
  end if;
end $$;

-- Jobs already completed before this change were finished the normal way.
update public.orders
   set job_outcome = 'success'
 where job_outcome is null
   and lower(coalesce(status, '')) in ('completed', 'done');

-- Check
select job_outcome, count(*) from public.orders group by job_outcome;
