/**
 * The one line under the board. It speaks when there is something for the player to
 * do or to know, and is empty otherwise: whose turn it is shows on the board, in the
 * ring round the avatar and the die beside it.
 *
 * Pure, so what it says is pinned in Node (__tests__/statusLine.test.ts).
 */

import type { GameState } from "@ludo/engine";
import type { StringKey } from "../i18n";

export interface StatusInput {
  finished: boolean;
  /** The player has never rolled, and their die is waiting for them (rollCue.ts). */
  rollCue: boolean;
  /** Frenzy has no turns, so it says its own next step. */
  hint: string | undefined;
  /** What just happened: three sixes, a player home, the winner. */
  news: string | null;
  canAct: boolean;
  phase: GameState["phase"];
  /** How many pawns the player may move. */
  moves: number;
  /** Something that stays true for a while: the bot is playing this seat. */
  note: string | null;
}

export function statusLine(t: (key: StringKey) => string, s: StatusInput): string {
  if (s.finished) return s.news ?? "";
  if (s.rollCue) return t("game.tapDieToRoll");
  if (s.hint !== undefined) return s.hint;
  if (s.news) return s.news;
  if (!s.canAct) return s.note ?? "";
  if (s.phase === "awaiting-roll") return t("game.tapDieToRoll");
  return t(s.moves === 0 ? "game.noMovesPassing" : "game.tapGlowingToken");
}

/** For a screen reader, which can't see the ring: whose turn it is, and then the line. */
export function spokenStatus(message: string, line: string): string {
  if (!line || message.includes(line)) return message;
  return message ? `${message}. ${line}` : line;
}
