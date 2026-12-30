-- 0107: packs bought with money, starting with the Starter Pack.
--
-- A pack is one store product that gives several things at once: designs, gems
-- and coins. Each is a row in iap_packs, so the next pack (or a plain pack of
-- coins) is a new row, not new code. Looks and currency only, never a better
-- game (0018).
--
--   * fulfill_pack: rc-webhook calls it once the store has taken the money. The
--     designs, gems, coins and receipt are one transaction: all of it or none,
--     and once per payment. A design the player already has is paid back at its
--     shop price. A one-time pack is given once per player: the app does not
--     offer it again, but a modified app can still buy it, so a second payment
--     gives repeat_gems, what the same money buys in the gem shop.
--   * my_packs: the packs on offer to the caller, with their worth at today's
--     shop prices. Nothing for a player who has bought it or has one of its
--     designs. The app asks again right before the payment sheet opens.
--   * pack_event: counts how often a player was shown a pack and tapped it.
--
-- `active` is about the OFFER only. A payment that arrives after a pack is
-- switched off is still delivered.
--
-- `test_users` see a pack before it is on, and rc-webhook delivers their
-- sandbox payments. Accounts of ours only: those payments cost nothing.
--
-- SHIPS OFF: pack.starter is seeded inactive. Apply this BEFORE deploying the
-- rc-webhook that reads it, and deploy that BEFORE any store sells the product.
--
-- No existing table or function is changed.
--
-- ROLLBACK: update public.iap_packs set active = false. Keep fulfill_pack while
-- a store can still sell the product.

create table if not exists public.iap_packs (
  product_id  text primary key check (product_id ~ '^[a-z0-9_.]{3,60}$'),
  gems        int not null default 0 check (gems between 0 and 10000),
  coins       int not null default 0 check (coins between 0 and 1000000),
  skus        text[] not null default '{}' check (array_position(skus, null) is null),
  once        boolean not null default true,
  repeat_gems int not null default 0 check (repeat_gems between 0 and 10000),
  active      boolean not null default false,
  test_users  uuid[] not null default '{}',
  created_at  timestamptz not null default now(),
  check (gems > 0 or coins > 0 or cardinality(skus) > 0),
  -- Money was taken: a second payment is never worth nothing.
  check (not once or repeat_gems > 0)
);
comment on table public.iap_packs is '0107: store products that give several things at once. Server only: the app reads my_packs().';

create table if not exists public.pack_offers (
  user_id       uuid not null references auth.users(id) on delete cascade,
  product_id    text not null references public.iap_packs(product_id) on delete cascade,
  shown         int not null default 0,
  tapped        int not null default 0,
  last_shown_at timestamptz,
  primary key (user_id, product_id)
);
comment on table public.pack_offers is '0107: how often a player was shown a pack, and tapped it.';

-- Server only, both of them.
alter table public.iap_packs enable row level security;
alter table public.pack_offers enable row level security;
revoke all on public.iap_packs, public.pack_offers from public, anon, authenticated;
grant select, insert, update, delete on public.iap_packs, public.pack_offers to service_role;

insert into public.iap_packs (product_id, gems, coins, skus, repeat_gems)
  values ('pack.starter', 100, 5000, '{dice.prism,avatar.pixie}', 60)
  on conflict (product_id) do nothing;

-- What a pack would cost in the shop, in gems, rounded down so that it never
-- claims too much. Null when one of its designs is no longer sold: then there is
-- no price to compare with, and the pack is not offered.
create or replace function public.pack_worth(p_pack public.iap_packs)
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with r as (
    select coalesce((select case when jsonb_typeof(value->'gems'->'exchangeRate') = 'number'
                                  and (value->'gems'->>'exchangeRate')::numeric >= 1
                                 then (value->'gems'->>'exchangeRate')::numeric::int end
                       from app_config where key = 'default'), 10) as rate
  ), i as (
    select count(c.sku) as sold,
           coalesce(sum(case when c.currency = 'gems' then c.price else c.price / r.rate end), 0) as gems
      from r, unnest((p_pack).skus) s left join catalog c on c.sku = s and c.active
  )
  select case when i.sold = cardinality((p_pack).skus)
              then ((p_pack).gems + (p_pack).coins / r.rate + i.gems)::int end
    from r, i
$$;

create or replace function public.my_packs()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'productId', p.product_id,
           'gems', p.gems,
           'coins', p.coins,
           'worth', public.pack_worth(p),
           'items', (select coalesce(jsonb_agg(jsonb_build_object('sku', c.sku, 'price', c.price, 'currency', c.currency) order by s.ord), '[]'::jsonb)
                       from unnest(p.skus) with ordinality s(sku, ord) join catalog c on c.sku = s.sku),
           'shown', coalesce(o.shown, 0),
           'lastShownAt', o.last_shown_at) order by p.created_at, p.product_id), '[]'::jsonb)
    from iap_packs p
    left join pack_offers o on o.product_id = p.product_id and o.user_id = auth.uid()
   where auth.uid() is not null
     and (p.active or auth.uid() = any (p.test_users))
     and public.pack_worth(p) is not null
     and not (p.once and exists (select 1 from iap_purchases b
                                  where b.user_id = auth.uid() and b.product_id = p.product_id and b.fulfillment_verified))
     and not exists (select 1 from entitlements e where e.user_id = auth.uid() and e.sku = any (p.skus))
