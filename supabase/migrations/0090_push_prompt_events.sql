-- 0090: three product events for the notification ask (growth plan a3).
--
-- Only 3 real players have push tokens, and nothing records how often the soft
-- "Want a reminder?" sheet is shown or what players choose, so opt-in can't be
-- measured. The app now records push_prompt_shown / push_prompt_allowed /
-- push_prompt_declined through record_product_event, which (0079) only stores
-- anything for players who opted in to product analytics.
--
-- The event-name list is a CHECK constraint, so it is replaced with the same
-- list plus the three new names. An app that sends them before this is applied
-- gets a check violation, which its sink already swallows.
--
-- ROLLBACK: delete the three event names' rows, then restore 0079's list.

alter table public.product_events drop constraint product_events_event_name_check;
alter table public.product_events add constraint product_events_event_name_check check (
  event_name in (
    'session_started', 'match_started', 'match_completed', 'matchmaking_cancelled', 'reconnect',
    'invite_shared', 'invite_joined', 'purchase_delivered', 'rewarded_ad_delivered',
    'push_prompt_shown', 'push_prompt_allowed', 'push_prompt_declined'
  )
);
