-- 0096: anonymous daily counts of offline games (vs the computer, pass & play).
--
-- Offline games never touch the server, so today nothing says how much the
-- game is played without a connection. Opt-in analytics (0079) cannot answer
-- it either: one account has ever opted in. Decided 10 Dec 2026 (owner): one
-- small report per phone per finished day, from every install, with nothing
-- that identifies the player.
--
-- What a row holds: the device's local date, the kind of game, the rules
-- variant, the seat count, how many such games started and finished that day,
-- platform and app version. No user id, no device id, no IP, no time of day.
-- `report_id` is a random value the app makes for each day's report, only so a
-- retried upload is not counted twice; a new one is drawn every day, so it
-- cannot link one day's report to the next.
--
-- Written only by the game function (service role). No client access.
--
-- No existing table or function is changed.
--
-- ROLLBACK: nothing to switch off. Dropping the table needs the deploy that
-- writes it rolled back first; a missing table only makes the write fail.

create table if not exists public.offline_play_counts (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  report_id    uuid not null,
  day          date not null,
  kind         text not null check (kind in ('ai', 'pass')),
  variant      text not null check (variant in ('classic', 'blitz', 'frenzy')),
  players      int  not null check (players between 2 and 4),
  started      int  not null check (started between 0 and 500),
  finished     int  not null check (finished between 0 and 500),
  platform     text not null check (platform in ('ios', 'android')),
  app_version  text check (app_version is null or length(app_version) <= 32),
  unique (report_id, kind, variant, players)
);

create index if not exists offline_play_counts_day_idx on public.offline_play_counts (day);

alter table public.offline_play_counts enable row level security;
