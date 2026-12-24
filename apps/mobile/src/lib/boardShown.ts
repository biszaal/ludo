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
 * Report the board for `gameId` unless it was already reported this session.
 * Returns true when it sent. The set lives for the app session: a cold start
 * back into the same game reports again, which the server ignores (it keeps
 * the first stamp).
 */
export function reportBoardShown(gameId: string, send: (gameId: string) => void): boolean {
  if (reported.has(gameId)) return false;
  reported.add(gameId);
  send(gameId);
  return true;
}

/** Tests only. */
export function resetBoardShownForTests(): void {
  reported.clear();
}
