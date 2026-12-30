/**
 * What the wallet says about a streak that was broken.
 *
 * The stored streak only changes on a claim. So a player who claimed three
 * days, missed the fourth and came back on the fifth was still told "3 days",
 * saw day 4 and its 125 coins, and dropped to day 1 and 50 coins only on
 * pressing Claim. The wallet now says 0 as soon as a day has been missed.
 *
 *   npm run test:edge
 */

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { opWalletState } from "./economy.ts";
import { utcDay, type SupabaseClient } from "./lib.ts";
import { liveStreak } from "./wallet.ts";

const ME = "aaaaaaaa-0000-0000-0000-000000000001";
const daysAgo = (n: number) => utcDay(new Date(Date.now() - n * 86_400_000));

/** What the app is told, for a wallet last claimed on `last_bonus_on`. */
async function told(last_bonus_on: string | null, streak_day: number) {
  const client = {
    rpc: (name: string) =>
      Promise.resolve({
        data: name === "wallet_read"
          ? [{ balance: 500, purchased_balance: 0, gems: 0, last_bonus_on, streak_day, last_pity_at: null }]
          : null,
        error: null,
      }),
  } as unknown as SupabaseClient;
  const { streakDay, bonusClaimable } = await (await opWalletState(client, ME)).json();
  return { streakDay, bonusClaimable };
}

Deno.test("three days claimed, one missed: back on day 5 the wallet starts over", async () => {
  assertEquals(await told(daysAgo(2), 3), { streakDay: 0, bonusClaimable: true });
});

Deno.test("claimed yesterday: the streak is alive and today is waiting", async () => {
  assertEquals(await told(daysAgo(1), 3), { streakDay: 3, bonusClaimable: true });
});

Deno.test("claimed today: the streak stands and nothing is waiting", async () => {
  assertEquals(await told(daysAgo(0), 3), { streakDay: 3, bonusClaimable: false });
});

Deno.test("a full week, then a missed day, starts over too", async () => {
  assertEquals(await told(daysAgo(1), 7), { streakDay: 7, bonusClaimable: true });
  assertEquals(await told(daysAgo(40), 7), { streakDay: 0, bonusClaimable: true });
});

Deno.test("never claimed", async () => {
  assertEquals(await told(null, 0), { streakDay: 0, bonusClaimable: true });
});

Deno.test("yesterday is the calendar's, over the ends of months and years", () => {
  assertEquals(liveStreak({ last_bonus_on: "2026-12-31", streak_day: 4 }, "2027-01-01"), 4);
  assertEquals(liveStreak({ last_bonus_on: "2026-12-30", streak_day: 4 }, "2027-01-01"), 0);
  assertEquals(liveStreak({ last_bonus_on: "2028-02-29", streak_day: 2 }, "2028-03-01"), 2);
});
