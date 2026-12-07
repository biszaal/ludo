-- 0089: spin_status previews the next wheel when nothing is owed.
--
-- Opened from the "Next spin in 5h" tile, the spin sheet had nothing to show but
-- a countdown: spin_status sends a wheel's segments only for a spin that is
-- owed now. It now also sends `preview` (the daily wheel at the player's current
-- streak tier) when nothing is owed, so the sheet can show the wheel and its
-- odds while the player waits. Additive: apps that don't know the key ignore it,
-- and nothing about what is owed, drawn or paid changes.
--
-- The function body is 0086's, unchanged apart from the `preview` key.

create or replace function public.spin_status(p_user uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cfg         jsonb := public.spin_config();
  today       date := (p_now at time zone 'utc')::date;
  first_state text;
  daily_owed  boolean;
  match_max   int;
  match_owed  int;
  streak      int;
  tier        text;
  next_source text;
  next_wheel  text;
begin
  if not public.spin_enabled(p_user) then
    return jsonb_build_object('enabled', false);
  end if;

  match_max := case when jsonb_typeof(cfg->'matchMaxPerDay') = 'number'
                    then (cfg->>'matchMaxPerDay')::int else 3 end;

  first_state := case
    when exists (select 1 from spin_log where user_id = p_user and source = 'first') then 'used'
    when coalesce((select games_played from player_stats where user_id = p_user), 0) >= 1 then 'owed'
    else 'locked'
  end;

  daily_owed := not exists (
    select 1 from spin_log where user_id = p_user and day = today and source = 'daily'
  );

  match_owed := greatest(0,
    least(match_max, public.spin_matches_finished(p_user, today))
    - (select count(*) from spin_log where user_id = p_user and day = today and source = 'match')::int);

  streak := public.spin_effective_streak(p_user, today);
  tier := case
    when streak >= coalesce((cfg->'tiers'->>'goldFromDay')::int, 7) then 'gold'
    when streak >= coalesce((cfg->'tiers'->>'silverFromDay')::int, 3) then 'silver'
    else 'bronze'
  end;

  if first_state = 'owed' then
    next_source := 'first';  next_wheel := 'firstGame';
  elsif daily_owed then
    next_source := 'daily';  next_wheel := tier;
  elsif match_owed > 0 then
    next_source := 'match';  next_wheel := 'bronze';
  end if;

  return jsonb_build_object(
    'enabled', true,
    'tableVersion', coalesce((cfg->>'tableVersion')::int, 1),
    'owed', jsonb_build_object('first', first_state, 'daily', daily_owed, 'match', match_owed),
    'matchMax', match_max,
    'tier', tier,
    'next', case when next_source is null then null
                 else jsonb_build_object('source', next_source, 'wheel', next_wheel,
                                         'segments', public.spin_table(next_wheel)) end,
    -- 0089: with nothing owed, the wheel the next daily spin uses (today's tier),
    -- so the sheet can show what is coming instead of only a countdown.
    'preview', case when next_source is not null then null
                    else jsonb_build_object('wheel', tier, 'segments', public.spin_table(tier)) end,
    'resetsAt', to_char(today + 1, 'YYYY-MM-DD') || 'T00:00:00Z'
  );
end;
$$;
