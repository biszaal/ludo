-- 0098: two capped weekend events for 26-27 Dec 2026 (UTC days), built on the
-- Double Daily Bonus pattern (0091): own config key, own ledger reason and
-- ext_id prefix, own budget, the server's clock for the window.
--
-- (a) Weekend streak. A player who claims the daily bonus on every UTC day of
--     the window (Saturday and Sunday) gets `coins` once, paid on the claim
--     that completes the set. The game function calls
--     event_weekend_streak_grant right after daily_bonus_claim.
--
--       reason 'event-weekend-streak', ext_id 'event-weekend-streak:<user>:<window start date>'
--
-- (b) Friends Weekend. `coinsPerDay` for a player's first qualifying game on
--     each UTC day of the window, up to `perPlayerCap`. A game qualifies when it
--     is a private room (not a quick match) with no bot seats, it ended on a
--     move (not by someone leaving), and the player finished it alongside at
--     least one accepted friend (both in finishedOrder, neither left). The game
--     function calls event_friends_weekend_settle after the game settles.
--
--       reason 'event-friends-weekend', ext_id 'event-friends-weekend:<user>:<UTC date>'
--
-- Both are paid as their own 'earned' ledger rows. The ext_id makes a retry (a
-- retried claim, the tick re-settling a game, a rematch settling the previous
-- result) a no-op through wallet_apply's replay guard. An advisory lock per
-- event serialises grants so the budget check and the credit are one step.
-- The budgets count only that event's rows inside its own window. A grant
-- never pushes an event past its budget, and a claim or a game never fails
-- because of an event: the callers ignore any error here.
--
-- Coins have no cash value and can't be cashed out.
--
-- Config lives server-side in app_config.default.event and is seeded DISABLED:
-- nothing changes until someone turns `enabled` on. Turning it off again is the
-- kill switch; outside the window an event does nothing either way.
--
-- ROLLBACK: set event.weekendStreak.enabled / event.friendsWeekend.enabled to
-- false (instant). The functions can stay; they pay nothing while disabled.

-- Seed the config once; never overwrite a value already set.
update public.app_config
   set value = jsonb_set(value, '{event}', coalesce(value->'event', '{}'::jsonb) || jsonb_build_object(
     'weekendStreak', jsonb_build_object(
       'enabled', false,
       'startUtc', '2026-12-26T00:00:00Z',
       'endUtc', '2026-12-28T00:00:00Z',
       'coins', 50,
       'coinCap', 500)))
 where key = 'default'
   and (value->'event'->'weekendStreak') is null;

update public.app_config
   set value = jsonb_set(value, '{event}', coalesce(value->'event', '{}'::jsonb) || jsonb_build_object(
     'friendsWeekend', jsonb_build_object(
       'enabled', false,
       'startUtc', '2026-12-26T00:00:00Z',
       'endUtc', '2026-12-28T00:00:00Z',
       'coinsPerDay', 50,
       'perPlayerCap', 100,
       'coinCap', 2000)))
 where key = 'default'
   and (value->'event'->'friendsWeekend') is null;

-- An event's config, or null when it is missing.
create or replace function public.event_config(p_name text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select value->'event'->p_name from app_config where key = 'default'
$$;

-- The window's first and last UTC days, or null when the event is off,
-- malformed, or p_now is outside it.
create or replace function public.event_window_days(cfg jsonb, p_now timestamptz)
returns table (first_day date, last_day date)
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  starts timestamptz;
  ends   timestamptz;
begin
  if cfg is null or (cfg->>'enabled') is distinct from 'true' then
    return;
  end if;
  begin
    starts := (cfg->>'startUtc')::timestamptz;
    ends   := (cfg->>'endUtc')::timestamptz;
  exception when others then
    return;
  end;
  if starts is null or ends is null or ends <= starts or p_now < starts or p_now >= ends then
    return;
  end if;
  first_day := (starts at time zone 'utc')::date;
  last_day  := ((ends - interval '1 second') at time zone 'utc')::date;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- (a) Weekend streak
-- ---------------------------------------------------------------------------

-- Did this player claim the daily bonus on every UTC day from p_from to p_to?
-- The claim's own ledger row is the record: ext_id 'daily:<user>:<date>' (0039).
create or replace function public.event_claimed_every_day(p_user uuid, p_from date, p_to date)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_from > p_to or not exists (
    select 1 from generate_series(p_from, p_to, interval '1 day') as d
     where not exists (
       select 1 from wallet_txns
        where user_id = p_user and ext_id = 'daily:' || p_user::text || ':' || (d::date)::text))
$$;

create or replace function public.event_weekend_streak_spent(p_first date)
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(delta), 0)::int from wallet_txns
   where reason = 'event-weekend-streak' and split_part(ext_id, ':', 3) = p_first::text
