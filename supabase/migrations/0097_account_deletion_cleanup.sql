-- 0097: deleting an account deletes what the deletion page says it deletes.
--
-- The deletion page (biszaaltech.com/games/ludo/delete-account) promises "your
-- coin and gem balances, and the transaction history behind them". Gems keep
-- that promise (gem_txns cascades from auth.users), but the coin ledger never
-- did: wallet_txns has had no link to auth.users since 0010, so every deleted
-- account left its history behind. On 12 Dec 2026 production held 161 such rows
-- from 17 deleted accounts. The same gap exists in three tables added later
-- without a user link: spin_log (0086), quick_entries and quick_match_requests
-- (0077, which left out the game link on purpose but never discussed the user
-- one). Production held 7, 66 and 67 orphan rows there.
--
-- Two tables keep a row on purpose, and stay that way with the person removed:
--
--   * feedback (0060) nulls user_id when the account goes, so the bug report
--     stays in the queue. But contact_email stayed too, which is the person.
--     A trigger now blanks it in the same step.
--   * first_game_reward_devices (0094) is deliberately not cascaded, so that
--     deleting an account doesn't make its phone eligible again. The phone
--     stays marked, but its user_id is now nulled instead of left pointing at
--     an account that no longer exists.
--
-- Left alone: players.user_id and games.host_user_id. Match records shared with
-- other players are listed on the deletion page as kept for up to 7 days, and
-- the existing pruning removes them in that window.
--
-- Safe for the write paths: every insert into wallet_txns goes through
-- wallet_apply, which first inserts the wallets row, and wallets already
-- cascades from auth.users. A refund to a deleted account already failed there
-- before this migration, so the new link adds no new failure. spin_log,
-- quick_entries and quick_match_requests are written only for the signed-in
-- caller.
--
-- ROLLBACK: drop the four *_user_fk constraints and the feedback trigger, and
-- restore first_game_reward_devices.user_id to NOT NULL with its old FK-free
-- definition. The deleted orphan rows cannot be restored, and nothing needed
-- them: each belonged to an account that no longer exists.
--
-- APPLYING: this file contains ALTER ... DROP statements, which the Supabase
-- MCP execute_sql tool declines. Apply it with the CLI from a scratch directory
-- holding only this migration, as was done for 0089/0090.

-- 1. Rows already left behind by deleted accounts.
delete from public.wallet_txns w
 where not exists (select 1 from auth.users u where u.id = w.user_id);
delete from public.spin_log s
 where not exists (select 1 from auth.users u where u.id = s.user_id);
delete from public.quick_entries q
 where not exists (select 1 from auth.users u where u.id = q.user_id);
delete from public.quick_match_requests q
 where not exists (select 1 from auth.users u where u.id = q.user_id);

-- 2. From now on these go with the account.
alter table public.wallet_txns
  add constraint wallet_txns_user_fk
  foreign key (user_id) references auth.users (id) on delete cascade;
alter table public.spin_log
  add constraint spin_log_user_fk
  foreign key (user_id) references auth.users (id) on delete cascade;
alter table public.quick_entries
  add constraint quick_entries_user_fk
  foreign key (user_id) references auth.users (id) on delete cascade;
alter table public.quick_match_requests
  add constraint quick_match_requests_user_fk
  foreign key (user_id) references auth.users (id) on delete cascade;

-- A cascade looks rows up by user_id. wallet_txns, spin_log and
-- quick_match_requests already have an index that leads with it.
create index if not exists quick_entries_user_idx on public.quick_entries (user_id);

-- 3. Feedback keeps the report, loses the person.
create or replace function public.feedback_forget_sender()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Fires when the account is deleted and the FK's SET NULL clears user_id.
  new.contact_email := null;
  return new;
end;
$$;

drop trigger if exists feedback_forget_sender on public.feedback;
create trigger feedback_forget_sender
  before update of user_id on public.feedback
  for each row
  when (old.user_id is not null and new.user_id is null)
  execute function public.feedback_forget_sender();

-- Reports already detached from their account lose the address too.
update public.feedback set contact_email = null
 where user_id is null and contact_email is not null;

-- 4. The first-game reward remembers the phone, not the account.
alter table public.first_game_reward_devices alter column user_id drop not null;
update public.first_game_reward_devices d set user_id = null
 where user_id is not null
   and not exists (select 1 from auth.users u where u.id = d.user_id);
alter table public.first_game_reward_devices
  add constraint first_game_reward_devices_user_fk
  foreign key (user_id) references auth.users (id) on delete set null;
