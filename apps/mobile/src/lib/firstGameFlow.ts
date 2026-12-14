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
 *   owed     -> that game was left unfinished without Skip (the menu, or the
 *               app was closed and the game lost: local games aren't saved);
 *               the next finished game of any kind still earns the reward
 *   reward   -> a game has been finished; the reward and name steps are owed
 *   done     -> finished for good; never again. Skip sets this directly.
 *
 * The server still decides whether anything is paid (0094: account age, once
 * per account and phone), so an owed reward that comes too late just pays
 * nothing and the stage moves to done.
 */

export type FirstGameStage = "none" | "playing" | "owed" | "reward" | "done";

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
 * moves "playing" or "owed" to "reward". Home with nothing finished while still
 * "playing" means the game was left some way other than Skip (Skip retires the
 * stage itself), so the reward stays owed rather than lost.
 */
export function stageOnHome(stage: FirstGameStage, gamesPlayed: number, atGame: boolean): FirstGameStage {
  if ((stage !== "playing" && stage !== "owed") || atGame) return stage;
  if (gamesPlayed > 0) return "reward";
  return "owed";
}

/**
 * What the board should promise, if anything: the welcome gift's amounts while
 * a game that would earn it is being played. Null when there is nothing to say.
 */
export function firstGameHint(
  stage: FirstGameStage,
  reward: { enabled: boolean; coins: number; gems: number },
  gameActive: boolean,
): { coins: number; gems: number } | null {
  if (!gameActive || !reward.enabled) return null;
  if (stage !== "playing" && stage !== "owed") return null;
  if (reward.coins <= 0 && reward.gems <= 0) return null;
  return { coins: reward.coins, gems: reward.gems };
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
