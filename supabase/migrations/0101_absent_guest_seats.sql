-- 0101: a guest who closed the app stops holding a seat in a waiting friend room.
--
-- Closing the app only ever told the server "away" (players.is_connected). The
-- Leave button is the one thing that frees a seat, so somebody who swiped the
-- app away stayed in the lobby until the room itself expired after two hours
-- (0081): the host saw four players when there were three, and with every seat
-- taken a friend holding the code could not get in.
--
-- The app cannot tell the server which it was. Being closed and being put aside
-- to answer a message look the same from inside, and the second is what people
-- do in a room whose code came over WhatsApp. So the seat is held for a grace of
-- two minutes from the moment the app went away, then freed. A player who comes
-- back later than that is seated again by the app, without typing the code.
--
-- Only guests, only while the room is waiting:
--   * the host's seat is the room, and 0081 already ends a room nobody starts;
--   * quick match has its own cleanup, which also refunds the entry (0077);
--   * a game in progress has the turn clock and the missed-turn rule.
-- No coins ride on this: a friend room debits when it starts.
--
-- DEPLOY ORDER: the game function first, then the app update, then this.
-- room.ts opJoin now marks a returning player's seat as back. Without it,
-- somebody who reopened the app and typed the code again is still marked away
-- and could lose the seat while sitting in the lobby. An app without the update
-- shows "no longer available" instead of taking the seat again by itself.
--
-- ROLLBACK: select cron.unschedule('free-absent-guest-seats');
-- The column, trigger and function can stay; nothing else uses them.

-- When the seat last went from here to away. Null while the player is here.
-- Clients read it like the rest of the row and cannot write it: their update
-- grant is is_connected and missed_turns only (0100).
alter table public.players add column if not exists away_since timestamptz;

create or replace function public.players_away_since()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.is_connected then
    new.away_since := null;
  else
    -- An iPhone reports going away twice (inactive, then background), and every
    -- missed turn writes false again. The first one is when they left.
    new.away_since := coalesce(old.away_since, now());
  end if;
  return new;
end;
$$;
revoke execute on function public.players_away_since() from public, anon, authenticated;

drop trigger if exists players_away_since on public.players;
create trigger players_away_since
  before update of is_connected on public.players
  for each row execute function public.players_away_since();

create or replace function public.free_absent_guest_seats()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  freed int;
begin
  delete from players p
   using games g
   where g.id = p.game_id
     and g.status = 'waiting'
     and not g.is_quick
     and p.user_id is distinct from g.host_user_id
     and not p.is_bot
     and not p.is_connected
     and p.away_since < now() - interval '2 minutes'
     -- "Away" and "back" are separate requests and can land in the wrong order,
     -- which leaves a player who is right there marked away. Their app still
     -- checks in once a minute (0017), and says so when it goes to the
     -- background, so a recent check-in outranks the mark.
     and not exists (
       select 1 from user_presence u
        where u.user_id = p.user_id
          and u.status = 'online'
          and u.last_seen_at > now() - interval '90 seconds'
     );
  get diagnostics freed = row_count;
  return freed;
end;
$$;
revoke execute on function public.free_absent_guest_seats() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('free-absent-guest-seats', '* * * * *',
      $job$select public.free_absent_guest_seats()$job$);
  end if;
end $$;
