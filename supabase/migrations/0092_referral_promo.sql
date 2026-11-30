-- 0092: a limited-time referral promotion, guarded, switched off until enabled.
--
-- Decided 30 Nov 2026: 1,000 coins to the friend who joins and 2,000 to the
-- inviter, for 14 days, with guards. Config in
-- app_config.default.economy.referral.promo, seeded DISABLED and with no dates:
--
--   { enabled, startUtc, endUtc, inviteeCoins: 1000, inviterCoins: 2000,
--     gamesRequired: 3, minPlayDays: 2, inviterDailyCap: 3, budgetCoins: 30000 }
--
-- To run it: set startUtc/endUtc (14 days apart) and enabled = true. It is
-- "live" only inside that window and while the coins paid under it are below
-- budgetCoins; outside, everything is exactly today's programme.
--
-- Guards, on top of the existing ones (inviter's own phone, a phone that
-- already earned an invitee reward, a later Nepal day, minimum hours, weekly
-- and lifetime inviter caps):
--   * only an invitee whose phone is on record (user_devices, 1.3.2+), since
--     that is what makes the one-payout-per-phone rule bite;
--   * 3 finished online games on at least 2 different UTC days;
--   * at most inviterDailyCap rewarded referrals per inviter per day;
--   * a total budget (one payout may overshoot it); and the enabled switch.
-- Promo payouts are their own ledger reasons (referral-invitee-promo,
-- referral-inviter-promo) on the same ext_ids, so a referral can never be paid
-- twice and the promo's cost reads straight off wallet_txns.
--
-- The function bodies are 0084's apart from the marked promo parts.
--
-- ROLLBACK: economy.referral.promo.enabled = false (instant).

update public.app_config
   set value = jsonb_set(value, '{economy,referral,promo}', jsonb_build_object(
     'enabled', false, 'startUtc', null, 'endUtc', null,
     'inviteeCoins', 1000, 'inviterCoins', 2000,
     'gamesRequired', 3, 'minPlayDays', 2, 'inviterDailyCap', 3, 'budgetCoins', 30000))
 where key = 'default'
   and jsonb_typeof(value->'economy'->'referral') = 'object'
   and (value->'economy'->'referral'->'promo') is null;

-- The budget counts every promo payout ever made (by ledger reason); a later
-- promo raises budgetCoins rather than starting from zero.
--
-- The promo's config when it is live right now (enabled, in its window, budget
-- left), else null. The budget read takes a lock so two settlements can't both
-- see it open; one may still overshoot by a single payout.
create or replace function public.referral_promo_live(p_now timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  pr    jsonb := public.referral_config()->'promo';
  spent int;
begin
  if pr is null or jsonb_typeof(pr) <> 'object' or (pr->>'enabled') is distinct from 'true'
     or pr->>'startUtc' is null or pr->>'endUtc' is null then
    return null;
  end if;
  if p_now < (pr->>'startUtc')::timestamptz or p_now >= (pr->>'endUtc')::timestamptz then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtext('referral-promo'));
  select coalesce(sum(delta), 0) into spent
    from wallet_txns where reason in ('referral-invitee-promo', 'referral-inviter-promo');
  if spent >= coalesce((pr->>'budgetCoins')::int, 0) then
    return null;
  end if;
  return pr;
end;
$$;

