-- Read-only. Where new players stop on their first run (0102, first_run_steps).
--
-- Counts only runs seen from their first second: launch 1 ran the code built
-- into the store version. Phones that turned out to have games (not_new) are
-- left out. A phone that never got online is missing: its steps are sent when
-- it next has a connection, which may be never.
--
-- Give a run a few minutes before reading "last step" as "left here".

-- 1. The last step each new player reached.
with firsts as (
  select run_id from public.first_run_steps
  group by run_id
  having bool_or(launch = 1 and step = 'opened' and embedded) and not bool_or(step = 'not_new')
), last_step as (
  select distinct on (s.run_id) s.run_id, s.step, s.launch, s.at_ms
  from public.first_run_steps s join firsts using (run_id)
  order by s.run_id, s.launch desc, s.at_ms desc, s.id desc
)
select step as last_step, count(*) as players,
  round(100.0 * count(*) / sum(count(*)) over (), 1) as percent,
  round((percentile_cont(0.5) within group (order by at_ms) / 1000)::numeric, 1) as median_seconds
from last_step
group by step
order by array_position(array[
  'opened', 'intro_shown', 'intro_card_2', 'intro_choices',
  'pick_online_2', 'pick_online_4', 'pick_computer', 'skip', 'have_code',
  'offline_started', 'online_joined'], step);

-- 2. How many had the app restart during the intro: launch 1 showed it, and
--    launch 2 showed it again.
with firsts as (
  select run_id from public.first_run_steps
  group by run_id
  having bool_or(launch = 1 and step = 'opened' and embedded) and not bool_or(step = 'not_new')
)
select count(*) as new_players,
  count(*) filter (where
    exists (select 1 from public.first_run_steps s where s.run_id = f.run_id and s.launch = 1 and s.step = 'intro_shown')
    and exists (select 1 from public.first_run_steps s where s.run_id = f.run_id and s.launch = 2 and s.step = 'intro_shown')
  ) as restarted_mid_intro
from firsts f;
