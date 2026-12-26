# First-game six: a guaranteed six on a new player's first roll

Approved by Bishal on 2026-12-26 (option 1 of 3).

## Why

The first 20 `online_exits` rows (24–26 Dec 2026) included 10 new players at
quick-match tables where every other seat was a bot. Three of them rolled once,
got no six, and left within seconds. With every pawn in the yard, a roll that
isn't a six does nothing and the turn passes. All four new players who stayed
past their first few rolls did roll a six. The existing dry-turn rescue
(a guaranteed six after 8 dead turns) comes far too late for a player who leaves
after one.

## What

A person in their **first online game**, at a **quick match where every other
seat is a bot**, gets a six on their **first roll**. After that the game is
normal.

- **First online game:** `player_stats.games_played` is 0, or there is no
  stats row. If the stats read fails, nobody qualifies: fail closed.
- **Every other seat is a bot:** each other seat's user is in `game_bots`,
  which includes the hidden bots.
- **Quick match only:** `games.is_quick`. Friend rooms never qualify.

## How (the approved approach)

Reuse the dry-turn rescue rather than adding new dice code. When a quick match
is dealt (`startGameNow` in `deal.ts`), set `games.dry_turns[playerId]` for a
qualifying seat to the smallest count at which `dryBoost` is 1, which is 8
today. Their first roll is then a six through `deriveDie`, and the roll that
produces it resets the count to 0 (`dryTurnsPatch` / `nextDryTurns`).

This keeps the die consistent everywhere it is derived: the roll, the move,
the timeout and tick stand-in, the bots' autopilot and the predictive peek all
read `dry_turns`. It also keeps the rescue's fairness argument: the guarantee
lands only at a moment with no legal move (all pawns in the yard at the start).

`deal_quick_room` (0077) never writes `dry_turns`. So the seed is written to
the row just before dealing, guarded by `status = 'waiting'`, and for the
non-RPC path it rides in the deal update itself.

## Approaches considered

1. **Guaranteed first-roll six by seeding the rescue count.** Chosen. It fixes
   the case observed, is server-only and reaches every app version.
2. **A 72% first roll, certain by the second (seed 7).** Feels less arranged,
   but about 1 in 4 players still hit the dead roll that lost those three.
3. **Option 1 plus a quicker rescue for the whole first game.** A bigger change
   to the odds. Wait for more data first.

A new "first six" flag passed to `deriveDie` was ruled out. It touches every
derivation site, and a missed one shows the player a die that isn't the one
rolled.

## Fairness

- Only at tables with no other human, so no person is disadvantaged.
- Not bought: it is never tied to ads, IAP or coins ([[monetization fairness]]).
- Not farmable for anything of value: it happens once per account, in a game
  against bots.

## Non-goals

- Offline vs-AI games (their dice are rolled in the app, which needs an app update).
- Changing the rescue curve or its trigger.
- Telling the player.

## Shipping

- Server only: one `game` function deploy. No migration, no OTA.
- **Measure:** in `online_exits`, first-online rows at bots-only tables should
  show `got_six` and fewer exits with "one roll that wasn't a six".

## Left to the builder

- Where the pure "who qualifies" helper lives, and its name.
- Logging a line when a seed is given.