create or replace function public.referral_settle(
  p_invitee uuid,
  p_now     timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cfg           jsonb := public.referral_config();
  no            constant jsonb := '{"paid": false}';
  r             referrals%rowtype;
  signed        timestamptz;
  played        int;
  weekly        int;
  total         int;
  inviter_ok    boolean;
  invitee_coins int := (cfg->>'inviteeCoins')::int;
  inviter_coins int := (cfg->>'inviterCoins')::int;
  balance_after int;
  promo         jsonb := public.referral_promo_live(p_now);
  invitee_why   text := 'referral-invitee';
  inviter_why   text := 'referral-inviter';
  daily         int;
  play_days     int;
begin
  if not coalesce((cfg->>'enabled')::boolean, false) then return no; end if;

  select * into r from referrals
   where invitee_user_id = p_invitee and status = 'pending'
   for update;
  if not found then return no; end if;

  select games_played into played from player_stats where user_id = p_invitee;
  if coalesce(played, 0) < (cfg->>'gamesRequired')::int then return no; end if;

  -- Came back on a later Nepal day, and at least minHoursSinceSignup later.
  select created_at into signed from auth.users where id = p_invitee;
  if signed is null then return no; end if;
  if (p_now at time zone 'Asia/Kathmandu')::date <= (signed at time zone 'Asia/Kathmandu')::date then
    return no;
  end if;
  if p_now - signed < make_interval(hours => (cfg->>'minHoursSinceSignup')::int) then
    return no;
  end if;

  -- One payout per phone: the inviter's own phone, or a phone that already
  -- earned an invitee reward, settles the referral with nothing paid.
  if exists (select 1
               from user_devices mine
               join user_devices theirs on theirs.device_hash = mine.device_hash
              where mine.user_id = p_invitee
                and theirs.user_id = r.inviter_user_id)
     or exists (select 1
                  from user_devices mine
                  join user_devices theirs on theirs.device_hash = mine.device_hash
                                          and theirs.user_id <> p_invitee
                  join referrals paid on paid.invitee_user_id = theirs.user_id
                                     and paid.status in ('rewarded', 'inviter_capped')
                 where mine.user_id = p_invitee) then
    update referrals set status = 'rejected', qualified_at = p_now where id = r.id;
    return '{"paid": false, "rejected": true}'::jsonb;
  end if;

  -- 0092: the limited-time promo. Only for an invitee whose phone is on record
  -- (1.3.2+), so the one-payout-per-phone rule above really covered them, and
  -- only while the promo is live and its budget lasts. Its own bar: more games,
  -- on more than one UTC day. Until that is met the referral waits; if the
  -- promo ends first, the normal reward pays on the next check.
  if promo is not null and exists (select 1 from user_devices where user_id = p_invitee) then
    if coalesce(played, 0) < (promo->>'gamesRequired')::int then return no; end if;
    select count(distinct (g.updated_at at time zone 'utc')::date)::int into play_days
      from games g
     where g.status = 'finished'
       and exists (
         select 1
           from jsonb_array_elements(
                  case when jsonb_typeof(g.state->'players') = 'array' then g.state->'players' else '[]'::jsonb end
                ) pl
          where pl->>'userId' = p_invitee::text
            and coalesce(pl->>'hasLeft', 'false') <> 'true');
    if coalesce(play_days, 0) < (promo->>'minPlayDays')::int then return no; end if;
    invitee_coins := (promo->>'inviteeCoins')::int;
    inviter_coins := (promo->>'inviterCoins')::int;
    invitee_why := 'referral-invitee-promo';
    inviter_why := 'referral-inviter-promo';
  end if;

  balance_after := public.wallet_apply(p_invitee, invitee_coins, invitee_why, null, 'earned',
                                       'referral:' || r.id || ':invitee');
  if balance_after is null then raise exception 'Referral reward could not be credited'; end if;

  select count(*) filter (where qualified_at > p_now - interval '7 days'), count(*)
    into weekly, total
    from referrals
   where inviter_user_id = r.inviter_user_id and status = 'rewarded';
  inviter_ok := weekly < (cfg->>'inviterWeeklyCap')::int
            and total < (cfg->>'inviterLifetimeCap')::int;
  -- The promo adds a per-day cap for inviters on top of the weekly and lifetime ones.
  if invitee_why = 'referral-invitee-promo' then
    select count(*) into daily
      from referrals
     where inviter_user_id = r.inviter_user_id and status = 'rewarded'
       and qualified_at > p_now - interval '1 day';
    inviter_ok := inviter_ok and daily < (promo->>'inviterDailyCap')::int;
  end if;

  if inviter_ok then
    balance_after := public.wallet_apply(r.inviter_user_id, inviter_coins, inviter_why, null, 'earned',
                                         'referral:' || r.id || ':inviter');
    if balance_after is null then raise exception 'Referral reward could not be credited'; end if;
  end if;

  update referrals
     set status = case when inviter_ok then 'rewarded' else 'inviter_capped' end,
         qualified_at = p_now
   where id = r.id;

  return jsonb_build_object(
    'paid', true,
    'referralId', r.id,
    'inviterUserId', r.inviter_user_id,
    'inviteeUserId', p_invitee,
    'inviterPaid', inviter_ok,
    'inviterCoins', inviter_coins,
    'inviteeCoins', invitee_coins,
    'promo', invitee_why = 'referral-invitee-promo');
end;
$$;

create or replace function public.referral_list(p_user uuid)
returns jsonb
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with cfg as (select public.referral_config() as c),
  mine as (
    select r.*,
           case when r.inviter_user_id = p_user then r.invitee_user_id else r.inviter_user_id end as other_id,
           coalesce(ps.games_played, 0) as played
      from referrals r
      left join player_stats ps on ps.user_id = r.invitee_user_id
     where (r.inviter_user_id = p_user or r.invitee_user_id = p_user)
       and r.status <> 'rejected'
  ),
  items as (
    select mine.inviter_user_id, mine.invitee_user_id, mine.created_at,
           jsonb_build_object(
             'id', mine.id,
             'name', p.display_name,
             'avatarId', p.avatar_id,
             'gamesPlayed', least(mine.played, (cfg.c->>'gamesRequired')::int),
             'state', case mine.status
                        when 'rewarded' then 'rewarded'
                        when 'inviter_capped' then 'capped'
                        else case when mine.played < (cfg.c->>'gamesRequired')::int
                                  then 'playing' else 'nextDay' end
                      end,
             'rewardedAt', mine.qualified_at,
             -- 0092: what this referral actually paid (the promo or the normal
             -- amount), so a reward notice never quotes the wrong figure.
             'paidInviter', (select delta from wallet_txns where ext_id = 'referral:' || mine.id || ':inviter'),
             'paidInvitee', (select delta from wallet_txns where ext_id = 'referral:' || mine.id || ':invitee')) as item
      from mine
      cross join cfg
      left join profiles p on p.user_id = mine.other_id
  )
  select jsonb_build_object(
    -- 0092: while the promo is live the offer IS the promo, so the card and
    -- the share text quote it with no app change; promoEndsAt says until when.
    'config', (select jsonb_strip_nulls(jsonb_build_object(
                 'enabled', coalesce((c->>'enabled')::boolean, false),
                 'inviterCoins', coalesce((pr->>'inviterCoins')::int, (c->>'inviterCoins')::int),
                 'inviteeCoins', coalesce((pr->>'inviteeCoins')::int, (c->>'inviteeCoins')::int),
                 'gamesRequired', coalesce((pr->>'gamesRequired')::int, (c->>'gamesRequired')::int),
                 'promoEndsAt', pr->>'endUtc'))
                 from cfg, (select public.referral_promo_live(now()) as pr) promo),
    'invited', coalesce((select jsonb_agg(item order by created_at desc)
                           from items where inviter_user_id = p_user), '[]'::jsonb),
    'invitedBy', (select item from items where invitee_user_id = p_user));
$$;

revoke all on function public.referral_promo_live(timestamptz) from public, anon, authenticated;
grant execute on function public.referral_promo_live(timestamptz) to service_role;
