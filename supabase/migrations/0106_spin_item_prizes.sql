-- 0106: new prizes on the reward wheel: a mystery box, an avatar, a dice design.
--
-- Three new kinds of segment, {"item": "box" | "avatar" | "dice", "w": weight}:
--   * box: coins or gems, drawn when it is won from the wheel's own list
--     (spin.boxes), inside the daily coin cap like any other coin prize;
--   * avatar / dice: one the player does not own yet, from what the shop sells
--     for coins up to spin.itemMaxPrice. Theirs to keep, as if bought. Somebody
--     who has them all gets the mystery box.
-- Still free, still appearance only.
--
-- They come on wheels of their own (spin.itemTables), because twelve wedges is
-- the most the app draws. The coins these pay on average, box included, are
-- within three percent of today's wheels (bronze 65, silver 102, gold 164); the
-- avatars and dice come on top. The first-game wheel is unchanged.
--
-- OLD APPS cannot draw these segments, so they never get them. An app that can
-- says so, and `game` then calls spin_status_items / spin_claim_items, which
-- only set a flag for the length of the call. New functions rather than a new
-- argument: the deployed `game` goes on calling the old ones, before and after
-- this is applied.
--
-- SHIPS OFF: spin.itemsEnabled is seeded false. Apply this BEFORE deploying the
-- `game` that calls the new functions.
--
-- ROLLBACK: spin.itemsEnabled = false. Everything here is additive.

alter table public.spin_log add column if not exists item text;
alter table public.spin_log add column if not exists box boolean not null default false;
comment on column public.spin_log.item is '0106: the sku won, when the prize was an avatar or a dice design.';
comment on column public.spin_log.box is '0106: the coins or gems came out of a mystery box.';

-- Seeded once; a later edit of the live block is never overwritten.
update public.app_config
   set value = jsonb_set(value, '{spin}', '{
     "itemsEnabled": false,
     "itemMaxPrice": 2500,
     "boxes": {
       "bronze": [{"coins": 50, "w": 30}, {"coins": 100, "w": 30}, {"coins": 150, "w": 20}, {"gems": 3, "w": 15}, {"coins": 500, "w": 5}],
       "silver": [{"coins": 100, "w": 35}, {"coins": 150, "w": 25}, {"coins": 250, "w": 15}, {"gems": 5, "w": 20}, {"coins": 750, "w": 5}],
       "gold": [{"coins": 150, "w": 30}, {"coins": 250, "w": 30}, {"coins": 400, "w": 15}, {"gems": 8, "w": 20}, {"coins": 1000, "w": 5}]
     },
     "itemTables": {
       "bronze": [{"coins": 25, "w": 2300}, {"item": "box", "w": 1200}, {"coins": 50, "w": 2790}, {"gems": 2, "w": 600}, {"item": "avatar", "w": 300}, {"coins": 100, "w": 1900}, {"coins": 250, "w": 600}, {"item": "dice", "w": 300}, {"coins": 1000, "w": 10}, {"coins": 10000, "w": 2, "jackpot": true}],
       "silver": [{"coins": 50, "w": 2050}, {"item": "box", "w": 1200}, {"coins": 100, "w": 2900}, {"gems": 2, "w": 800}, {"item": "avatar", "w": 400}, {"coins": 150, "w": 1500}, {"coins": 250, "w": 700}, {"item": "dice", "w": 400}, {"coins": 1000, "w": 50}, {"coins": 10000, "w": 5, "jackpot": true}, {"gems": 100, "w": 5, "jackpot": true}],
       "gold": [{"coins": 100, "w": 2200}, {"item": "box", "w": 1300}, {"coins": 200, "w": 2900}, {"gems": 5, "w": 1200}, {"item": "avatar", "w": 500}, {"coins": 300, "w": 1000}, {"coins": 500, "w": 350}, {"item": "dice", "w": 500}, {"coins": 1000, "w": 50}, {"coins": 10000, "w": 10, "jackpot": true}, {"gems": 100, "w": 5, "jackpot": true}]
     }
   }'::jsonb || (value->'spin'))
 where key = 'default' and jsonb_typeof(value->'spin') = 'object';

