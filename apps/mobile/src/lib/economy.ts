/**
 * Coin maths shared by every surface that quotes a number at the player. The
 * server is the authority (settleIfFinished in the edge function); these
 * mirror it so the pre-match sheet, the in-game pot pill and the results
 * screen can't drift apart — they did, and 4-player pots read half their
 * real value everywhere but the quick-match sheet.
 */

/**
 * What the winner collects: every seat's entry, bot seats included (the house
 * funds those). Mirrors `stake * next.players.length` in the edge function —
 * pass the engine's player array length, not the lobby's, since that's what
 * the server settles against once seats are filled or vacated.
 */
export function potFor(stake: number, seatCount: number): number {
  if (stake <= 0 || seatCount <= 0) return 0;
  return stake * seatCount;
}

/**
 * How the pot divides by finishing place, longest-first (index 0 = winner).
 *
 * DISPLAY ONLY. The money is moved by payoutSplit in
 * supabase/functions/game/finish.ts; this mirrors it so the setup sheet and the
 * results screen can show what each place is worth. Keep the weights in step —
 * __tests__/economy.test.ts pins the exact figures for every stake tier.
 *
 *   2 seats  winner takes all
 *   3 seats  200 / 100 of a 300 pot
 *   4 seats  250 / 100 / 50 of a 400 pot
 */
const PLACE_WEIGHTS: Record<number, number[]> = {
  2: [1],
  3: [2, 1],
  4: [5, 2, 1],
};

export function payoutSplit(stake: number, seatCount: number): number[] {
  if (stake <= 0 || seatCount <= 0) return [];
  const pot = potFor(stake, seatCount);
  const weights = PLACE_WEIGHTS[seatCount] ?? [1];
  const total = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map((w) => Math.floor((pot * w) / total));
  shares[0] = (shares[0] ?? 0) + (pot - shares.reduce((a, b) => a + b, 0));
  return shares;
}

/** Whether a known balance covers an entry fee. An unread balance can't. */
export function canAfford(balance: number | null, stake: number): boolean {
  if (stake <= 0) return true;
  return balance !== null && balance >= stake;
}

/**
 * What the next daily-bonus claim is worth: base + step per banked streak day,
 * capped at the streak ceiling. Mirrors the server's grant so every surface
 * that quotes it (GetCoinsSheet, the Home chest tile) shows the same number.
 */
export function nextDailyBonus(
  streakDay: number,
  economy: { dailyBonusBase: number; streakStep: number; streakMaxDay: number },
): number {
  return economy.dailyBonusBase + economy.streakStep * Math.min(streakDay, economy.streakMaxDay - 1);
}

export interface BonusDay {
  /** 1-based day in the streak, matching the server's `streak` value. */
  day: number;
  coins: number;
  /** Gems paid on this day; 0 on every day but the streak finale. */
  gems: number;
}

/**
 * The whole streak ladder, one row per day — what the calendar draws.
 *
 * Note the off-by-one against nextDailyBonus: that helper takes BANKED days
 * (what you've already claimed) while the server pays on the INCREMENTED streak
 * (`base + step * (streak - 1)`, economy.ts opDailyBonus). Day N here is the
 * server's `streak = N`, so the two agree — nextDailyBonus(k) === ladder[k].coins.
 *
 * Gems land only on the final day: they are the premium currency and the streak
 * payoff, and spreading them thinner would undercut the smallest gem pack. The
 * day and amount are remote-config so they can be tuned without a release.
 */
export function dailyBonusLadder(economy: {
  dailyBonusBase: number;
  streakStep: number;
  streakMaxDay: number;
  gemDay: number;
  gemAmount: number;
}): BonusDay[] {
  const days: BonusDay[] = [];
  for (let day = 1; day <= economy.streakMaxDay; day++) {
    days.push({
      day,
      coins: economy.dailyBonusBase + economy.streakStep * (day - 1),
      gems: day === economy.gemDay ? economy.gemAmount : 0,
    });
  }
  return days;
}

