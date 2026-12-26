/**
 * First-game six: a person's first roll in their first online game, at a quick
 * match where every other seat is a bot, is a six.
 *
 * WHY. The first online_exits rows (24–26 Dec 2026) had ten new players at
 * all-bot quick matches. Three rolled once, got no six, and were gone within
 * seconds: with every pawn in the yard, that roll does nothing and the turn
 * passes. The dry-turn rescue (lib.ts, a guaranteed six after eight dead
 * turns) comes far too late for someone who leaves after one.
 *
 * HOW. No new dice code. The deal seeds this seat's dry-turn count
 * (games.dry_turns) to the level at which the rescue is certain, so
 * `deriveDie` gives a six. The roll that produces it resets the count
 * (nextDryTurns: a six is never a dry turn), and the rest of the game is
 * ordinary. Every place the die is derived (roll, move, timeout, tick,
 * autopilot, peek) already reads that count, so all of them agree on the six.
 * A separate flag would have to be threaded through each of them, and the one
 * that was missed would show a die that isn't the one rolled.
 *
 * FAIRNESS. Only where no other person sits, so no human can lose by it; never
 * tied to coins, ads or purchases; once per account, against bots. It also
 * keeps the rescue's own argument: the guarantee lands at a moment with no
 * legal move (every pawn in the yard), so there is nothing to plan around.
 */

import { DRY_TURNS_THRESHOLD, dryBoost, type DryTurns } from "./lib.ts";

/** The smallest dry-turn count at which the rescue makes a six certain (8 today). */
export const FIRST_GAME_SIX_SEED: number = (() => {
  let n = DRY_TURNS_THRESHOLD;
  while (dryBoost(n) < 1) n++;
  return n;
})();

export interface FirstSixInput {
  /** games.is_quick: friend rooms never qualify. */
  isQuick: boolean;
  /** Every seat at the table. */
  seats: ReadonlyArray<{ id: string; userId: string }>;
  /** game_bots for this table, hidden bots included. */
  botUserIds: ReadonlySet<string>;
  /** player_stats.games_played by user. A user missing from it has played 0.
   *  null means the read failed, and then nobody qualifies. */
  gamesPlayed: ReadonlyMap<string, number> | null;
}

/** The dry-turn seeds to write at the deal: `{ [playerId]: FIRST_GAME_SIX_SEED }`
 *  for the one seat that qualifies, or `{}`. */
export function firstGameSixSeeds(input: FirstSixInput): DryTurns {
  if (!input.isQuick || input.gamesPlayed === null) return {};
  const humans = input.seats.filter((s) => !input.botUserIds.has(s.userId));
  if (humans.length !== 1) return {};
  const [human] = humans;
  if ((input.gamesPlayed.get(human!.userId) ?? 0) > 0) return {};
  return { [human!.id]: FIRST_GAME_SIX_SEED };
}
