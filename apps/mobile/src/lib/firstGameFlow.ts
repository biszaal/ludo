/**
 * The instant first game: pure rules (wiring: HomeScreen, GameScreen, App).
 *
 * Who gets it is decided by the welcome intro's own rule (lib/firstGame.ts):
 * the intro "show" decision is the only gate, so regulars and reinstalls of
 * played accounts never see this. When the server switch
 * (config event.firstGameReward.enabled) is on, that decision starts a game
 * against the computer, offline and with no stake, instead of opening the
 * intro. Skip is always on the board and goes to the lobby.
 *
 * Stages, kept on the phone (profileStore.firstGameStage):
 *   none     -> nothing started
 *   playing  -> the first game was started for this player
 *   reward   -> a game has been finished; the reward and name steps are owed
 *   done     -> finished for good; never again
 */

export type FirstGameStage = "none" | "playing" | "reward" | "done";

/** The intro decision turned into an action. */
export function introAction(
  decision: "show" | "wait" | "never",
  rewardEnabled: boolean,
): "intro" | "autoStart" | "wait" | "never" {
  if (decision !== "show") return decision;
  return rewardEnabled ? "autoStart" : "intro";
}

/**
 * The stage after Home looks at the finished-game count. A game that ended
 * moves "playing" to "reward"; a skip (Home with no game finished) retires it,
 * so Skip never leaves a reward owed for a game that was not played.
 */
export function stageOnHome(stage: FirstGameStage, gamesPlayed: number, atGame: boolean): FirstGameStage {
  if (stage !== "playing" || atGame) return stage;
  return gamesPlayed > 0 ? "reward" : "done";
}

/**
 * Should the name screen stay out of the way? While the instant first game is
 * on offer or under way, the name is asked after the reward, not before the
 * game. Returns true while it must wait.
 */
export function nameWaitsForFirstGame(rewardEnabled: boolean, introSeen: boolean, stage: FirstGameStage): boolean {
  if (stage === "playing" || stage === "reward") return true;
  return rewardEnabled && !introSeen && stage === "none";
}
