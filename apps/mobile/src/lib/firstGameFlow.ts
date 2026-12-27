/**
 * The welcome gift for a first game: pure rules (wiring: HomeScreen,
 * GameScreen, useWelcomeIntro).
 *
 * Who gets it is decided by the welcome intro's own rule (lib/firstGame.ts):
 * the intro "show" decision is the only gate, so regulars and reinstalls of
 * played accounts never see this. A new player always meets the intro first,
 * where the online games lead. When the server switch
 * (config event.firstGameReward.enabled) is on, leaving the intro by any route
 * (a game pick, Skip, or "I have a code") puts the gift on offer, and the
 * first game they finish, online or offline, earns it.
 *
 * Stages, kept on the phone (profileStore.firstGameStage):
 *   none     -> nothing on offer
 *   playing  -> the gift was put on offer as the intro closed
 *   owed     -> back on Home with nothing finished yet (a game left early, or
 *               none started); the next finished game of any kind earns it
 *   reward   -> a game has been finished; the reward and name steps are owed
 *   done     -> settled for good; never again.
 *
 * The claim is sent the moment that game finishes (lib/feedback.ts through
 * lib/firstGameClaim.ts), on the results screen, because a new player who
 * closes the app there never sees Home. What was paid is kept on the phone
 * (profileStore.firstGamePayout) and shown when Home is next reached. Home
 * still claims a reward it finds owed with no answer kept (the call failed, or
 * the game finished before this rule shipped).
 *
 * The server still decides whether anything is paid (0094: account age, once
 * per account and phone), so an owed reward that comes too late just pays
 * nothing and the stage moves to done.
 */

export type FirstGameStage = "none" | "playing" | "owed" | "reward" | "done";

/**
 * The stage once the welcome intro closes. Every way out of the intro counts:
 * a player who skips it and starts from PLAY is still new, and still owed.
 */
export function stageAfterIntro(stage: FirstGameStage, rewardEnabled: boolean): FirstGameStage {
  return rewardEnabled && stage === "none" ? "playing" : stage;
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
 * Is the player in a game or on the way into one (stageOnHome's `atGame`)?
 *
 * Two of the ways in start on Home itself: an online search, and the box where
 * a friend's room code goes. Counting either as "back on Home" would open the
 * name screen over it, and a code typed there became the player's name.
 */
export function headedForGame(now: { atHome: boolean; connecting: boolean; enteringCode: boolean }): boolean {
  return !now.atHome || now.connecting || now.enteringCode;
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
 * Should the name screen stay out of the way? While the welcome gift is
 * on offer or under way, the name is asked after the reward, not before the
 * game. Returns true while it must wait.
 *
 * It also waits until the switch has been read (`settingsRead`, true once this
 * launch's read has ended, well or badly). Before that `rewardEnabled` is only
 * the built-in "off", and on a slow connection the name screen opened on it and
 * was pulled away for the intro when the real answer arrived.
 */
export function nameWaitsForFirstGame(
  rewardEnabled: boolean,
  introSeen: boolean,
  stage: FirstGameStage,
  settingsRead: boolean,
): boolean {
  if (stage === "playing" || stage === "reward") return true;
  return (rewardEnabled || !settingsRead) && !introSeen && stage === "none";
}

/**
 * Should the claim be sent now? As soon as a game is finished while the gift
 * is on offer, and for a reward Home found owed whose answer is not on the
 * phone yet. Sending twice cannot pay twice (the server pays once per account
 * and phone), but it would show a refusal over a payment.
 */
export function claimDue(stage: FirstGameStage, gamesPlayed: number, answerKept: boolean): boolean {
  if (stage === "playing" || stage === "owed") return gamesPlayed > 0;
  return stage === "reward" && !answerKept;
}

export interface FirstGamePayout {
  coins: number;
  gems: number;
}

/**
 * Where the server's answer leaves the phone: a payment keeps its amounts for
 * the reward screen; a refusal (or a phone with no ID to send) settles it.
 */
export function afterClaim(
  res: { granted: boolean; coins: number; gems: number } | null,
): { stage: FirstGameStage; payout: FirstGamePayout | null } {
  if (res?.granted) return { stage: "reward", payout: { coins: res.coins, gems: res.gems } };
  return { stage: "done", payout: null };
}
