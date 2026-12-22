-- Structured details for when an executor rejects a furniture job,
-- and a new 'failed' order status for rejected jobs ("Failed Jobs").
-- Safe to run more than once. Run in the Supabase SQL editor (or `supabase db push`).

-- 1. Detail columns
alter table public.orders
  add column if not exists reject_category    text,         -- 'Internal Issue' | 'Customer Issue'
  add column if not exists reject_reason      text,         -- e.g. 'Customer postponed', 'Door locked'
  add column if not exists rescheduled_date   date,         -- next date given by the customer (Customer postponed)
  add column if not exists premises_image_url text,         -- photo of the locked premises (Door locked)
  add column if not exists reject_notes       text,         -- optional executor notes
  add column if not exists rejected_at        timestamptz;  -- when the executor rejected

-- 2. Allow status = 'failed'.
-- orders has a CHECK constraint listing the allowed statuses (orders_status_check1).
-- Rebuild every such constraint on the `status` column with 'failed' added,
-- keeping all the values it already allows.
do $$
declare
  r      record;
  newdef text;
begin
  for r in
    select conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where conrelid = 'public.orders'::regclass
       and contype = 'c'
       -- the `status` column only (not schedule_status etc.)
       and pg_get_constraintdef(oid) ~* '(^|[^_a-z])status([^_a-z]|$)'
  loop
    if r.def ilike '%''failed''%' then
      continue; -- already allows 'failed'
    end if;

    if r.def !~* 'ARRAY\[' then
      raise exception 'Unexpected shape for constraint %: % — add ''failed'' to it by hand.', r.conname, r.def;
    end if;

    newdef := regexp_replace(r.def, 'ARRAY\[', 'ARRAY[''failed''::text, ', 'i');
    execute format('alter table public.orders drop constraint %I', r.conname);
    execute format('alter table public.orders add constraint %I %s', r.conname, newdef);
    raise notice 'Updated % → %', r.conname, newdef;
  end loop;
end $$;

-- 3. Jobs rejected before this change only had executive_response = 'rejected';
-- move them into the Failed bucket like new rejections.
update public.orders
   set status = 'failed'
 where executive_response = 'rejected'
   and coalesce(lower(status), '') not in ('completed', 'done', 'failed', 'cancelled', 'rejected');

-- 4. Check: shows the status constraint(s) now in place
select conname, pg_get_constraintdef(oid) as definition
  from pg_constraint
 where conrelid = 'public.orders'::regclass
   and contype = 'c'
   and pg_get_constraintdef(oid) ~* '(^|[^_a-z])status([^_a-z]|$)';
