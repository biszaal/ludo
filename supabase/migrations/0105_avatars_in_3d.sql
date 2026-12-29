-- Avatars in 3D: eighteen new characters, seven leave the shop.
--
-- Every avatar was redrawn as a 3D character for this release. As in 0070, a
-- redraw needs nothing here: an id is what a profile stores and an entitlement
-- is written against, so whoever owns one simply sees the new picture. This time
-- that includes Onyx, whose old drawing 0071 kept.
--
-- The new ones are animals, which the set hardly had (Kito and Tashi). A player
-- asked for the frog, so he is free. Twelve are everyday animals on the lower
-- rungs. Six are for players who saved up, and are drawn to look it: gold,
-- diamonds, crowns.
--
--   Coins: Prince Ribbit (20,000), Shadow (30,000) and Maharaja (60,000) fill
--   the gaps between saga, draco, pharo and regis. Raja at 200,000 is the new
--   ceiling, one step past rani.
--
--   Gems: Himal at 750 is the new top. Not more: 0059's rule is that the top of
--   the line is reachable by a player who buys the 750-gem pack once.
--
-- Appearance only, as ever: the engine has no idea which face a seat is wearing.
--
-- Old app versions do not have these pictures and draw an id they do not know as
-- Leo, so bots must not wear the new ones until most players have the update
-- (see BOT_AVATARS in supabase/functions/game/bots.ts).

-- Nobody can own one of these before this line. But the trigger below passes an
-- id the catalog does not know, and entitlements_get grants whatever is worn, so
-- a modified app that guessed an id early would keep it free for good. Clear
-- both first. "Not in the catalog yet" makes this safe to run twice: once the
-- rows exist, a real purchase is never touched.
do $$
declare
  early text[] := array(
    select id from unnest(array[
      'bao', 'chiku', 'mochi', 'pip', 'rusty', 'gaju', 'sheru', 'hoot', 'yakku',
      'prince-ribbit', 'shadow', 'maharaja', 'raja', 'lotl', 'pixie', 'mayur', 'himal'
    ]) as id
    where not exists (select 1 from public.catalog c where c.sku = 'avatar.' || id)
  );
begin
  update public.profiles set avatar_id = 'leo' where avatar_id = any(early);
  delete from public.entitlements e using unnest(early) as id where e.sku = 'avatar.' || id;
end;
$$;

insert into public.catalog (sku, kind, price, currency, active) values
  ('avatar.ribbit',        'avatar', 0,      'coins', true),
  ('avatar.bao',           'avatar', 300,    'coins', true),
  ('avatar.chiku',         'avatar', 300,    'coins', true),
  ('avatar.mochi',         'avatar', 300,    'coins', true),
  ('avatar.pip',           'avatar', 500,    'coins', true),
  ('avatar.rusty',         'avatar', 500,    'coins', true),
  ('avatar.gaju',          'avatar', 500,    'coins', true),
  ('avatar.sheru',         'avatar', 800,    'coins', true),
  ('avatar.hoot',          'avatar', 800,    'coins', true),
  ('avatar.yakku',         'avatar', 2000,   'coins', true),
  ('avatar.prince-ribbit', 'avatar', 20000,  'coins', true),
  ('avatar.shadow',        'avatar', 30000,  'coins', true),
  ('avatar.maharaja',      'avatar', 60000,  'coins', true),
  ('avatar.raja',          'avatar', 200000, 'coins', true),
  ('avatar.lotl',          'avatar', 100,    'gems',  true),
  ('avatar.pixie',         'avatar', 150,    'gems',  true),
  ('avatar.mayur',         'avatar', 500,    'gems',  true),
  ('avatar.himal',         'avatar', 750,    'gems',  true)
on conflict (sku) do nothing;

-- Out of the shop. The rows stay: an owner keeps the avatar (sellableItems and
-- ownedItems in the app both keep anything owned), and the price is what the
-- trigger below still needs. Quick-match opponents may go on wearing ivy, bruno
-- and milo, as an owner does.
update public.catalog set active = false
 where sku in ('avatar.onyx-ii', 'avatar.laurel', 'avatar.sylva', 'avatar.ivy',
               'avatar.bruno', 'avatar.milo', 'avatar.solis');

-- 0059's trigger looked the price up among ACTIVE rows only, so an avatar taken
-- out of the shop came back with no price and passed as free: a modified app
-- could have worn it, and entitlements_get would then have granted it for good.
-- Nothing had been taken out before today. The one change is that `and active`
-- is gone.
create or replace function public.enforce_avatar_ownership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  avatar_price int;
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.avatar_id is not distinct from old.avatar_id then
    return new;
  end if;

  select price into avatar_price
    from catalog
   where sku = 'avatar.' || new.avatar_id;

  -- Not in the catalog at all, or free: nothing to enforce. A newer client's id
  -- this database has not been seeded with must not have its whole profile write
  -- rejected, and legacy ids like 'orbit-moss' are not catalog skus.
  if avatar_price is null or avatar_price = 0 then
    return new;
  end if;

  if exists (
    select 1 from entitlements
     where user_id = new.user_id
       and sku = 'avatar.' || new.avatar_id
  ) then
    return new;
  end if;

  new.avatar_id := case when tg_op = 'UPDATE' then old.avatar_id else 'leo' end;
  return new;
end;
$$;

revoke all on function public.enforce_avatar_ownership() from public, anon, authenticated;
