/**
 * Whether the die celebrates the number it just landed on. Pure, so the rule is
 * testable in Node; SixCue.tsx draws it.
 */

import type { GameState } from "@ludo/engine";

export interface SixCue {
  /** The die pops and a gold ring runs out from it. */
  show: boolean;
  /** The chime. Only for the player's own six: six chimes a minute from
   *  three opponents would wear it out before it ever meant anything. */
  sound: boolean;
}

const NONE: SixCue = { show: false, sound: false };

export function sixCue(
  value: number,
  state: GameState,
  seat: {
    rollerId: string;
    /** This phone's player. Undefined on a shared phone, where every six is somebody's own. */
    meId: string | undefined;
    /** The die is standing in for a turn already lost to three sixes. */
    busted?: boolean;
  },
): SixCue {
  if (value !== 6) return NONE;
  const mine = seat.meId === undefined || seat.meId === seat.rollerId;
  // Every seat rolls at once in Frenzy, and a six is only a bonus roll there.
  if (state.frenzy) return mine ? { show: true, sound: true } : NONE;
  // The third six in a row loses the turn. Online the number arrives before
  // the state does, so the streak so far is what gives it away; locally the
  // state has already moved on and the caller says so.
  const third = state.phase === "awaiting-roll" && state.consecutiveSixes >= 2 && state.rules.threeSixesForfeit;
  if (seat.busted || third) return NONE;
  return { show: true, sound: mine };
}
