-- Second security round (audit of 2026-12-24). Every section closes something a
-- signed-in player could do with their own token and a hand-written request.
-- Nothing the app does changes: the app's direct table use was read back to
-- July, and the writes removed here have had no caller since August 2026.
--
-- ORDER: apply this BEFORE deploying `game` (it writes ad_rewards.daily_cap) and
-- `ads-ssv` (it calls ad_reward_settle). The functions live today keep working
-- on top of it, so there is no broken window in between.
--
-- ROLLBACK: nothing here deletes player data. If a client turns out to need
-- something back, grant that one thing (`grant insert on ... to authenticated`
-- plus its policy) rather than undoing the file. ads-ssv must be put back to
-- its previous version before ad_reward_settle is ever dropped.

-- ---------------------------------------------------------------------------
-- 1. Friendships could be forged
-- ---------------------------------------------------------------------------
-- "friendships: accept" was right about WHO may update a row, but the table-wide
-- UPDATE let the addressee change every column of it. Send yourself a request
-- from a second account, rewrite its requester_user_id to a stranger, accept:
-- you are now that stranger's friend. That reads their presence, sends them
-- invites and lock-screen pushes, and counts as a friend in a friends event.
--
-- "friendships: send" never looked at `status` either, so it would have allowed
-- a row born 'accepted'. It has not been reachable: the policy counts rows of
-- its own table, which Postgres refuses as infinite recursion, so every direct
-- insert errors. Dropped rather than repaired.
--
-- Requests are sent by the `friendRequest` op with the service role, so the
-- client needs no INSERT at all. What is left is what the app does: read, set
-- status (section 5 scopes the grant to that column), and delete.
drop policy if exists "friendships: send" on public.friendships;

-- ---------------------------------------------------------------------------
-- 2. Room invites could skip the op
-- ---------------------------------------------------------------------------
-- The direct insert had no rate limit, no code format check and no block check;
-- the `roomInvite` op has all three and has been the only sender since August.
drop policy if exists "room_invites: send" on public.room_invites;