/**
 * What the results screen can promise about tomorrow's daily bonus.
 *
 * Only a bonus already claimed TODAY makes tomorrow certain: the banked streak
 * is today's, so tomorrow's claim (if it comes tomorrow) is the next rung,
 * clamped at the ladder's top like the server's `least(prev + 1, max)`. Its
 * gems follow the server's finale rule (0057): paid only when the streak
 * ARRIVES at gemDay, never while it sits there, and only with gems on.
 *
 * While today's bonus is still unclaimed the client cannot tell whether the
 * streak survived (it never sees last_bonus_on), so there is no amount to
 * promise: "waiting" just points the player at today's.
 */
export type TomorrowBonus =
  | { kind: "tomorrow"; day: number; coins: number; gems: number; streak: number; maxDay: number }
  | { kind: "waiting" };

export function tomorrowsBonus(
  wallet: { streakDay: number; bonusClaimable: boolean },
  economy: { dailyBonusBase: number; streakStep: number; streakMaxDay: number; gemDay: number; gemAmount: number },
  gemsEnabled: boolean,
): TomorrowBonus {
  if (wallet.bonusClaimable) return { kind: "waiting" };
  const streak = Math.max(1, Math.min(wallet.streakDay, economy.streakMaxDay));
  const day = Math.min(streak + 1, economy.streakMaxDay);
  const coins = economy.dailyBonusBase + economy.streakStep * (day - 1);
  const gems = gemsEnabled && day === economy.gemDay && streak !== economy.gemDay ? economy.gemAmount : 0;
  return { kind: "tomorrow", day, coins, gems, streak, maxDay: economy.streakMaxDay };
}

/** The current UTC calendar day as YYYY-MM-DD. Matches the server's utcDay(),
 *  which is what `bonusClaimable` and the claim's idempotency key turn on. */
export function utcDay(at: Date = new Date()): string {
  return at.toISOString().slice(0, 10);
}

/** Which line the Home event banner shows, or null: the Double Daily Bonus
 *  weekend's (0091) or one of the weekend events' (0098). */
export type EventBanner =
  | "claim" | "tomorrow" | "thanks" | "spin"
  | "streakClaim" | "streakFinish" | "streakTomorrow" | "streakDone"
  | "friendsPlay" | "friendsTomorrow";

export function eventBanner(
  event: { inWindow: boolean; active: boolean; doubledToday: boolean; lastDay: boolean } | null,
  bonusClaimable: boolean,
): EventBanner | null {
  if (!event || !event.inWindow) return null;
  if (event.doubledToday) return event.lastDay ? "thanks" : "tomorrow";
  // Unclaimed while the budget lasts: the 2x is waiting.
  if (bonusClaimable && event.active) return "claim";
  // Budget spent, or claimed today without the extra: point at the spin.
  return "spin";
}

/** The weekend events' status as the banner needs it (0098). */
export interface WeekendStreakView { inWindow: boolean; active: boolean; paid: boolean; onTrack: boolean; lastDay: boolean }
export interface FriendsWeekendView { inWindow: boolean; active: boolean; paidToday: boolean; lastDay: boolean }

/**
 * Which weekend-event line Home shows (0098), or null. One strip, so one line:
 * whatever the player can act on now comes first. A chest that moves the
 * streak along is one tap, so it leads; then a friend game not yet played
 * today; then what is already won. Everything comes from the server's read of
 * the events (window, budget, this player's claims), never the phone's clock.
 */
export function weekendEventBanner(
  streak: WeekendStreakView | null,
  friends: FriendsWeekendView | null,
  bonusClaimable: boolean,
): EventBanner | null {
  const s = streak?.inWindow ? streak : null;
  const f = friends?.inWindow ? friends : null;
  if (s && s.active && !s.paid && s.onTrack && bonusClaimable) return s.lastDay ? "streakFinish" : "streakClaim";
  if (f && f.active && !f.paidToday) return "friendsPlay";
  if (s && s.paid) return "streakDone";
  // Today's chest claimed on the first day: tomorrow's claim completes it.
  if (s && s.active && s.onTrack && !s.lastDay && !bonusClaimable) return "streakTomorrow";
  if (f && f.paidToday && !f.lastDay) return "friendsTomorrow";
  return null;
}
