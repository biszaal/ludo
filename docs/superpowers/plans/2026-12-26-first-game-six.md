# First-game six Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a person's first roll in their first online game, at a quick match where every other seat is a bot, is a six.

**Architecture:** seed that seat's existing dry-turn count (`games.dry_turns`) to the rescue's certainty level when the quick match is dealt. Every die derivation already reads that count, so the six is consistent everywhere, and the first roll resets the count.

**Tech Stack:** Supabase edge function `game` (Deno, TypeScript), deno test.

**Spec:** `docs/superpowers/specs/2026-12-26-first-game-six-design.md`

## Global Constraints

- Server only: edits under `supabase/functions/game/`. No migration, no app change.
- Qualifies only if: `games.is_quick`; every other seat's user is in `game_bots`; and `player_stats.games_played` is 0 or the row is missing. A failed stats read gives no seed.
- The seed equals the smallest n with `dryBoost(n) === 1` (8 today), computed from `dryBoost`, never hard-coded.
- No change to `dryBoost`, `DRY_TURNS_THRESHOLD`, or what counts as a dry turn.

## Review Focus

- **Two humans and one bot:** nobody is seeded. Pinned in Task 1.
- **A quick match with no bots** (two humans): no stats read and no extra write; the existing deal tests keep `gameUpdates[0]` as the deal. Pinned in Task 2.
- **A deal that lost a race** (the row is no longer waiting): the seed write is guarded by `status = 'waiting'`, so it can't touch a live game. Pinned in Task 2 by asserting the guard.
- **The stats read errors:** no seed. Pinned in Task 1 (`gamesPlayed: null`) and Task 2.
- **The first roll is a six, and the roll after it is honest:** `deriveDie` with the seed gives 6, and `nextDryTurns` after that roll removes the seat's count. Pinned in Task 1.

---

### Task 1: who qualifies, and the seed value

**Files:**
- Create: `supabase/functions/game/firstSix.ts`
- Test: `supabase/functions/game/firstSix.test.ts`

**Interfaces:**
- Produces: `export const FIRST_GAME_SIX_SEED: number`
- Produces: `export function firstGameSixSeeds(input: { isQuick: boolean; seats: ReadonlyArray<{ id: string; userId: string }>; botUserIds: ReadonlySet<string>; gamesPlayed: ReadonlyMap<string, number> | null }): DryTurns`. Returns `{ [playerId]: FIRST_GAME_SIX_SEED }` for each qualifying seat, `{}` otherwise. A user missing from `gamesPlayed` counts as 0.

- [ ] **Step 1: Write the failing tests.** The test file sets `DICE_SECRET` before importing, as `dice.test.ts` does.
  - `dryBoost(FIRST_GAME_SIX_SEED) === 1` and `dryBoost(FIRST_GAME_SIX_SEED - 1) < 1`
  - One new human plus 3 bots: `{ p0: FIRST_GAME_SIX_SEED }`
  - The human has `games_played` 1: `{}`
  - No stats row for the human: seeded
  - Two humans plus one bot: `{}`
  - Not a quick match: `{}`
  - `gamesPlayed: null`: `{}`
  - For 200 versions v, `deriveDie(game, v, "p0", FIRST_GAME_SIX_SEED) === 6`
  - `nextDryTurns({ p0: seed, p1: 2 }, "p0", false)` keeps `p1: 2` and drops `p0`
- [ ] **Step 2: Run** `npx --yes deno@2.1.4 test --allow-env --allow-read supabase/functions/game/firstSix.test.ts`. Expected: FAIL (the module is missing).
- [ ] **Step 3: Implement `firstSix.ts`.** Compute the seed by stepping n up from `DRY_TURNS_THRESHOLD` until `dryBoost(n) >= 1`.
- [ ] **Step 4: Run the same command.** Expected: PASS.

### Task 2: seed at the deal

**Files:**
- Modify: `supabase/functions/game/deal.ts` (`startGameNow`)
- Test: `supabase/functions/game/firstSix.test.ts` (a fake client in the style of `gameModes.test.ts`)

**Interfaces:**
- Consumes: `firstGameSixSeeds` and `FIRST_GAME_SIX_SEED` from Task 1.

- [ ] **Step 1: Write the failing tests.**
  - Atomic quick room (`atomic_quick: true`, `game_bots` lists the other user, no stats row): a `games` update `{ dry_turns: { p0: seed } }` guarded by `.eq("status", "waiting")` is recorded **before** the `deal_quick_room` rpc.
  - Non-atomic quick room with the same seats: the deal update itself carries `dry_turns: { p0: seed }`.
  - A quick room with no bots: no `player_stats` read, and `gameUpdates[0]` is the deal (no `dry_turns` key).
  - The stats read returns an error: no `dry_turns` written.
- [ ] **Step 2: Run** the Task 1 command. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** In `startGameNow`, after `botIds`: when `game.is_quick` and some seat is a bot, read `player_stats` (`user_id, games_played`) for the non-bot user ids, build the map (`null` on error), and call `firstGameSixSeeds`. If the result is non-empty:
  - RPC path: write it first with `.eq("id", gameId).eq("status", "waiting")`.
  - Plain path: add `dry_turns` to the deal update.
  - Log `[deal.firstSix] seeded <n> seat(s)`.
- [ ] **Step 4: Run** the Task 1 command, then `npm run test:edge` and `npm run typecheck:edge`. Expected: all pass, clean.
- [ ] **Step 5: Commit** the spec, plan, `firstSix.ts`, its test, and `deal.ts`.
