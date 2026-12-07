-- 0093: rare spin jackpots, exempt from the daily coin cap, inside a budget.
--
-- Decided 30 Nov 2026: rare big prizes on the FREE daily/match wheels (there
-- are no paid spins). Table version 2: every existing weight x10 (totals
-- 10,000, so odds of 0.02% are expressible) plus jackpot segments, flagged
-- "jackpot": true:
--
--   bronze  10,000 coins  0.02%
--   silver  10,000 coins  0.05%   100 gems  0.05%
--   gold    10,000 coins  0.10%   100 gems  0.05%
--
-- Every other prize keeps exactly its old odds (each weight x10). The
-- first-game wheel is unchanged. A jackpot ignores the 1,500-coin daily cap
-- (and is never what the cap swaps in), and pays only while the jackpot
-- budget lasts: spin.jackpotBudget = { coins: 50000, gems: 500 } (5 of each),
-- after which a drawn jackpot pays the wheel's largest normal coin prize.
-- The odds list in the app shows the new segments; the server sends the
-- tables, so nothing else in the app has to change for them to appear.
--
-- SHIPS OFF: spin.jackpotsEnabled is seeded false, and spin_table() leaves
-- jackpot segments out until it is true, so applying this changes nothing a
-- player can see or win (the normal prizes' odds are identical at x10).
-- Turning jackpots on is setting spin.jackpotsEnabled = true; off again is
-- the kill switch. (Approved order: after the referral promo.)
--
-- Only applied to a live config still on table version 1, so a hand-edited
-- table is never overwritten.
--
-- ROLLBACK: spin.jackpotsEnabled = false. To undo the tables too, set
-- spin.tables back to the version-1 tables in spin_default_config() (0086)
-- and spin.tableVersion = 1.

update public.app_config
   set value = jsonb_set(jsonb_set(jsonb_set(jsonb_set(value,
         '{spin,jackpotsEnabled}', 'false'::jsonb),
         '{spin,tables}', (value->'spin'->'tables') || '{"bronze": [{"coins": 25, "w": 2800}, {"coins": 50, "w": 3000}, {"coins": 75, "w": 1500}, {"coins": 100, "w": 1200}, {"coins": 150, "w": 700}, {"gems": 2, "w": 500}, {"coins": 250, "w": 250}, {"coins": 500, "w": 40}, {"coins": 1000, "w": 10}, {"coins": 10000, "w": 2, "jackpot": true}], "silver": [{"coins": 50, "w": 3000}, {"coins": 75, "w": 2200}, {"coins": 100, "w": 1800}, {"coins": 150, "w": 1200}, {"gems": 2, "w": 800}, {"coins": 250, "w": 700}, {"coins": 500, "w": 250}, {"coins": 1000, "w": 50}, {"coins": 10000, "w": 5, "jackpot": true}, {"gems": 100, "w": 5, "jackpot": true}], "gold": [{"coins": 100, "w": 3000}, {"coins": 150, "w": 2500}, {"coins": 200, "w": 1800}, {"gems": 5, "w": 1200}, {"coins": 300, "w": 1000}, {"coins": 500, "w": 400}, {"coins": 1000, "w": 100}, {"coins": 10000, "w": 10, "jackpot": true}, {"gems": 100, "w": 5, "jackpot": true}]}'::jsonb),
         '{spin,tableVersion}', '2'::jsonb),
         '{spin,jackpotBudget}', '{"coins": 50000, "gems": 500}'::jsonb)
 where key = 'default'
   and jsonb_typeof(value->'spin') = 'object'
   and coalesce((value->'spin'->>'tableVersion')::int, 1) = 1;

-- spin_table: 0086's body, plus the jackpot switch.
create or replace function public.spin_table(p_wheel text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with g as (
    select coalesce(value->'gems'->'enabled' = 'true'::jsonb, false) as gems_on,
           case when jsonb_typeof(value->'gems'->'exchangeRate') = 'number'
                 and (value->'gems'->>'exchangeRate')::numeric > 0
                then (value->'gems'->>'exchangeRate')::numeric::int else 10 end as rate
      from (select coalesce((select value from app_config where key = 'default'), '{}'::jsonb) as value) v
  )
  select coalesce(jsonb_agg(
           case when seg ? 'gems' and not g.gems_on
                then jsonb_build_object('coins', (seg->>'gems')::int * g.rate, 'w', (seg->>'w')::int)
                else seg end
           order by ord), '[]'::jsonb)
    from g,
         jsonb_array_elements(
           case when jsonb_typeof(public.spin_config()->'tables'->p_wheel) = 'array'
                then public.spin_config()->'tables'->p_wheel else '[]'::jsonb end
         ) with ordinality as t(seg, ord)
   -- 0093: jackpot segments exist only while spin.jackpotsEnabled is true.
   -- Off, the wheel is exactly the old one (weights x10, same odds).
   where coalesce(seg->>'jackpot', 'false') <> 'true'
      or (public.spin_config()->>'jackpotsEnabled') = 'true'
$$;

-- spin_claim: 0087's body, plus the marked jackpot parts.
create or replace function public.spin_claim(
  p_user       uuid,
  p_source     text,
  p_request_id uuid,
  p_now        timestamptz default now(),
  p_roll       int default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cfg    jsonb := public.spin_config();
  v_today  date := (p_now at time zone 'utc')::date;
  v_prior  spin_log%rowtype;
  v_status jsonb;
  v_owed   boolean;
  v_wheel  text;
  v_segs   jsonb;
  v_total  int;
  v_roll   int;
  v_pick   int;
  v_acc    int := 0;
  v_seg    jsonb;
  v_cap    int;
  v_spent  int;
  v_jack   jsonb;
  v_jcoins int;
  v_jgems  int;
  v_coins  int := 0;
  v_gems   int := 0;
  v_bal    int;
  v_gbal   int;
begin
  -- Lock the player's wallet first, so two calls for the same player (a
  -- double tap, a retry racing its own original) run one after the other: the
  -- second then sees the first's log row below instead of racing it.
  insert into wallets (user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from wallets where user_id = p_user for update;

  -- A retry of a request that already paid gets the same answer, even if the
  -- feature was switched off in between.
  select * into v_prior from spin_log where user_id = p_user and request_id = p_request_id;
  if found then
    select balance, gems into v_bal, v_gbal from wallets where user_id = p_user;
    return jsonb_build_object(
      'ok', true,
      'wheel', v_prior.wheel,
      'segments', public.spin_table(v_prior.wheel),
      'segment', v_prior.segment,
      'prize', case when v_prior.gems > 0 then jsonb_build_object('gems', v_prior.gems)
                    else jsonb_build_object('coins', v_prior.coins) end,
      'balance', v_bal,
      'gems', v_gbal,
      'status', public.spin_status(p_user, p_now));
  end if;

  if p_source is null or p_source not in ('daily', 'first', 'match') then
    return jsonb_build_object('ok', false, 'reason', 'bad_source');
  end if;
  if not public.spin_enabled(p_user) then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  v_status := public.spin_status(p_user, p_now);
  -- The switch can flip between spin_enabled() above and this read: trust the
  -- read that decides, and fail closed on anything that isn't a clear yes.
  if v_status->'enabled' is distinct from 'true'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;
  v_owed := case p_source
    when 'first' then v_status->'owed'->>'first' = 'owed'
    when 'daily' then (v_status->'owed'->>'daily')::boolean
    else (v_status->'owed'->>'match')::int > 0
  end;
  if v_owed is not true then
    return jsonb_build_object('ok', false, 'reason', 'not_owed');
  end if;

  v_wheel := case p_source when 'first' then 'firstGame' when 'daily' then v_status->>'tier' else 'bronze' end;
  v_segs := public.spin_table(v_wheel);
  select coalesce(sum((s->>'w')::int), 0) into v_total from jsonb_array_elements(v_segs) s;
  if v_total <= 0 then
    -- A wheel with no weights is a broken config: treat it as switched off.
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  -- gen_random_uuid() is pg_strong_random; its first 8 hex digits are fully random.
  v_roll := coalesce(p_roll,
    (('x' || lpad(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), 16, '0'))::bit(64)::bigint
      % v_total)::int);
  v_roll := ((v_roll % v_total) + v_total) % v_total;
  for i in 0 .. jsonb_array_length(v_segs) - 1 loop
    v_acc := v_acc + (v_segs->i->>'w')::int;
    if v_roll < v_acc then
      v_pick := i;
      exit;
    end if;
  end loop;
  v_seg := v_segs->v_pick;

  -- 0093: a jackpot is paid only while the jackpot budget lasts. Once it is
  -- spent, a drawn jackpot becomes the largest NON-jackpot coin prize on this
  -- wheel, reported as that segment so the wheel agrees. Jackpot rows are the
  -- only spin prizes this large (>= 10,000 coins or >= 100 gems), which is how
  -- the budget finds them in spin_log.
  if (v_seg->>'jackpot') = 'true' then
    v_jack := coalesce(v_cfg->'jackpotBudget', '{}'::jsonb);
    select coalesce(sum(coins) filter (where coins >= 10000), 0), coalesce(sum(gems) filter (where gems >= 100), 0)
      into v_jcoins, v_jgems
      from spin_log;
    if (v_seg ? 'coins' and v_jcoins + (v_seg->>'coins')::int > coalesce((v_jack->>'coins')::int, 0))
       or (v_seg ? 'gems' and v_jgems + (v_seg->>'gems')::int > coalesce((v_jack->>'gems')::int, 0)) then
      select (t.ord - 1)::int into v_pick
        from jsonb_array_elements(v_segs) with ordinality t(s, ord)
       where t.s ? 'coins' and coalesce(t.s->>'jackpot', 'false') <> 'true'
       order by (t.s->>'coins')::int desc, t.ord limit 1;
      v_seg := v_segs->v_pick;
    end if;
  end if;

  -- The daily coin cap: a coin prize that would carry today's spin coins past
  -- it becomes the largest coin prize on this wheel that still fits (or the
  -- smallest, if none does). Reported as that segment, so the wheel agrees.
  -- 0093: a jackpot is exempt (it is rare by design and has its own budget),
  -- and a jackpot is never the prize the cap swaps IN.
  if v_seg ? 'coins' and coalesce(v_seg->>'jackpot', 'false') <> 'true' then
    v_cap := case when jsonb_typeof(v_cfg->'dailyCoinCap') = 'number' then (v_cfg->>'dailyCoinCap')::int else 1500 end;
    select coalesce(sum(coins), 0) into v_spent from spin_log where user_id = p_user and day = v_today;
    if v_spent + (v_seg->>'coins')::int > v_cap then
      select coalesce(
        (select (t.ord - 1)::int from jsonb_array_elements(v_segs) with ordinality t(s, ord)
          where t.s ? 'coins' and coalesce(t.s->>'jackpot', 'false') <> 'true'
            and v_spent + (t.s->>'coins')::int <= v_cap
          order by (t.s->>'coins')::int desc, t.ord limit 1),
        (select (t.ord - 1)::int from jsonb_array_elements(v_segs) with ordinality t(s, ord)
          where t.s ? 'coins' and coalesce(t.s->>'jackpot', 'false') <> 'true'
          order by (t.s->>'coins')::int asc, t.ord limit 1))
        into v_pick;
      v_seg := v_segs->v_pick;
    end if;
  end if;

  if v_seg ? 'gems' then
    v_gems := (v_seg->>'gems')::int;
    perform public.gem_apply(p_user, v_gems, 'spin-' || p_source, 'spin:' || p_user::text || ':' || p_request_id::text);
  else
    v_coins := (v_seg->>'coins')::int;
    perform public.wallet_apply(p_user, v_coins, 'spin-' || p_source, null::uuid, 'earned',
                                'spin:' || p_user::text || ':' || p_request_id::text);
  end if;

  insert into spin_log (user_id, day, source, wheel, table_version, segment, coins, gems, request_id)
  values (p_user, v_today, p_source, v_wheel, coalesce((v_cfg->>'tableVersion')::int, 1),
          v_pick, v_coins, v_gems, p_request_id);

  select balance, gems into v_bal, v_gbal from wallets where user_id = p_user;
  -- The wheel actually drawn from goes back with the result: the app animates
  -- on these segments, not the ones it showed before the tap, so a tier that
  -- changed at the reset (or a gems switch) can never land on the wrong prize.
  return jsonb_build_object(
    'ok', true,
    'wheel', v_wheel,
    'segments', v_segs,
    'segment', v_pick,
    'prize', case when v_gems > 0 then jsonb_build_object('gems', v_gems) else jsonb_build_object('coins', v_coins) end,
    'balance', v_bal,
    'gems', v_gbal,
    'status', public.spin_status(p_user, p_now));
end;
$$;

revoke all on function public.spin_claim(uuid, text, uuid, timestamptz, int) from public, anon, authenticated;
grant execute on function public.spin_claim(uuid, text, uuid, timestamptz, int) to service_role;
revoke all on function public.spin_table(text) from public, anon, authenticated;
grant execute on function public.spin_table(text) to service_role;