$$;

-- What the app needs to draw the banner, for this player, right now.
--   inWindow  enabled and inside the window
--   active    the budget still has room for one more payout
--   paid      this player has had the bonus
--   onTrack   claimed on every earlier day of the window (true on day one)
--   lastDay   today is the window's last day
create or replace function public.event_weekend_streak_status(p_user uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  cfg   jsonb := public.event_config('weekendStreak');
  w     record;
  today date := (p_now at time zone 'utc')::date;
  coins int;
begin
  select * into w from public.event_window_days(cfg, p_now);
  if w.first_day is null then
    return jsonb_build_object('inWindow', false, 'active', false, 'paid', false, 'onTrack', false, 'lastDay', false, 'coins', 0);
  end if;
  coins := greatest(0, coalesce((cfg->>'coins')::int, 0));
  return jsonb_build_object(
    'inWindow', true,
    'active', coins > 0 and public.event_weekend_streak_spent(w.first_day) + coins <= coalesce((cfg->>'coinCap')::int, 0),
    'paid', exists (select 1 from wallet_txns where ext_id = 'event-weekend-streak:' || p_user || ':' || w.first_day),
    'onTrack', public.event_claimed_every_day(p_user, w.first_day, today - 1),
    'lastDay', today = w.last_day,
    'coins', coins);
end;
$$;

-- Pay the streak bonus if this player has now claimed on every day of the
-- window. Returns the coins credited: 0 when disabled, outside the window, not
-- every day claimed yet, already paid, or the budget can't cover it.
create or replace function public.event_weekend_streak_grant(p_user uuid, p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cfg   jsonb := public.event_config('weekendStreak');
  w     record;
  coins int;
  cap   int;
  ext   text;
begin
  select * into w from public.event_window_days(cfg, p_now);
  if w.first_day is null then
    return 0;
  end if;
  coins := greatest(0, coalesce((cfg->>'coins')::int, 0));
  cap   := coalesce((cfg->>'coinCap')::int, 0);
  if coins = 0 then
    return 0;
  end if;
  -- Every day of the window, today's claim included, must be on the books.
  -- Before the last day that can't be true yet, so earlier claims pay nothing.
  if not public.event_claimed_every_day(p_user, w.first_day, w.last_day) then
    return 0;
  end if;

  ext := 'event-weekend-streak:' || p_user || ':' || w.first_day;
  -- One grant at a time, so two claims can't both read the budget as open.
  perform pg_advisory_xact_lock(hashtext('event-weekend-streak'));
  if exists (select 1 from wallet_txns where ext_id = ext) then
    return 0;
  end if;
  if public.event_weekend_streak_spent(w.first_day) + coins > cap then
    return 0;
  end if;

  perform public.wallet_apply(p_user, coins, 'event-weekend-streak', null, 'earned', ext);
  return coins;
end;
$$;

-- ---------------------------------------------------------------------------
-- (b) Friends Weekend
-- ---------------------------------------------------------------------------

create or replace function public.event_friends_weekend_spent(p_first date, p_last date, p_user uuid default null)
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(delta), 0)::int from wallet_txns
   where reason = 'event-friends-weekend'
     and (p_user is null or user_id = p_user)
     and split_part(ext_id, ':', 3) between p_first::text and p_last::text
$$;

-- What the app needs to draw the banner, for this player, right now.
--   inWindow   enabled and inside the window
--   active     the total budget and this player's cap both have room today
--   paidToday  this player has had today's bonus
--   lastDay    today is the window's last day
create or replace function public.event_friends_weekend_status(p_user uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  cfg   jsonb := public.event_config('friendsWeekend');
  w     record;
  today date := (p_now at time zone 'utc')::date;
  coins int;
begin
  select * into w from public.event_window_days(cfg, p_now);
  if w.first_day is null then
    return jsonb_build_object('inWindow', false, 'active', false, 'paidToday', false, 'lastDay', false, 'coins', 0);
  end if;
  coins := greatest(0, coalesce((cfg->>'coinsPerDay')::int, 0));
  return jsonb_build_object(
    'inWindow', true,
    'active', coins > 0
      and public.event_friends_weekend_spent(w.first_day, w.last_day) + coins <= coalesce((cfg->>'coinCap')::int, 0)
      and public.event_friends_weekend_spent(w.first_day, w.last_day, p_user) + coins <= coalesce((cfg->>'perPlayerCap')::int, 0),
    'paidToday', exists (select 1 from wallet_txns where ext_id = 'event-friends-weekend:' || p_user || ':' || today),
    'lastDay', today = w.last_day,
    'coins', coins);
end;
$$;

-- Pay the Friends Weekend bonus to every player of this finished game who
-- qualifies (see the header). Returns the total coins credited. Reads the game
-- from the table, never from the caller, so a stale or forged state can't pay.
create or replace function public.event_friends_weekend_settle(p_game uuid, p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cfg      jsonb := public.event_config('friendsWeekend');
  w        record;
  g        record;
  today    date := (p_now at time zone 'utc')::date;
  coins    int;
  per_cap  int;
  cap      int;
  finishers uuid[];
  u        uuid;
  ext      text;
  total    int := 0;
begin
  select * into w from public.event_window_days(cfg, p_now);
  if w.first_day is null then
    return 0;
  end if;
  coins   := greatest(0, coalesce((cfg->>'coinsPerDay')::int, 0));
  per_cap := coalesce((cfg->>'perPlayerCap')::int, 0);
  cap     := coalesce((cfg->>'coinCap')::int, 0);
  if coins = 0 then
    return 0;
  end if;

  select id, status, is_quick, has_bots, state into g from games where id = p_game;
  if g.id is null or g.status <> 'finished' or g.is_quick or coalesce(g.has_bots, false) then
    return 0;
  end if;
  -- Ended on a move: a game that ended because players walked out doesn't count.
  if (g.state->'lastAction'->>'type') is distinct from 'move' then
    return 0;
  end if;
  -- No bot seats, by every record of one: the seat flag, the game's bot list,
  -- and the bot accounts (quick-match bots carry only the last two).
  if exists (select 1 from players p where p.game_id = p_game and p.is_bot)
     or exists (select 1 from game_bots b where b.game_id = p_game)
     or exists (select 1 from players p join bot_identities bi on bi.user_id = p.user_id where p.game_id = p_game) then
    return 0;
  end if;

  -- Seats that finished the race and never left.
  select array_agg(distinct (pl->>'userId')::uuid) into finishers
    from jsonb_array_elements(coalesce(g.state->'players', '[]'::jsonb)) as pl
   where coalesce((pl->>'hasLeft')::boolean, false) = false
     and pl->>'userId' is not null
     and (g.state->'finishedOrder') ? (pl->>'id');
  if finishers is null or array_length(finishers, 1) < 2 then
    return 0;
  end if;

  perform pg_advisory_xact_lock(hashtext('event-friends-weekend'));
  foreach u in array finishers loop
    -- At least one accepted friend finished this game too.
    continue when not exists (
      select 1 from friendships f
       where f.status = 'accepted'
         and ((f.requester_user_id = u and f.addressee_user_id = any (finishers))
           or (f.addressee_user_id = u and f.requester_user_id = any (finishers)))
         and f.requester_user_id <> f.addressee_user_id);
    ext := 'event-friends-weekend:' || u || ':' || today;
    continue when exists (select 1 from wallet_txns where ext_id = ext);
    continue when public.event_friends_weekend_spent(w.first_day, w.last_day, u) + coins > per_cap;
    exit when public.event_friends_weekend_spent(w.first_day, w.last_day) + coins > cap;
    perform public.wallet_apply(u, coins, 'event-friends-weekend', p_game, 'earned', ext);
    total := total + coins;
  end loop;
  return total;
end;
$$;

revoke all on function public.event_config(text) from public, anon, authenticated;
revoke all on function public.event_window_days(jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.event_claimed_every_day(uuid, date, date) from public, anon, authenticated;
revoke all on function public.event_weekend_streak_spent(date) from public, anon, authenticated;
revoke all on function public.event_weekend_streak_status(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.event_weekend_streak_grant(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.event_friends_weekend_spent(date, date, uuid) from public, anon, authenticated;
revoke all on function public.event_friends_weekend_status(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.event_friends_weekend_settle(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.event_weekend_streak_status(uuid, timestamptz) to service_role;
grant execute on function public.event_weekend_streak_grant(uuid, timestamptz) to service_role;
grant execute on function public.event_friends_weekend_status(uuid, timestamptz) to service_role;
grant execute on function public.event_friends_weekend_settle(uuid, timestamptz) to service_role;
