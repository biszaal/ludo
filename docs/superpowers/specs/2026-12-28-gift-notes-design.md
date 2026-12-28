# Gift notes: a gift arrives with a letter

Approved by Bishal on 2026-12-28 (option C of 3, picked from a Chrome preview).

## Why

Three players were given 10,000 coins and 1,000 gems on 28 Dec 2026. Nothing in
the game told them: the balance had simply changed.

## What

The next time the player is on Home, an envelope opens, a letter comes out of it,
and the coins and gems appear below. **Collect** closes it and they fly up to the
wallet.

- **Nothing about a gift is in the app.** Title, message, signature and amounts
  all come from the server, so the next gift can say something else without an
  update. The app owns only the Collect button and the "no cash value" line,
  which are translated.
- **The message is shown as written**, in the one language it was typed in.
- **The coins are paid when the gift is sent**, not on Collect. Closing the
  letter any other way loses nothing.

## How

- `gift_notes` (0104) holds one row per gift per player. Players can read their
  own rows and close them with `gift_note_seen`; they can write nothing.
- `gift_send` pays through `wallet_apply` and `gem_apply` with reason `dev_gift`
  and writes the note in one transaction. A key names the gift, and the same key
  never pays the same player twice. Service role only. Use
  `scripts/operations/send-gift.sql`.
- The app reads the table directly on Home and when it comes to the front, at
  most once a minute. No edge function changes.
- The letter waits for anything else Home has open or on its way. The daily
  bonus, the first spin and the referral notice wait for the letter. If the daily
  bonus is already open when the note arrives, the letter follows it.
- The shared pop-up now starts at 1% size instead of zero. From zero, iOS often
  left its scroll-edge blur over the whole letter (6 of 11 launches; 0 of 8 after).
- A note closed on this phone is remembered there, so a lost report can't show it
  twice.

## Limits

Title 60 characters, message 200, signature 40; 100,000 coins and 10,000 gems per
gift, to catch typing slips. Past about 120 characters, a player on the smallest
phones has to scroll to reach Collect.

## Considered

- **A. Simple card**, like the first-game gift: least work, but the message is
  one grey line.
- **B. Open the box**: the biggest moment, but the message is still secondary.
- **C. A letter** (picked): the message is the point, and it can change each time.
- Reading through the game function instead of the table: works the same, but adds
  a server deploy.

## Release order

1. Apply 0104 on its own.
2. Publish the app update (two publishes).
3. Add notes for the three players already paid: rows only, with no second
   payment.

Any order is safe. An app without the table shows nothing, and a note without the
app update waits.
