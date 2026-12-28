-- 0104: a gift with a note.
--
-- On 28 Dec 2026 three players were given coins and gems and saw nothing in the
-- game: the balance had simply changed. A gift now leaves a note, which the app
-- shows as a letter the next time the player is on Home.
--
-- Everything the player reads comes from the row: title, message, signature and
-- amounts. The next gift needs new words, not a new app.
--
-- TO SEND ONE: scripts/operations/send-gift.sql, which calls gift_send. It pays
-- through the two ledgers with reason 'dev_gift' and writes the note in the same
-- transaction. `gift_key` names the gift: the same key never pays the same
-- player twice, so a call that timed out is safe to repeat.
--
-- The coins are the player's from that moment. Closing the note only records
-- that it was read. A phone without the app update shows no note, and shows it
-- after updating.
--
-- No existing table or function is changed.
--
-- ROLLBACK: nothing to switch off; with no unread rows the app shows nothing.
-- `update public.gift_notes set seen_at = now() where seen_at is null` hides
-- every note still waiting.

create table if not exists public.gift_notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  gift_key   text not null check (gift_key ~ '^[a-z0-9_]{3,60}$'),
  -- The longest letter these allow was checked on an iPhone SE: it scrolls.
  title      text not null check (char_length(btrim(title)) > 0 and char_length(title) <= 60),
  message    text not null check (char_length(btrim(message)) > 0 and char_length(message) <= 200),
  signature  text check (char_length(btrim(signature)) > 0 and char_length(signature) <= 40),
  -- Upper limits are for typing slips: ten times the largest gift so far.
  coins      int not null default 0 check (coins between 0 and 100000),
  gems       int not null default 0 check (gems between 0 and 10000),
  created_at timestamptz not null default now(),
  seen_at    timestamptz,
  unique (user_id, gift_key),
  check (coins > 0 or gems > 0)
);

-- A new table starts closed (0100). Players read their own and write nothing.
alter table public.gift_notes enable row level security;
drop policy if exists "gift_notes: self read" on public.gift_notes;
create policy "gift_notes: self read"
  on public.gift_notes for select to authenticated using (user_id = auth.uid());
grant select on public.gift_notes to authenticated;

-- Pay a gift and leave its note. Returns whether this call paid, and the
-- balances after it.
create or replace function public.gift_send(
  p_user uuid, p_key text, p_title text, p_message text, p_signature text, p_coins int, p_gems int
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  note uuid;
begin
  -- The unique key decides who pays: a second call, even a simultaneous one,
  -- waits here and then finds the note taken.
  insert into public.gift_notes (user_id, gift_key, title, message, signature, coins, gems)
    values (p_user, p_key, btrim(p_title), btrim(p_message), nullif(btrim(p_signature), ''), p_coins, p_gems)
    on conflict (user_id, gift_key) do nothing
    returning id into note;

  if note is not null then
    if p_coins > 0 and public.wallet_apply(p_user, p_coins, 'dev_gift', null::uuid, 'earned',
                                           'dev_gift:' || p_key || ':coins:' || p_user) is null then
      raise exception 'gift_send: coins not credited to %', p_user;
    end if;
    if p_gems > 0 and public.gem_apply(p_user, p_gems, 'dev_gift',
                                       'dev_gift:' || p_key || ':gems:' || p_user) is null then
      raise exception 'gift_send: gems not credited to %', p_user;
    end if;
  end if;

  return (select jsonb_build_object('sent', note is not null, 'coins', w.balance, 'gems', w.gems)
            from public.wallets w where w.user_id = p_user);
end;
$$;
revoke all on function public.gift_send(uuid, text, text, text, text, int, int) from public, anon, authenticated;
grant execute on function public.gift_send(uuid, text, text, text, text, int, int) to service_role;

-- The player closed the note.
create or replace function public.gift_note_seen(p_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.gift_notes set seen_at = now()
   where id = p_id and user_id = auth.uid() and seen_at is null;
$$;
revoke all on function public.gift_note_seen(uuid) from public, anon;
grant execute on function public.gift_note_seen(uuid) to authenticated;

notify pgrst, 'reload schema';
