/**
 * Pot maths. The 4-player pot used to read half its real value everywhere but
 * the quick-match sheet, so these pin the seat-count scaling.
 */

import { describe, it, expect } from "vitest";
import { canAfford, dailyBonusLadder, nextDailyBonus, payoutSplit, potFor, utcDay, tomorrowsBonus, eventBanner, weekendEventBanner } from "../src/lib/economy";

const economy = { dailyBonusBase: 50, streakStep: 25, streakMaxDay: 7 };
const ladderEconomy = { ...economy, gemDay: 7, gemAmount: 5 };

describe("nextDailyBonus", () => {
  it("pays the base on a fresh streak", () => {
    expect(nextDailyBonus(0, economy)).toBe(50);
  });

  it("adds a step per banked day", () => {
    expect(nextDailyBonus(3, economy)).toBe(125);
  });

  it("caps at the streak ceiling", () => {
    expect(nextDailyBonus(6, economy)).toBe(200);
    expect(nextDailyBonus(40, economy)).toBe(200);
  });
});

describe("potFor", () => {
  it("pays every seat's entry in a 1v1", () => {
    expect(potFor(100, 2)).toBe(200);
  });

  it("pays every seat's entry at a 4-player table", () => {
    expect(potFor(100, 4)).toBe(400);
  });

  it("is zero for a friendly game", () => {
    expect(potFor(0, 4)).toBe(0);
  });

  it("is zero when the seat count is not yet known", () => {
    expect(potFor(100, 0)).toBe(0);
  });
});

describe("canAfford", () => {
  it("clears an entry the balance covers exactly", () => {
    expect(canAfford(100, 100)).toBe(true);
  });

  it("blocks an entry the balance falls short of", () => {
    expect(canAfford(99, 100)).toBe(false);
  });

  it("treats an unread balance as unaffordable", () => {
    expect(canAfford(null, 100)).toBe(false);
  });

  it("always clears a friendly game, even unread", () => {
    expect(canAfford(null, 0)).toBe(true);
  });
});

describe("payoutSplit", () => {
  it("pays the exact figures the design calls for at the base tier", () => {
    // 4 players staking 100 => 400 pot.
    expect(payoutSplit(100, 4)).toEqual([250, 100, 50]);
    // 3 players staking 100 => 300 pot.
    expect(payoutSplit(100, 3)).toEqual([200, 100]);
    // Heads-up stays winner-take-all — there is no podium to share.
    expect(payoutSplit(100, 2)).toEqual([200]);
  });

  it("always distributes the whole pot, at every stake tier", () => {
    // Nothing may evaporate: the shares are what the seats paid in.
    for (const stake of [100, 1000, 10000]) {
      for (const seats of [2, 3, 4]) {
        const shares = payoutSplit(stake, seats);
        const paid = shares.reduce((a, b) => a + b, 0);
        expect(paid).toBe(potFor(stake, seats));
      }
    }
  });

  it("keeps places strictly descending, so finishing higher always pays more", () => {
    for (const seats of [3, 4]) {
      const shares = payoutSplit(1000, seats);
      for (let i = 1; i < shares.length; i++) {
        expect(shares[i]!).toBeLessThan(shares[i - 1]!);
      }
      expect(shares[shares.length - 1]!).toBeGreaterThan(0);
    }
  });

  it("leaves the last place unpaid — someone has to lose their entry", () => {
    // Paying every seat would make a staked match risk-free and meaningless.
    expect(payoutSplit(100, 4).length).toBe(3);
    expect(payoutSplit(100, 3).length).toBe(2);
  });

  it("never pays out on a friendly (unstaked) game", () => {
    expect(payoutSplit(0, 4)).toEqual([]);
  });

  it("a winner still beats their own entry fee at every table size", () => {
    for (const seats of [2, 3, 4]) {
      expect(payoutSplit(100, seats)[0]!).toBeGreaterThan(100);
    }
  });
});

describe("dailyBonusLadder", () => {
  it("has one row per streak day", () => {
    expect(dailyBonusLadder(ladderEconomy)).toHaveLength(7);
  });

  it("walks the coin curve the server pays", () => {
    // Server: base + step * (streak - 1), economy.ts opDailyBonus.
    expect(dailyBonusLadder(ladderEconomy).map((d) => d.coins)).toEqual([50, 75, 100, 125, 150, 175, 200]);
  });

  it("agrees with nextDailyBonus, which counts BANKED days", () => {
    // The off-by-one that would otherwise make the calendar and the chest tile
    // quote different numbers for the same claim.
    const ladder = dailyBonusLadder(ladderEconomy);
    for (let banked = 0; banked < economy.streakMaxDay; banked++) {
      expect(ladder[banked]!.coins).toBe(nextDailyBonus(banked, economy));
    }
  });

  it("pays gems on the finale and nowhere else", () => {
    const ladder = dailyBonusLadder(ladderEconomy);
    expect(ladder.filter((d) => d.gems > 0).map((d) => d.day)).toEqual([7]);
    expect(ladder[6]!.gems).toBe(5);
  });

  it("moves the gem day with config", () => {
    const ladder = dailyBonusLadder({ ...ladderEconomy, gemDay: 3, gemAmount: 2 });
    expect(ladder.filter((d) => d.gems > 0).map((d) => d.day)).toEqual([3]);
  });
});

