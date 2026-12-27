/**
 * The first-roll cue: a ring pulsing out of the die and a louder "Tap the die
 * to roll", for a player who has never rolled a die on this phone (wiring:
 * OnlineGameScreen, GameView, RollCue).
 *
 * Why: online_exits (0099), 24–26 Dec 2026. A third of new players at their
 * first online bot table never rolled once. Two of the three were looking at
 * their own turn with the board up for 10–18 s, then left; the only prompt was
 * a small grey line under the turn message and a die rocking 6°.
 *
 * The flag (profileStore.firstRollDone) is set by the first tap on a rollable
 * die and never cleared, so the cue runs until that tap and never again.
 */

import type { FirstGameStage } from "./firstGameFlow";

/**
 * The flag for a profile stored before it existed. Anyone past the intro with
 * no first game in progress has played before. A new player reached mid-intro
 * (a store install reloads into the newest OTA there) or still before their
 * first finished game ("playing", "owed") keeps the cue.
 */
export function firstRollDoneOnUpdate(p: { introSeen?: boolean; firstGameStage?: FirstGameStage }): boolean {
  if (p.introSeen !== true) return false;
  return p.firstGameStage !== "playing" && p.firstGameStage !== "owed";
}

/** Cue the die now? Only while it is the local player's to roll. */
export function rollCueFor(firstRollDone: boolean, rollable: boolean): boolean {
  return !firstRollDone && rollable;
}
