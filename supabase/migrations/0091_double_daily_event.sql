-- 0091: Double Daily Bonus weekend, a capped event that pays a daily-bonus
-- claim's coins a second time.
--
-- Approved for 5-6 Dec 2026 (UTC claim days), with a total budget of 5,000
-- EXTRA coins. Inside the window a claim's normal amount (streak and all) is
-- paid as usual by daily_bonus_claim; the game function then calls
-- event_double_daily_grant, which pays the same amount again (multiplier - 1
-- times) as its own ledger row, so base and bonus stay distinguishable:
--
--   reason 'event-double-daily', ext_id 'event-double-daily:<user>:<UTC date>'
--
-- The ext_id makes a retried claim a no-op (wallet_apply's replay guard), and
-- an advisory lock serialises grants so the budget check and the credit are
-- one step. The budget counts this event's rows by the claim day in their
-- ext_id, so it can never pick up another event's rows. Once the budget is spent every later claim pays the normal 1x; a
-- claim never fails because of the event. The server's own clock decides
-- the window, never the app's.
--
-- Config lives server-side in app_config.default.event.doubleDaily and is
-- seeded DISABLED: nothing changes until someone turns `enabled` on. Turning it
-- off again is the kill switch; outside the window it does nothing either way.
--
-- ROLLBACK: set event.doubleDaily.enabled = false (instant). The functions can
-- stay; they pay nothing while disabled.

-- Seed the config once; never overwrite a value already set.
update public.app_config
   set value = jsonb_set(value, '{event}', coalesce(value->'event', '{}'::jsonb) || jsonb_build_object(
     'doubleDaily', jsonb_build_object(
       'enabled', false,
       'startUtc', '2026-12-05T00:00:00Z',
       'endUtc', '2026-12-07T00:00:00Z',
       'multiplier', 2,
       'extraCoinCap', 5000)))
 where key = 'default'
   and (value->'event'->'doubleDaily') is null;

-- The event's config, or null when it is missing or malformed.
create or replace function public.event_double_daily_config()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select value->'event'->'doubleDaily' from app_config where key = 'default'
$$;

-- What the app needs to draw the banner, for this player, right now.
create or replace function public.event_double_daily_status(p_user uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  cfg     jsonb := public.event_double_daily_config();
  starts  timestamptz;
  ends    timestamptz;
  cap     int;
  spent   int;
  today   date := (p_now at time zone 'utc')::date;
begin
  if cfg is null or (cfg->>'enabled') is distinct from 'true' then
    return jsonb_build_object('inWindow', false, 'active', false, 'doubledToday', false, 'lastDay', false);
  end if;
  starts := (cfg->>'startUtc')::timestamptz;
  ends   := (cfg->>'endUtc')::timestamptz;
  if p_now < starts or p_now >= ends then
    return jsonb_build_object('inWindow', false, 'active', false, 'doubledToday', false, 'lastDay', false);
  end if;
  cap := coalesce((cfg->>'extraCoinCap')::int, 0);
  select coalesce(sum(delta), 0) into spent
    from wallet_txns
   where reason = 'event-double-daily'
     and split_part(ext_id, ':', 3)::date between (starts at time zone 'utc')::date and ((ends - interval '1 second') at time zone 'utc')::date;
  return jsonb_build_object(
    'inWindow', true,
    'active', spent < cap,
    'doubledToday', exists (select 1 from wallet_txns where ext_id = 'event-double-daily:' || p_user || ':' || today),
    'lastDay', today = ((ends - interval '1 second') at time zone 'utc')::date);
end;
$$;

-- Pay the event's extra for a claim that just paid p_base coins. Returns the
-- extra coins credited: 0 when disabled, outside the window, over budget, or
-- already paid today.
create or replace function public.event_double_daily_grant(p_user uuid, p_base int, p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cfg     jsonb := public.event_double_daily_config();
  starts  timestamptz;
  ends    timestamptz;
  mult    int;
  cap     int;
  spent   int;
  extra   int;
  ext     text := 'event-double-daily:' || p_user || ':' || (p_now at time zone 'utc')::date;
begin
  if cfg is null or (cfg->>'enabled') is distinct from 'true' or p_base is null or p_base <= 0 then
    return 0;
  end if;
  starts := (cfg->>'startUtc')::timestamptz;
  ends   := (cfg->>'endUtc')::timestamptz;
  if p_now < starts or p_now >= ends then
    return 0;
  end if;
  mult := greatest(1, coalesce((cfg->>'multiplier')::int, 1));
  cap  := coalesce((cfg->>'extraCoinCap')::int, 0);
  extra := p_base * (mult - 1);
  if extra <= 0 then
    return 0;
  end if;

  -- One grant at a time, so two claims can't both read the budget as open.
  perform pg_advisory_xact_lock(hashtext('event-double-daily'));
  if exists (select 1 from wallet_txns where ext_id = ext) then
    return 0;
  end if;
  select coalesce(sum(delta), 0) into spent
    from wallet_txns
   where reason = 'event-double-daily'
     and split_part(ext_id, ':', 3)::date between (starts at time zone 'utc')::date and ((ends - interval '1 second') at time zone 'utc')::date;
  if spent >= cap then
    return 0;
  end if;

  perform public.wallet_apply(p_user, extra, 'event-double-daily', null, 'earned', ext);
  return extra;
end;
$$;

revoke all on function public.event_double_daily_config() from public, anon, authenticated;
revoke all on function public.event_double_daily_status(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.event_double_daily_grant(uuid, int, timestamptz) from public, anon, authenticated;
grant execute on function public.event_double_daily_status(uuid, timestamptz) to service_role;
grant execute on function public.event_double_daily_grant(uuid, int, timestamptz) to service_role;
