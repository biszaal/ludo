-- 0103: New Year Friends Weekend, 2-3 Jan 2027 (UTC days).
--
-- The Christmas Friends Weekend (0098) again with new dates: 50 coins for a
-- player's first finished game with a friend on each UTC day, at most 100 per
-- player, 2,000 in total. Same rules and same functions, so this only moves the
-- event's window in app_config.default.event.friendsWeekend. Spending is
-- counted by the days inside the window, so Christmas coins don't use up these
-- budgets.
--
-- Window: 2 Jan 00:00 UTC to 4 Jan 00:00 UTC (5:45 AM in Nepal on both days).
--
-- Seeded DISABLED. Christmas left the event enabled and silent only because its
-- window had closed, so moving the window without this would switch it on.
-- The weekend streak is not part of this event: its window stays closed.
--
-- Switch on only after the app update with the New Year wording is out; older
-- app code calls it "Christmas weekend":
--   update public.app_config
--      set value = jsonb_set(value, '{event,friendsWeekend,enabled}', 'true')
--    where key = 'default';
--
-- Coins have no cash value and can't be cashed out.
--
-- ROLLBACK: the same statement with 'false' (instant).

-- Skipped once the New Year window is in place, so a second run can't switch
-- off an event that is already live.
update public.app_config
   set value = jsonb_set(value, '{event}', coalesce(value->'event', '{}'::jsonb) || jsonb_build_object(
     'friendsWeekend', jsonb_build_object(
       'enabled', false,
       'startUtc', '2027-01-02T00:00:00Z',
       'endUtc', '2027-01-04T00:00:00Z',
       'coinsPerDay', 50,
       'perPlayerCap', 100,
       'coinCap', 2000)))
 where key = 'default'
   and (value->'event'->'friendsWeekend'->>'startUtc') is distinct from '2027-01-02T00:00:00Z';
