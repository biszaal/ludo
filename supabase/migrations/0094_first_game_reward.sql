-- 0094: first-game reward, paid once per account and once per phone.
--
-- A new player who finishes their very first game (a short game against the
-- computer, started for them) is paid coins and gems whether they won or lost.
-- Config lives server-side in app_config.default.event.firstGameReward and is
-- seeded DISABLED: nothing changes until someone turns `enabled` on.
--
--   {"enabled": false, "coins": 200, "gems": 1, "maxAccountAgeHours": 72}
--
-- Rules, all decided here and never by the app:
--   * once per account (first_game_rewards.user_id is the key),
--   * once per phone (first_game_reward_devices.device_hash is the key; the
--     phone's hash comes from user_devices, written by device_record),
--   * a phone must be on record: a claim with no device hash pays nothing,
--   * only a young account (maxAccountAgeHours since sign-up), so a reinstall of
--     an old account or a long-lived guest is never paid,
--   * coins and gems are separate ledger rows with their own ext_id, so a
--     retried claim is a no-op in wallet_apply / gem_apply.
--
-- Coins have no cash value and cannot be cashed out; this is a welcome grant.
-- No existing function is changed.
--
-- ROLLBACK: set event.firstGameReward.enabled = false (instant). The tables and
-- functions can stay; the claim pays nothing while disabled.

update public.app_config
   set value = jsonb_set(value, '{event}', coalesce(value->'event', '{}'::jsonb) || jsonb_build_object(
     'firstGameReward', jsonb_build_object(
       'enabled', false,
       'coins', 200,
       'gems', 1,
       'maxAccountAgeHours', 72)))
 where key = 'default'
   and (value->'event'->'firstGameReward') is null;

create table if not exists public.first_game_rewards (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  coins      int not null,
  gems       int not null,
  created_at timestamptz not null default now()
);
alter table public.first_game_rewards enable row level security;

-- One row per phone that has been paid. Deliberately NOT cascaded from the
-- account: deleting an account must not make its phone eligible again.
create table if not exists public.first_game_reward_devices (
  device_hash text primary key check (device_hash ~ '^[0-9a-f]{64}$'),
  user_id     uuid not null,
  created_at  timestamptz not null default now()
);
alter table public.first_game_reward_devices enable row level security;

create or replace function public.first_game_reward_config()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select value->'event'->'firstGameReward' from app_config where key = 'default'
$$;

-- Pay the reward if every rule holds. Returns
--   {granted: bool, coins, gems, reason?}
-- reason is one of: disabled, not_new, no_device, already_claimed, device_used.
create or replace function public.first_game_reward_claim(p_user uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cfg      jsonb := public.first_game_reward_config();
  v_coins  int;
  v_gems   int;
  max_age  int;
  signed   timestamptz;
  hashes   text[];
  v_hash   text;
  no      constant jsonb := '{"granted": false, "coins": 0, "gems": 0}';
begin
  if cfg is null or (cfg->>'enabled') is distinct from 'true' then
    return no || '{"reason": "disabled"}';
  end if;
  v_coins := greatest(0, least(coalesce((cfg->>'coins')::int, 0), 1000));
  v_gems  := greatest(0, least(coalesce((cfg->>'gems')::int, 0), 5));
  max_age := greatest(1, coalesce((cfg->>'maxAccountAgeHours')::int, 72));
  if v_coins = 0 and v_gems = 0 then
    return no || '{"reason": "disabled"}';
  end if;

  select created_at into signed from auth.users where id = p_user;
  if signed is null
     or exists (select 1 from bot_identities where user_id = p_user)
     or p_now - signed > make_interval(hours => max_age) then
    return no || '{"reason": "not_new"}';
  end if;

  -- One claim at a time, so two calls can't both read "unpaid".
  perform pg_advisory_xact_lock(hashtext('first-game-reward:' || p_user));

  if exists (select 1 from first_game_rewards where user_id = p_user) then
    return no || '{"reason": "already_claimed"}';
  end if;

  select array_agg(device_hash order by device_hash) into hashes from user_devices where user_id = p_user;
  if hashes is null then
    return no || '{"reason": "no_device"}';
  end if;

  -- And one claim per phone at a time: the lock above is per account, so two
  -- accounts on one phone could otherwise both read "phone unused" and both be
  -- paid. Taken in hash order, so claims that share phones can't deadlock.
  foreach v_hash in array hashes loop
    perform pg_advisory_xact_lock(hashtext('first-game-reward-device:' || v_hash));
  end loop;
  if exists (select 1 from first_game_reward_devices where device_hash = any (hashes)) then
    return no || '{"reason": "device_used"}';
  end if;

  insert into first_game_rewards (user_id, coins, gems) values (p_user, v_coins, v_gems);
  insert into first_game_reward_devices (device_hash, user_id)
    select h, p_user from unnest(hashes) as h
  on conflict do nothing;

  if v_coins > 0 then
    perform public.wallet_apply(p_user, v_coins, 'first-game-reward', null, 'earned', 'first-game:' || p_user);
  end if;
  if v_gems > 0 then
    perform public.gem_apply(p_user, v_gems, 'first-game-reward', 'first-game-gems:' || p_user);
  end if;

  return jsonb_build_object('granted', true, 'coins', v_coins, 'gems', v_gems);
end;
$$;

revoke all on function public.first_game_reward_config() from public, anon, authenticated;
revoke all on function public.first_game_reward_claim(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.first_game_reward_claim(uuid, timestamptz) to service_role;
