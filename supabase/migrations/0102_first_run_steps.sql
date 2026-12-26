-- 0102: how far does a new player get on their first launch?
--
-- 16-25 Dec 2026: 50 of 81 new players left within five minutes. 13 of them
-- were in their first online game, which online_exits (0099) now explains. 25
-- left no trace at all: they were on the loading screen, in the welcome intro,
-- on the choice of game, or playing the computer, and nothing can tell those
-- apart, because offline games never reach the server.
--
-- One row per step, sent as it happens, from the app opening to the first game
-- of any kind. A player who leaves mostly never opens the app again, so a
-- report at the end of the day (0096) would miss exactly the people this is
-- about.
--
-- Anonymous, like 0095, 0096 and 0099: no user id, no device id, no IP.
-- `run_id` is a random value the phone makes for its first run, only so the
-- steps can be put in order and a retried upload is not counted twice. The
-- phone forgets it once the run is over.
--
-- `launch` counts app starts within the run. The same run reaching intro_shown
-- on launch 1 and again on launch 2 is a restart during the intro.
-- `embedded` is true when the app ran the code built into the store version.
-- app_version cannot say that: an updated phone reports the same version. Only
-- runs whose launch 1 is embedded were seen from their very first second.
--
-- Written only by the game function (service role). No client access.
--
-- No existing table or function is changed.
--
-- ROLLBACK: nothing to switch off. Dropping the table needs the deploy that
-- writes it rolled back first; a missing table only makes the write fail, and
-- the app carries on.

create table if not exists public.first_run_steps (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  run_id       uuid not null,
  launch       smallint not null check (launch between 1 and 5),
  step         text not null check (step in (
    'opened',
    'intro_shown', 'intro_card_2', 'intro_choices',
    'pick_online_2', 'pick_online_4', 'pick_computer', 'skip', 'have_code',
    'not_new',
    'offline_started', 'online_joined')),
  -- Milliseconds since that launch's code started.
  at_ms        int not null check (at_ms between 0 and 86400000),
  embedded     boolean not null,
  platform     text not null check (platform in ('ios', 'android')),
  app_version  text check (app_version is null or length(app_version) <= 32),
  unique (run_id, launch, step)
);

create index if not exists first_run_steps_created_idx on public.first_run_steps (created_at);

-- Service role writes, the owner reads in the dashboard. No client access.
alter table public.first_run_steps enable row level security;
revoke all on public.first_run_steps from public, anon, authenticated;
grant select, insert on public.first_run_steps to service_role;

-- Kept 180 days, like online_exits.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('first-run-steps-retention', '45 3 * * *',
      $job$delete from public.first_run_steps where created_at < now() - interval '180 days'$job$);
  end if;
end $$;
