/**
 * The game server's messages, in the player's language.
 *
 * The server answers in English and doesn't know what language the app is in, so the
 * English text is the key here, as it is for the canned chat lines (lib/chatPhrases). A
 * message that isn't listed is shown as it came: unread is better than hidden.
 *
 * __tests__/serverText.test.ts reads the server's code and fails when a message is
 * neither here nor in NOT_FOR_PLAYERS, so a new one can't be forgotten.
 */

import { t, useLocale, type StringKey } from "../i18n";

/** A Map, not an object, which would also answer to "constructor". */
const KEYS = new Map<string, StringKey>([
  // Rooms
  ["That code isn't open. Check it and try again.", "server.codeNotOpen"],
  ["That room code isn't valid.", "server.codeNotOpen"],
  ["That isn't a valid room.", "server.roomClosed"],
  ["That room is no longer open.", "server.roomClosed"],
  ["Couldn't open a room just now. Try again.", "server.roomFailed"],
  ["Could not seat host.", "server.roomFailed"],
  ["Could not join.", "common.somethingWentWrong"],
  ["Reopen this room before playing for coins.", "server.reopenRoom"],
  ["Only the host can start.", "server.hostOnly"],
  ["Need at least 2 players.", "lobby.needTwoPlayers"],
  ["Bots can only fill a friendly room. Coin games need real players.", "lobby.botsFriendlyOnly"],
  ["Game already started.", "server.alreadyStarted"],
  ["Could not start the game.", "server.startFailed"],
  ["The room changed. Try starting again.", "server.startFailed"],
  ["The seats changed. Try again.", "server.startFailed"],
  ["The seats changed. Try starting again.", "server.startFailed"],
  ["That entry isn't available.", "coins.notAvailable"],
  ["That mode isn't available.", "coins.notAvailable"],
  ["Update the app to join this Blitz room.", "server.updateApp"],

  // Quick match
  ["Update the app to start quick match safely.", "server.updateApp"],
  ["Could not find an opponent. Try again.", "server.noOpponent"],
  ["That search has ended.", "server.searchEnded"],
  ["That search has ended. Start a new search.", "server.searchEnded"],
  ["Finish or cancel your previous match before searching again.", "server.finishPrevious"],

  // In a game
  ["Game not found.", "error.gameGone"],
  ["Game is not active.", "error.gameGone"],
  ["You are not in this game.", "server.notInGame"],
  ["You're not in that room.", "server.notInGame"],
  ["You've left this game.", "server.notInGame"],
  ["Not your turn.", "game.notYourTurn"],
  ["Illegal move.", "game.illegalMove"],
  ["You already rolled.", "server.alreadyRolled"],
  ["Roll first.", "game.yourTurnRoll"],
  ["You still have a move.", "game.chooseToken"],
  ["Couldn't save that move — reconnecting.", "server.moveNotSaved"],
  ["The game is still in progress.", "server.stillPlaying"],
  ["Not enough players for a rematch.", "game.rematchNotEnough"],
  ["Message didn't send. Try again.", "chat.sendFailed"],
  ["That isn't a valid message.", "chat.sendFailed"],
  ["Couldn't send that. Try again in a moment.", "chat.sendFailed"],
  ["Couldn't block that player. Try again.", "common.somethingWentWrong"],

  // Coins, gems and the shop
  ["Not enough coins.", "server.notEnoughCoins"],
  ["Not enough coins for this match.", "server.notEnoughCoins"],
  ["A player does not have enough coins for this pot.", "server.playerShort"],
  ["Not enough gems.", "server.notEnoughGems"],
  ["Exchange isn't available.", "gems.exchangeFailed"],
  ["Exchange failed.", "gems.exchangeFailed"],
  ["Purchases aren't available yet.", "gems.purchaseUnavailable"],
  ["Could not start the purchase.", "noads.purchaseFailed"],
  ["Could not complete the purchase.", "noads.purchaseFailed"],
  ["Unknown product.", "server.itemGone"],
  ["That item isn't available.", "server.itemGone"],
  ["You already own that.", "server.alreadyOwned"],
  ["Could not claim the bonus. Try again.", "common.somethingWentWrong"],
  ["Could not spin. Try again.", "spin.error"],
  ["No more ads left for today — come back tomorrow.", "coins.capReached"],
  ["Nothing to award here.", "coins.notAvailable"],
  ["Could not start the reward.", "coins.notAvailable"],

  // Friends
  ["No player with that code.", "server.noPlayerCode"],
  ["No player with that username.", "server.noPlayerName"],
  ["You can't add this player.", "server.cantAdd"],
  ["That isn't a valid player.", "server.cantAdd"],
  ["That isn't a player we know.", "server.cantAdd"],
  ["Could not send that request.", "friends.requestFailed"],
  ["You can't invite this player.", "server.cantInvite"],
  ["You can only invite friends.", "server.cantInvite"],
  ["Could not send that invite.", "common.somethingWentWrong"],
  ["Could not create your friend code. Try again.", "common.somethingWentWrong"],
  ["Could not load invites.", "common.somethingWentWrong"],
  ["You've sent a lot of requests. Try again in an hour.", "server.requestsHour"],
  ["You've sent a lot of invites. Give it a minute.", "account.tooManyTries"],
  ["Too many lookups. Try again later.", "account.tooManyTries"],
  ["Too many requests. Try again in a minute.", "account.tooManyTries"],
  ["You're doing that too fast. Give it a minute.", "account.tooManyTries"],

  // Account and feedback
  ["Not authenticated.", "common.signInFailed"],
  ["Something went wrong. Try again.", "common.somethingWentWrong"],
  // The client library's own words, when a refusal carries no message.
  ["Edge Function returned a non-2xx status code", "common.somethingWentWrong"],
  ["Could not delete your account. Please try again.", "account.deleteFailed"],
  ["Write a little about what happened first.", "feedback.needText"],
  ["That email doesn't look right. Leave it blank to send anyway.", "server.badEmail"],
]);

const EXCHANGE_MIN = /^Exchange at least (\d+) gems\.$/;

export function serverText(message: string): string {
  // English shows the server's own words, which can be newer than this build.
  if (useLocale.getState().locale === "en") return message;
  const min = EXCHANGE_MIN.exec(message);
  if (min) return t("server.exchangeMin", { n: min[1]! });
  const key = KEYS.get(message);
  return key ? t(key) : message;
}

export function isKnownServerText(message: string): boolean {
  return KEYS.has(message) || EXCHANGE_MIN.test(message);
}