-- ---------------------------------------------------------------------------
-- 3. is_blocked answered for any two players
-- ---------------------------------------------------------------------------
-- Executable by clients only because the policy dropped in section 1 called it.
-- Left open it tells anyone whether A has blocked B, including whether somebody
-- has blocked them. The game function calls it with the service role.
revoke execute on function public.is_blocked(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. The one name change could be reset
-- ---------------------------------------------------------------------------
-- name_changed_at is writable (the profile upsert touches the whole row), and
-- the "same name, nothing to police" branch returned before protecting it. A
-- write that only cleared the stamp handed the allowance back. The stamp is now
-- put back first, on every client write.
create or replace function public.enforce_name_change_once()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Service-role writes carry no JWT (bot creation, backfills). The rule is
  -- about what a PLAYER may do to their own row.
  if auth.uid() is null then
    return new;
  end if;

  new.name_changed_at := old.name_changed_at;

  -- Same name (case-insensitively): nothing to police.
  if lower(new.display_name) = lower(old.display_name) then
    return new;
  end if;

  -- Claiming a first real name off this device's minted guest handle is the
  -- initial pick, not a change. Mirrors makeGuestName() in the profile store.
  -- Only while the allowance is unspent, so renaming TO a guest-shaped name is
  -- not a way to earn another pick.
  if old.display_name ~ '^guest[0-9]{6}$' and old.name_changed_at is null then
    return new;
  end if;

  -- Allowance already spent: keep the old name, let the rest of the write land.
  if old.name_changed_at is not null then
    new.display_name := old.display_name;
    return new;
  end if;

  new.name_changed_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Table grants: an allow list instead of a series of take-backs
-- ---------------------------------------------------------------------------
-- 0024 stripped the write verbs table by table, and every table created since
-- arrived with Supabase's default `all to anon, authenticated` again: referrals,
-- user_devices, install_sources, first_game_rewards, first_game_reward_devices,
-- offline_play_counts and search_cancels all carry INSERT, UPDATE, DELETE and
-- TRUNCATE today with only RLS in the way. Start from nothing and hand back
-- exactly what the app uses. (Revoking on a table also clears its column
-- grants, so players and friendships are granted theirs again below.)
--
-- anon gets nothing: the app signs in (as a guest at least) before its first
-- read, and every policy is already `to authenticated`.
--
-- push_tokens loses its client writes here. This is step two of 0055: builds
-- after 1.0.3 register through the `pushRegister` op, and none older than 1.3.4
-- has taken a seat in the two weeks before this was written.
revoke all on all tables in schema public from anon, authenticated;

grant select on
  public.ad_rewards, public.blocks, public.catalog, public.entitlements,
  public.friend_codes, public.friendships, public.games, public.gem_txns,
  public.iap_purchases, public.moves, public.player_stats, public.players,
  public.profiles, public.room_invites, public.spin_log, public.user_presence,
  public.wallet_txns, public.wallets
to authenticated;

grant insert, delete              on public.blocks        to authenticated;
grant update (status), delete     on public.friendships   to authenticated;
grant delete                      on public.room_invites  to authenticated;
grant insert, update              on public.profiles      to authenticated;
grant insert, update              on public.user_presence to authenticated;
grant update (is_connected, missed_turns) on public.players to authenticated;

drop policy if exists "push_tokens: self upsert" on public.push_tokens;
drop policy if exists "push_tokens: self update" on public.push_tokens;
drop policy if exists "push_tokens: self delete" on public.push_tokens;

-- The cause, so the next table does not need a section like this one. A new
-- table or function now starts closed to clients and has to be opened with an
-- explicit grant. service_role keeps its defaults. The function default is
-- granted to PUBLIC globally, which a per-schema revoke cannot remove, hence
-- the statement without `in schema`.
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- 6. missed_turns: a player may clear it, nothing else
-- ---------------------------------------------------------------------------
-- The app writes 0 when it comes back to the foreground. Any other value was
-- accepted too: a large negative one kept an absent seat from ever counting as
-- away, and the integer maximum made the server's own `+ 1` fail.
create or replace function public.players_clear_missed_turns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Same test as players_presence_marks (0099): only the player's own app.
  if current_user = 'authenticated' and new.missed_turns is distinct from old.missed_turns then
    new.missed_turns := 0;
  end if;
  return new;
end;
$$;
revoke execute on function public.players_clear_missed_turns() from public, anon, authenticated;

drop trigger if exists players_clear_missed_turns on public.players;
create trigger players_clear_missed_turns
  before update of missed_turns on public.players
  for each row execute function public.players_clear_missed_turns();

-- ---------------------------------------------------------------------------
-- 7. Rewarded ads: the caps are enforced where the coins are paid
-- ---------------------------------------------------------------------------
-- The daily cap was checked only when an intent was minted. Thirty intents an
-- hour can be minted while none has been granted yet, so all of them passed the
-- check and all of them paid. A won game's double-pot had the same shape and no
-- limit per game.
--
-- `daily_cap` is the cap the game function read when it minted the row, frozen
-- next to the amount for the same reason the amount is. Null (rows from the
-- function that predates this) means "no cap recorded".
alter table public.ad_rewards add column if not exists daily_cap int
  check (daily_cap is null or daily_cap >= 0);

-- One double-pot per player per game, whatever the code above it does.
create unique index if not exists ad_rewards_one_double_pot_per_game
  on public.ad_rewards (user_id, game_id)
  where placement = 'double-pot' and status = 'granted';

-- Settle one reward: check, claim and credit in a single transaction.
--
-- Called only by ads-ssv, after Google's signature and the ad unit have been
-- verified. Returns what happened, for the log; anything but 'ok' paid nothing.
-- Raises when the credit itself fails, which rolls the claim back and lets
-- Google's retry settle it.
create or replace function public.ad_reward_settle(p_reward uuid, p_txn text, p_user uuid default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r       public.ad_rewards%rowtype;
  credited int;
begin
  if coalesce(p_txn, '') = '' then
    raise exception 'ad_reward_settle: missing transaction id';
  end if;

  select * into r from public.ad_rewards where id = p_reward;
  if not found then return 'unknown reward'; end if;
  if p_user is not null and r.user_id <> p_user then return 'user mismatch'; end if;

  -- One settlement at a time per player, or two callbacks landing together
  -- would each count the grants without seeing the other's.
  perform pg_advisory_xact_lock(hashtextextended('ad_reward:' || r.user_id::text, 0));
  select * into r from public.ad_rewards where id = p_reward for update;
  if not found then return 'unknown reward'; end if;

  if r.status = 'granted' then return 'already granted'; end if;
  if r.status <> 'pending' then return 'already settled'; end if;

  if r.expires_at < now() then
    update public.ad_rewards set status = 'expired' where id = r.id;
    return 'expired';
  end if;

  -- The same trailing 24 hours grantsUsed() counts in economy.ts.
  if r.daily_cap is not null and (
    select count(*) from public.ad_rewards g
     where g.user_id = r.user_id and g.placement = r.placement
       and g.status = 'granted' and g.created_at >= now() - interval '24 hours'
  ) >= r.daily_cap then
    update public.ad_rewards set status = 'expired' where id = r.id;
    return 'over daily cap';
  end if;

  if r.placement = 'double-pot' and exists (
    select 1 from public.ad_rewards g
     where g.user_id = r.user_id and g.game_id = r.game_id
       and g.placement = 'double-pot' and g.status = 'granted'
  ) then
    update public.ad_rewards set status = 'expired' where id = r.id;
    return 'game already doubled';
  end if;

  update public.ad_rewards set status = 'granted', txn_ext_id = p_txn where id = r.id;

  if r.currency = 'gems' then
    credited := public.gem_apply(r.user_id, r.coins, 'ad-reward', 'ssv:' || p_txn);
  else
    credited := public.wallet_apply(r.user_id, r.coins, 'ad-reward', r.game_id, 'earned', 'ssv:' || p_txn);
  end if;
  if credited is null then
    raise exception 'ad_reward_settle: credit failed for %', r.id;
  end if;
  return 'ok';
end;
$$;
revoke all on function public.ad_reward_settle(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.ad_reward_settle(uuid, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 8. Leftover
-- ---------------------------------------------------------------------------
-- A header probe from the country-flag work (0085). Not callable by clients and
-- not in any migration; only the database still had it.
drop function if exists public.zz_tmp_header_probe();

notify pgrst, 'reload schema';
