-- Step counters for a new person's first day (src/data/funnel.ts): one number per day and step. No user id, no text.
--
-- NOT RUN BY THE REPOSITORY. Run it once, in the Supabase SQL editor, before or after the app that counts is deployed: until it has been run the app's call is refused,
-- the step waits on the device, and it is sent at a later step or start (it is then counted on the day it arrives). Running it twice does nothing.

create table if not exists public.funnel_steps (
  day  date    not null,                              -- Montevideo's date when the step arrived
  step text    not null,
  hits integer not null default 0 check (hits >= 0),  -- devices that reached it: each new person's device counts a step once
  primary key (day, step)
);
alter table public.funnel_steps enable row level security;
revoke all on public.funnel_steps from anon, authenticated;
grant select on public.funnel_steps to service_role;

-- The app can only add one to a listed step. It cannot read the table or write anything else. The list is FUNNEL_STEPS in src/data/funnel.ts.
create or replace function public.funnel_hit(p_step text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.funnel_steps as f (day, step, hits)
  select (now() at time zone 'America/Montevideo')::date, p_step, 1
  where p_step = any (array[
    'intro_language', 'intro_about', 'intro_inside', 'intro_translation', 'intro_placement', 'intro_goal', 'intro_topics', 'intro_pronunciation', 'intro_done',
    'start_shown', 'learn_first_card', 'learn_batch_done',
    'offer_shown', 'offer_yes', 'offer_time', 'offer_no'
  ])
  on conflict (day, step) do update set hits = f.hits + 1;
$$;
revoke all on function public.funnel_hit(text) from public, anon;
grant execute on function public.funnel_hit(text) to authenticated;

-- The report (changes nothing):
--   select step, sum(hits) as reached from public.funnel_steps where day >= date '2026-12-14' group by step order by reached desc;
