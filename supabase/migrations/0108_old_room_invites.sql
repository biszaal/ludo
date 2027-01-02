-- 0108: an invite to a friend room goes away by itself.
--
-- room_invites (0005) had one way out: the invited player tapping Join or the
-- cross. Nobody else ever removed a row, so the banner came up on opening the
-- app for rooms that had closed hours or months before. On 2027-01-02 all 53
-- rows in the table pointed at a room that was over, one player held 12 of
-- them, and the oldest was from September.
--
-- An invite now goes when:
--   * its room is no longer waiting for players (started, finished or closed);
--   * the host has been out of the app for ten minutes. Long enough to send the
--     code on WhatsApp, and the host can invite again on coming back;
--   * it is half an hour old. Some phones die before they can say "away", so the
--     host's seat cannot be the only sign that nobody is there.
--
-- The game function takes invites back at once when a room starts or closes.
-- This is the net under it, and it also covers a room the reaper ends (0081).
-- The first run clears the rows that are there today.
--
-- DEPLOY ORDER: none. Every installed version of the app gains from it, because
-- each reads this table when it opens.
--
-- ROLLBACK: select cron.unschedule('clear-old-room-invites');

create or replace function public.clear_old_room_invites()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cleared int;
begin
  delete from room_invites i
   where i.created_at < now() - interval '30 minutes'
      or not exists (
        select 1 from games g
         where g.room_code = i.room_code
           and g.status = 'waiting'
           and not g.is_quick
           and not exists (
             select 1 from players p
              where p.game_id = g.id
                and p.user_id = g.host_user_id
                and not p.is_connected
                and p.away_since < now() - interval '10 minutes'
           )
      );
  get diagnostics cleared = row_count;
  return cleared;
end;
$$;
revoke execute on function public.clear_old_room_invites() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('clear-old-room-invites', '* * * * *',
      $job$select public.clear_old_room_invites()$job$);
  end if;
end $$;
