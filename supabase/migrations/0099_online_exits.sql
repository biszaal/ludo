-- 0099: why do new players walk out of their first online game?
--
-- 16-23 Dec: 23 of 26 new accounts left their first online game, most within a
-- minute, and only 4 of them ever came back. Of the 6 whose moves were still on
-- record, 2 never acted at all, 3 rolled a few times and went quiet, and all 5
-- were removed after 5 missed turns. Nothing says whether they closed the app
-- during the search, never saw the board, or gave up waiting for a six.
--
-- product_events can't answer it: it only stores anything for players who
-- opted in to analytics (0079), which is 2 people. This follows 0095
-- (search_cancels) instead: an anonymous row per exit, written by the game
-- function, with no user id, no device and no IP.
--
-- Two parts:
--
-- 1. Three presence marks on the seat (players, pruned with its game):
--    - board_seen_at: the first time the player's own app said "I'm here"
--      while the game was active. The app sends that when the board first
--      shows (1.3.7 OTA); older apps send it when they come back to the
--      foreground, which also means the board was on screen.
--    - first_away_at / away_count: the app went to the background. Every app
--      version already reports that (App.tsx setAway).
--    The trigger only marks updates made by the player's own app (role
--    authenticated). The server's own missed-turn writes run as service_role
--    and are not "the app went away". The app can't write these columns
--    itself: its column grant (0019) is is_connected and missed_turns only.
--
-- 2. online_exits: one row when a human seat leaves an active online game,
--    by tapping Leave or by being removed after missed turns. Written by the
--    game function after its response, failures swallowed.
--
-- ROLLBACK: drop trigger players_presence_marks on public.players; the columns
-- and table can stay (nothing reads them but the owner). Dropping the table
-- needs the game-function deploy that writes it rolled back first; until then
-- a missing table only makes that write fail silently.

alter table public.players
  add column if not exists board_seen_at timestamptz,
  add column if not exists first_away_at timestamptz,
  add column if not exists away_count smallint not null default 0;

create or replace function public.players_presence_marks()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Only the player's own app. The game function (service_role) also writes
  -- is_connected: on a missed turn, on leave, on join.
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.is_connected is false then
    new.away_count := least(old.away_count + 1, 32767);
    new.first_away_at := coalesce(old.first_away_at, now());
  elsif new.is_connected is true and old.board_seen_at is null
        and exists (select 1 from public.games g where g.id = new.game_id and g.status = 'active') then
    new.board_seen_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists players_presence_marks on public.players;
create trigger players_presence_marks
  before update of is_connected on public.players
  for each row execute function public.players_presence_marks();

create table if not exists public.online_exits (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  -- 'leave': tapped Leave. 'auto-leave': removed after missed turns.
  kind         text not null check (kind in ('leave', 'auto-leave')),
  seats        int  not null check (seats between 2 and 4),
  quick        boolean not null,
  mode         text not null,
  -- Every other seat was a computer player.
  bots_only    boolean not null,
  -- Had not finished an online game before this one (player_stats). Null if unread.
  first_online boolean,
  -- Account created less than 24 hours before the exit. Null if unread.
  new_account  boolean,
  -- Milliseconds since the room was created (the search started), for:
  game_ms      int not null check (game_ms >= 0),
  start_ms     int check (start_ms is null or start_ms >= 0),  -- the last seat filled
  board_ms     int check (board_ms is null or board_ms >= 0),  -- board first seen (null: never)
  away_ms      int check (away_ms is null or away_ms >= 0),    -- app first went away (null: never)
  away_count   int not null default 0 check (away_count >= 0),
  -- The player's own actions from the moves log (autopilot's bot-* rows
  -- excluded): every roll, move or pass they sent, the token moves among them,
  -- whether any of them carried a six, and when the first and last were sent.
  -- Counted as actions, not rolls: a folded write logs a roll and its move as
  -- one row, an unfolded one as two.
  own_actions  int not null default 0 check (own_actions >= 0),
  own_moves    int not null default 0 check (own_moves >= 0),
  got_six      boolean not null default false,
  first_action_ms int check (first_action_ms is null or first_action_ms >= 0),
  last_action_ms  int check (last_action_ms is null or last_action_ms >= 0),
  app_version  text check (app_version is null or length(app_version) <= 32)
);

create index if not exists online_exits_created_idx on public.online_exits (created_at);

-- Service role writes, the owner reads in the dashboard. No client access.
alter table public.online_exits enable row level security;
revoke all on public.online_exits from public, anon, authenticated;
grant select, insert on public.online_exits to service_role;

-- Kept 180 days, like any measurement table here.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('online-exits-retention', '35 3 * * *',
      $job$delete from public.online_exits where created_at < now() - interval '180 days'$job$);
  end if;
end $$;
