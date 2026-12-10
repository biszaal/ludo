/**
 * What the Delete account confirm says, and whether it needs a second tap.
 *
 * A guest's coins, gems and looks live on one anonymous account that nothing
 * can recover once it is deleted, yet on a guest's Account screen the Delete
 * row was the only visible "leave" control and a single confirm was all it
 * took (docs/leave-reason-proposal.md, "Risk worth fixing"). So for a guest:
 *
 *  - the confirm names what they hold, in numbers when the wallet is known;
 *  - it offers "Save my account instead" as its own way out;
 *  - and Delete is asked twice.
 *
 * A saved account is recoverable by signing in again, so it keeps the single
 * confirm it always had.
 *
 * Pure apart from translation, so the rule is pinned in Node.
 */

import { t } from "../i18n";
import { formatExact } from "./format";

export interface DeleteGuardInput {
  isGuest: boolean;
  /** Wallet balance, or null before the first read. */
  coins: number | null;
  gems: number | null;
}

export interface DeleteGuard {
  /** Body of the first confirm. */
  message: string;
  /** Offer "Save my account instead" in the first confirm. */
  offerSave: boolean;
  /** Ask again before deleting. */
  secondConfirm: boolean;
}

export function deleteGuard({ isGuest, coins, gems }: DeleteGuardInput): DeleteGuard {
  if (!isGuest) {
    return { message: t("account.deleteAccountBody"), offerSave: false, secondConfirm: false };
  }
  // Numbers only when both are known: "0 gems" from a wallet that has not
  // loaded would understate exactly what the player is about to lose.
  const known = coins !== null && gems !== null && coins >= 0 && gems >= 0;
  const message = known
    ? t("account.guestDeleteBody", { coins: formatExact(coins), gems: formatExact(gems) })
    : t("account.guestDeleteBodyNoBalance");
  return { message, offerSave: true, secondConfirm: true };
}