-- Gems turned into coins while gems are switched off (0086's rule).
create or replace function public.spin_gems_or_coins(p_segs jsonb)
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
    from g, jsonb_array_elements(case when jsonb_typeof(p_segs) = 'array' then p_segs else '[]'::jsonb end) with ordinality as t(seg, ord)
$$;

-- Is this call from an app that can draw the new prizes, and are they on?
create or replace function public.spin_items_on()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(current_setting('spin.items', true), '') = 'on'
     and coalesce(public.spin_config()->'itemsEnabled' = 'true'::jsonb, false)
$$;

-- spin_table: 0093's rules, on the item wheel when there is one to show.
create or replace function public.spin_table(p_wheel text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with src as (
    select case when public.spin_items_on() and jsonb_typeof(cfg->'itemTables'->p_wheel) = 'array'
                then cfg->'itemTables'->p_wheel else cfg->'tables'->p_wheel end as segs,
           (cfg->>'jackpotsEnabled') = 'true' as jackpots
      from (select public.spin_config() as cfg) c
  )
  select public.spin_gems_or_coins(coalesce((
    select jsonb_agg(seg order by ord)
      from jsonb_array_elements(case when jsonb_typeof(src.segs) = 'array' then src.segs else '[]'::jsonb end) with ordinality as t(seg, ord)
     where coalesce(seg->>'jackpot', 'false') <> 'true' or src.jackpots), '[]'::jsonb))
    from src
$$;

-- What a wheel's mystery box may hold. Never empty: a box somebody has won must
-- pay something, whatever was done to the config.
create or replace function public.spin_box(p_wheel text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when jsonb_path_exists(b, '$[*] ? (@.coins > 0)') then b
              else '[{"coins": 50, "w": 1}]'::jsonb end
    from (select jsonb_path_query_array(
                   public.spin_gems_or_coins(public.spin_config()->'boxes'->p_wheel), '$[*] ? (@.w > 0)') as b) x
$$;

-- A prize as the app reads it.
create or replace function public.spin_prize(p_coins int, p_gems int, p_item text, p_box boolean)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p_item is not null then jsonb_build_object('item', p_item)
              when p_gems > 0 then jsonb_build_object('gems', p_gems)
              else jsonb_build_object('coins', p_coins) end
      || case when p_box then '{"box": true}'::jsonb else '{}'::jsonb end
$$;

-- spin_claim: 0093's body, plus the marked 0106 parts.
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
  v_item   text;
  v_box    boolean := false;
  v_box_segs jsonb;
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
      'prize', public.spin_prize(v_prior.coins, v_prior.gems, v_prior.item, v_prior.box),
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

  -- 0106: an avatar or a dice design the player does not have yet, picked from
  -- what the shop sells for coins up to itemMaxPrice. Somebody who has them all
  -- gets the mystery box instead (on a wheel without one, the largest normal
  -- coin prize), reported as that segment.
  if v_seg->>'item' in ('avatar', 'dice') then
    select c.sku into v_item
      from catalog c
     where c.active and c.kind = v_seg->>'item' and c.currency = 'coins'
       and c.price between 1 and case when jsonb_typeof(v_cfg->'itemMaxPrice') = 'number'
                                      then (v_cfg->>'itemMaxPrice')::int else 2500 end
       and not exists (select 1 from entitlements e where e.user_id = p_user and e.sku = c.sku)
     order by gen_random_uuid() limit 1;
    if v_item is null then
      select (t.ord - 1)::int into v_pick
        from jsonb_array_elements(v_segs) with ordinality t(s, ord)
       where t.s->>'item' = 'box'
          or (t.s ? 'coins' and coalesce(t.s->>'jackpot', 'false') <> 'true')
       order by (t.s ? 'item') desc, (t.s->>'coins')::int desc, t.ord limit 1;
      v_seg := v_segs->v_pick;
    end if;
  end if;

  -- 0106: a mystery box. What is inside is drawn here, from this wheel's own
  -- list. Coins that would pass the daily cap are left out of the draw; if
  -- nothing is left, it is the smallest coin amount, as for a coin wedge.
  if v_seg->>'item' = 'box' then
    v_box := true;
    v_box_segs := public.spin_box(v_wheel);
    v_cap := case when jsonb_typeof(v_cfg->'dailyCoinCap') = 'number' then (v_cfg->>'dailyCoinCap')::int else 1500 end;
    select coalesce(sum(coins), 0) into v_spent from spin_log where user_id = p_user and day = v_today;
    select jsonb_agg(s) into v_box_segs from jsonb_array_elements(v_box_segs) s
     where s ? 'gems' or v_spent + (s->>'coins')::int <= v_cap;
    if v_box_segs is null then
      select jsonb_build_array(s) into v_box_segs from jsonb_array_elements(public.spin_box(v_wheel)) s
       where s ? 'coins' order by (s->>'coins')::int limit 1;
    end if;
    select sum((s->>'w')::int) into v_total from jsonb_array_elements(v_box_segs) s;
    v_roll := coalesce(p_roll,
      (('x' || lpad(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), 16, '0'))::bit(64)::bigint
        % v_total)::int);
    v_roll := ((v_roll % v_total) + v_total) % v_total;
    v_acc := 0;
    for i in 0 .. jsonb_array_length(v_box_segs) - 1 loop
      v_acc := v_acc + (v_box_segs->i->>'w')::int;
      if v_roll < v_acc then
        v_seg := v_box_segs->i;
        exit;
      end if;
    end loop;
  end if;

  -- The daily coin cap: a coin prize that would carry today's spin coins past
  -- it becomes the largest coin prize on this wheel that still fits (or the
  -- smallest, if none does). Reported as that segment, so the wheel agrees.
  -- 0093: a jackpot is exempt (it is rare by design and has its own budget),
  -- and a jackpot is never the prize the cap swaps IN.
  -- (0106: what came out of a box has been through the cap already.)
  if v_seg ? 'coins' and not v_box and coalesce(v_seg->>'jackpot', 'false') <> 'true' then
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

  if v_item is not null then
    insert into entitlements (user_id, sku, source) values (p_user, v_item, 'grant')
    on conflict (user_id, sku) do nothing;
  elsif v_seg ? 'gems' then
    v_gems := (v_seg->>'gems')::int;
    perform public.gem_apply(p_user, v_gems, 'spin-' || p_source, 'spin:' || p_user::text || ':' || p_request_id::text);
  else
    v_coins := (v_seg->>'coins')::int;
    perform public.wallet_apply(p_user, v_coins, 'spin-' || p_source, null::uuid, 'earned',
                                'spin:' || p_user::text || ':' || p_request_id::text);
  end if;

  insert into spin_log (user_id, day, source, wheel, table_version, segment, coins, gems, item, box, request_id)
  values (p_user, v_today, p_source, v_wheel, coalesce((v_cfg->>'tableVersion')::int, 1),
          v_pick, v_coins, v_gems, v_item, v_box, p_request_id);

  select balance, gems into v_bal, v_gbal from wallets where user_id = p_user;
  -- The wheel actually drawn from goes back with the result: the app animates
  -- on these segments, not the ones it showed before the tap, so a tier that
  -- changed at the reset (or a gems switch) can never land on the wrong prize.
  return jsonb_build_object(
    'ok', true,
    'wheel', v_wheel,
    'segments', v_segs,
    'segment', v_pick,
    'prize', public.spin_prize(v_coins, v_gems, v_item, v_box),
    'balance', v_bal,
    'gems', v_gbal,
    'status', public.spin_status(p_user, p_now));
end;
$$;

-- The same two calls, for an app that can draw the new prizes. The flag lasts
-- for the call: set_config(..., true) ends with the transaction, and it is put
-- back anyway in case one transaction ever makes two calls.
create or replace function public.spin_status_items(p_user uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_out jsonb;
begin
  perform set_config('spin.items', 'on', true);
  v_out := public.spin_status(p_user, p_now);
  perform set_config('spin.items', 'off', true);
  return v_out;
end;
$$;

create or replace function public.spin_claim_items(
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
  v_out jsonb;
begin
  perform set_config('spin.items', 'on', true);
  v_out := public.spin_claim(p_user, p_source, p_request_id, p_now, p_roll);
  perform set_config('spin.items', 'off', true);
  return v_out;
end;
$$;

revoke all on function public.spin_claim(uuid, text, uuid, timestamptz, int) from public, anon, authenticated;
grant execute on function public.spin_claim(uuid, text, uuid, timestamptz, int) to service_role;
revoke all on function public.spin_claim_items(uuid, text, uuid, timestamptz, int) from public, anon, authenticated;
grant execute on function public.spin_claim_items(uuid, text, uuid, timestamptz, int) to service_role;
revoke all on function public.spin_status_items(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.spin_status_items(uuid, timestamptz) to service_role;
revoke all on function public.spin_table(text) from public, anon, authenticated;
grant execute on function public.spin_table(text) to service_role;
revoke all on function public.spin_box(text) from public, anon, authenticated;
grant execute on function public.spin_box(text) to service_role;
revoke all on function public.spin_items_on() from public, anon, authenticated;
grant execute on function public.spin_items_on() to service_role;
revoke all on function public.spin_gems_or_coins(jsonb) from public, anon, authenticated;
grant execute on function public.spin_gems_or_coins(jsonb) to service_role;
revoke all on function public.spin_prize(int, int, text, boolean) from public, anon, authenticated;
grant execute on function public.spin_prize(int, int, text, boolean) to service_role;
