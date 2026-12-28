-- WRITES TO PRODUCTION: pays coins and gems. Needs the owner's OK each time.
--
-- Give players a gift with a note (0104). The app shows the note as a letter
-- the next time they are on Home. Every word they see is written here.
--
--   key        names this gift. Reuse it only to repeat a call that failed: the
--              same key never pays the same player twice.
--   title      up to 60 characters.
--   message    up to 200. One language: it is shown as written, not translated.
--              Past about 120, the smallest phones have to scroll to Collect.
--   signature  up to 40, or null for none.
--   coins/gems up to 100,000 / 10,000. Either may be 0, not both.
--
-- `sent` is false for a player who already had this gift.

select p.id, public.gift_send(
  p.id,
  'CHANGE_ME',            -- key, e.g. 'thanks_2027_01' (lower case, digits, _)
  'CHANGE ME',            -- title
  'CHANGE ME',            -- message
  null,                   -- signature
  0,                      -- coins
  0                       -- gems
) as result
from unnest(array[
  '00000000-0000-0000-0000-000000000000'
]::uuid[]) as p(id);