describe("utcDay", () => {
  it("formats as YYYY-MM-DD in UTC, matching the server key", () => {
    expect(utcDay(new Date("2026-08-09T23:59:59.000Z"))).toBe("2026-08-09");
  });

  it("rolls at UTC midnight, not local midnight", () => {
    expect(utcDay(new Date("2026-08-10T00:00:00.000Z"))).toBe("2026-08-10");
  });
});

describe("tomorrowsBonus", () => {
  const eco = { dailyBonusBase: 50, streakStep: 25, streakMaxDay: 7, gemDay: 7, gemAmount: 5 };
  const ladder = dailyBonusLadder(eco);

  it("promises nothing while today's bonus is unclaimed (the streak may have broken)", () => {
    expect(tomorrowsBonus({ streakDay: 3, bonusClaimable: true }, eco, true)).toEqual({ kind: "waiting" });
  });

  it("is the next rung of the ladder once today's is claimed", () => {
    for (let streak = 1; streak <= 5; streak++) {
      const t = tomorrowsBonus({ streakDay: streak, bonusClaimable: false }, eco, true);
      expect(t).toMatchObject({ kind: "tomorrow", day: streak + 1, coins: ladder[streak]!.coins, gems: 0, streak });
    }
  });

  it("pays the finale's gems only on arriving at day 7, and only with gems on", () => {
    expect(tomorrowsBonus({ streakDay: 6, bonusClaimable: false }, eco, true)).toMatchObject({ day: 7, coins: 200, gems: 5 });
    expect(tomorrowsBonus({ streakDay: 6, bonusClaimable: false }, eco, false)).toMatchObject({ day: 7, gems: 0 });
    // Already at the clamp: 200 again, no gems (0057).
    expect(tomorrowsBonus({ streakDay: 7, bonusClaimable: false }, eco, true)).toMatchObject({ day: 7, coins: 200, gems: 0 });
  });
});

describe("eventBanner (Double Daily Bonus weekend)", () => {
  const ev = (over: Partial<{ inWindow: boolean; active: boolean; doubledToday: boolean; lastDay: boolean }> = {}) => ({
    inWindow: true, active: true, doubledToday: false, lastDay: false, ...over,
  });

  it("shows nothing outside the window, or with no event read", () => {
    expect(eventBanner(null, true)).toBeNull();
    expect(eventBanner(ev({ inWindow: false }), true)).toBeNull();
  });

  it("invites the 2x claim while it is waiting and the budget lasts", () => {
    expect(eventBanner(ev(), true)).toBe("claim");
  });

  it("after a doubled claim: tomorrow on day one, thanks on the last day", () => {
    expect(eventBanner(ev({ doubledToday: true }), false)).toBe("tomorrow");
    expect(eventBanner(ev({ doubledToday: true, lastDay: true }), false)).toBe("thanks");
  });

  it("once the budget is spent, points at the spin instead of promising 2x", () => {
    expect(eventBanner(ev({ active: false }), true)).toBe("spin");
    expect(eventBanner(ev(), false)).toBe("spin");
  });
});

describe("weekendEventBanner (weekend streak + Friends Weekend, 0098)", () => {
  const streak = (over: Partial<{ inWindow: boolean; active: boolean; paid: boolean; onTrack: boolean; lastDay: boolean }> = {}) => ({
    inWindow: true, active: true, paid: false, onTrack: true, lastDay: false, ...over,
  });
  const friends = (over: Partial<{ inWindow: boolean; active: boolean; paidToday: boolean; lastDay: boolean }> = {}) => ({
    inWindow: true, active: true, paidToday: false, lastDay: false, ...over,
  });

  it("shows nothing with no event read, or outside the window", () => {
    expect(weekendEventBanner(null, null, true)).toBeNull();
    expect(weekendEventBanner(streak({ inWindow: false }), friends({ inWindow: false }), true)).toBeNull();
  });

  it("a waiting chest that moves the streak along leads, and says when it finishes it", () => {
    expect(weekendEventBanner(streak(), friends(), true)).toBe("streakClaim");
    expect(weekendEventBanner(streak({ lastDay: true }), friends(), true)).toBe("streakFinish");
  });

  it("then a friend game not yet played today", () => {
    expect(weekendEventBanner(streak(), friends(), false)).toBe("friendsPlay");
    expect(weekendEventBanner(null, friends(), true)).toBe("friendsPlay");
  });

  it("off track (Saturday missed) never promises the streak", () => {
    expect(weekendEventBanner(streak({ onTrack: false, lastDay: true }), null, true)).toBeNull();
    expect(weekendEventBanner(streak({ onTrack: false, lastDay: true }), friends(), true)).toBe("friendsPlay");
  });

  it("after the day's actions: streak done, then tomorrow's reminders", () => {
    expect(weekendEventBanner(streak({ paid: true, lastDay: true }), friends({ paidToday: true, lastDay: true }), false)).toBe("streakDone");
    expect(weekendEventBanner(streak(), friends({ paidToday: true }), false)).toBe("streakTomorrow");
    expect(weekendEventBanner(null, friends({ paidToday: true }), false)).toBe("friendsTomorrow");
    expect(weekendEventBanner(null, friends({ paidToday: true, lastDay: true }), false)).toBeNull();
  });

  it("a spent budget promises nothing", () => {
    expect(weekendEventBanner(streak({ active: false }), friends({ active: false }), true)).toBeNull();
  });
});
