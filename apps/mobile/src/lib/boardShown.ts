/**
 * Tell the server, once per online game, that its board is on screen.
 *
 * Sent as an ordinary presence update ("I'm here", api.setConnected), which
 * the 0099 trigger stamps as the seat's board_seen_at while the game is
 * active. With the away marks every app already sends, that separates a
 * player who closed the app during the search (never saw the board) from one
 * who saw it and left: 16-23 Dec, 23 of 26 new accounts left their first
 * online game and nothing could tell those apart. No user data is added:
 * the presence update is the one the app sends on every return to the
 * foreground.
 */

const reported = new Set<string>();

/**
 * Is the app in front of the player? Only "background" and "inactive" say no:
 * "unknown" (a state some platforms report before the first change) counts as
 * in front, so the report is not lost on a launch straight into a game.
 */
export function isForeground(appState: string | null | undefined): boolean {
  return appState !== "background" && appState !== "inactive";
}

/**
 * Report the board for `gameId` unless it was already reported this session.
 * Returns true when it sent. The set lives for the app session: a cold start
 * back into the same game reports again, which the server ignores (it keeps
 * the first stamp).
 *
 * `foreground` is false when the board came up behind another app: Android
 * keeps JS running in the background, so a match found while the player was
 * away still renders the board. Reporting then would stamp a board nobody saw
 * and mark an absent player present (24 Dec: one of the first two exit rows
 * left at 2 s and was stamped at 27 s). So nothing is sent and the game is not
 * marked reported. Nothing needs re-sending either: coming back to the app
 * sends the same presence update (App.tsx, setAway(false)), and the trigger
 * stamps the board at that moment, when it is really seen.
 */
export function reportBoardShown(
  gameId: string,
  foreground: boolean,
  send: (gameId: string) => void,
): boolean {
  if (!foreground) return false;
  if (reported.has(gameId)) return false;
  reported.add(gameId);
  send(gameId);
  return true;
}

/** Tests only. */
export function resetBoardShownForTests(): void {
  reported.clear();
}