$$;

create or replace function public.pack_event(p_product text, p_event text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into pack_offers as o (user_id, product_id, shown, tapped, last_shown_at)
  select auth.uid(), p.product_id, (p_event = 'shown')::int, (p_event = 'tapped')::int,
         case when p_event = 'shown' then now() end
    from iap_packs p
   where p.product_id = p_product and p_event in ('shown', 'tapped') and auth.uid() is not null
  on conflict (user_id, product_id) do update
     set shown = o.shown + excluded.shown,
         tapped = o.tapped + excluded.tapped,
         last_shown_at = coalesce(excluded.last_shown_at, o.last_shown_at)
$$;

create or replace function public.fulfill_pack(p_user uuid, p_product text, p_provider text, p_txn text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pack    iap_packs%rowtype;
  receipt iap_purchases%rowtype;
  item    catalog%rowtype;
  v_sku   text;
  v_gems  int;
  v_coins int;
  v_held  text[] := '{}';
  v_again boolean;
begin
  if p_user is null or p_provider is null or p_provider not in ('appstore', 'play')
     or coalesce(length(p_txn), 0) not between 1 and 512 then
    raise exception 'Invalid purchase';
  end if;
  select * into pack from iap_packs where product_id = p_product;
  if not found then raise exception 'Unknown pack %', p_product; end if;

  -- The lock and the ledger key fulfill_iap (0078) uses: one payment is settled
  -- once, whichever of the two is asked.
  perform pg_advisory_xact_lock(hashtextextended('rc:' || p_txn, 0));
  select * into receipt from iap_purchases
    where provider = p_provider and provider_txn_id = p_txn for update;
  if found and (receipt.user_id <> p_user or receipt.product_id <> p_product) then
    raise exception 'Purchase ownership conflict';
  end if;
  if receipt.fulfillment_verified then
    select coalesce(sum(delta), 0) into v_coins from wallet_txns where ext_id = 'rc:' || p_txn;
    return jsonb_build_object('delivered', true, 'gems', receipt.gems, 'coins', v_coins);
  end if;
  -- The ledgers answer a repeated key with "already done". Without a finished
  -- receipt that credit belongs to something else.
  if exists (select 1 from gem_txns where ext_id = 'rc:' || p_txn)
     or exists (select 1 from wallet_txns where ext_id = 'rc:' || p_txn) then
    raise exception 'Purchase ledger conflict';
  end if;

  -- One at a time per player and pack, so that two payments arriving together
  -- cannot both be the first.
  perform pg_advisory_xact_lock(hashtextextended('pack:' || p_user || ':' || p_product, 0));
  v_again := pack.once and exists (select 1 from iap_purchases
    where user_id = p_user and product_id = p_product and fulfillment_verified);
  if v_again then
    pack.gems := pack.repeat_gems;
    pack.coins := 0;
    pack.skus := '{}';
  end if;

  v_gems := pack.gems;
  v_coins := pack.coins;
  foreach v_sku in array pack.skus loop
    insert into entitlements (user_id, sku, source) values (p_user, v_sku, 'iap')
      on conflict (user_id, sku) do nothing;
    if not found then
      v_held := v_held || v_sku;
      select * into item from catalog where sku = v_sku;
      if item.currency = 'gems' then v_gems := v_gems + item.price;
      elsif item.currency = 'coins' then v_coins := v_coins + item.price;
      end if;
    end if;
  end loop;

  if v_gems > 0 and gem_apply(p_user, v_gems, 'iap', 'rc:' || p_txn) is null then
    raise exception 'Purchase credit failed';
  end if;
  if v_coins > 0 and wallet_apply(p_user, v_coins, 'iap', null::uuid, 'purchased', 'rc:' || p_txn) is null then
    raise exception 'Purchase credit failed';
  end if;

  if receipt.id is null then
    insert into iap_purchases (user_id, product_id, gems, provider, provider_txn_id, status, credited_at, fulfillment_verified)
      values (p_user, p_product, v_gems, p_provider, p_txn, 'credited', now(), true);
  else
    update iap_purchases set status = 'credited', gems = v_gems, credited_at = now(), fulfillment_verified = true
     where id = receipt.id;
  end if;

  if v_again or cardinality(v_held) > 0 then
    insert into iap_review_events (event_id, event_type, payload)
      values ('pack:' || p_provider || ':' || p_txn,
              case when v_again then 'PACK_PAID_TWICE' else 'PACK_ITEM_ALREADY_OWNED' end,
              jsonb_build_object('user', p_user, 'product', p_product, 'skus', v_held))
      on conflict (event_id) do nothing;
  end if;
  return jsonb_build_object('delivered', true, 'gems', v_gems, 'coins', v_coins);
end;
$$;

revoke all on function public.pack_worth(public.iap_packs) from public, anon, authenticated;
grant execute on function public.pack_worth(public.iap_packs) to service_role;
revoke all on function public.fulfill_pack(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.fulfill_pack(uuid, text, text, text) to service_role;
revoke all on function public.my_packs() from public, anon;
grant execute on function public.my_packs() to authenticated;
revoke all on function public.pack_event(text, text) from public, anon;
grant execute on function public.pack_event(text, text) to authenticated;

notify pgrst, 'reload schema';
