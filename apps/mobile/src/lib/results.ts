/**
 * What the results say, apart from how they look: who stands where and what it paid, and
 * which keys are below. Pure, so it is tested in Node (__tests__/results.test.ts).
 */

import type { Color, GameState } from "@ludo/engine";
import { payoutSplit } from "./economy";
import { eligibleSeats, type Proposal, type RematchVote } from "./rematch";
import { computeStandings, tokensToWin } from "./standings";

export interface ResultRow {
  playerId: string;
  color: Color;
  /** 1 to 4, or null for a player who has no place: still racing, or gone before the end. */
  place: number | null;
  /** Walked out without a place. Somebody who finished first and then left keeps theirs. */
  left: boolean;
  /** Pawns home, and how many it takes. */
  home: number;
  goal: number;
  /** What the game paid or cost them. Null when there is nothing to say: a friendly game, or no place yet. */
  coins: number | null;
}

/** Everybody at the table, the winner first. */
export function resultRows(state: GameState, stake: number): ResultRow[] {
  const placed = new Set(state.finishedOrder ?? []);
  const gone = new Set(state.players.filter((p) => p.hasLeft).map((p) => p.id));
  const shares = payoutSplit(stake, state.players.length);
  const over = state.status === "finished";
  const goal = tokensToWin(state);
  return computeStandings(state).map(({ playerId, color, finished, rank }) => {
    const left = gone.has(playerId) && !placed.has(playerId);
    const place = !left && (over || placed.has(playerId)) ? rank : null;
    const coins = stake > 0 && place !== null ? shares[place - 1] || -stake : null;
    return { playerId, color, place, left, home: finished, goal, coins };
  });
}

/** The white key, or what takes its place. */
export type MainKey =
  /** Others are still racing. */
  | "watch"
  | "rematch"
  /** Somebody asked for a rematch and this player has not answered: two keys. */
  | "vote"
  /** They have answered. Nothing to press until everybody has, or the time is up. */
  | "in"
  | "out"
  | "challenge"
  | "friends"
  | "home";

export interface ResultKeys {
  main: MainKey;
  /** Beside each other below it. */
  more: ("challenge" | "friends" | "home" | "leave")[];
}

interface KeysFor {
  live: boolean;
  /** A new game can be asked for, or simply started. */
  rematch: boolean;
  /** Somebody has asked. */
  asked: boolean;
  /** This player's own answer. */
  answer: RematchVote | undefined;
  /** The winner can send a challenge; everybody else plays with friends. */
  challenge: boolean;
  friends: boolean;
}

export function resultKeys({ live, rematch, asked, answer, challenge, friends }: KeysFor): ResultKeys {
  if (live) return { main: "watch", more: ["leave"] };
  const share = challenge ? "challenge" : friends ? "friends" : null;
  if (rematch) {
    const main = !asked ? "rematch" : answer === "yes" ? "in" : answer === "no" ? "out" : "vote";
    return { main, more: share ? [share, "home"] : ["home"] };
  }
  return share ? { main: share, more: ["home"] } : { main: "home", more: [] };
}

/** On each face while there is a vote: their answer, or that there is none yet. Players who left have no say. */
export function answers(state: GameState, proposal: Proposal | null): Record<string, RematchVote | "open"> {
  if (!proposal) return {};
  return Object.fromEntries(eligibleSeats(state).map((seat) => [seat.playerId, proposal.votes[seat.userId] ?? "open"]));
}

/**
 * What can be collected right now, in this order: the first game's spin, today's chest, any
 * other spin that is owed. One at most, so the strip stays one strip.
 */
export function collectNow({ firstSpinOwed, bonusClaimable, spinReady }: { firstSpinOwed: boolean; bonusClaimable: boolean; spinReady: boolean }): "spin" | "bonus" | null {
  if (firstSpinOwed) return "spin";
  if (bonusClaimable) return "bonus";
  return spinReady ? "spin" : null;
}
