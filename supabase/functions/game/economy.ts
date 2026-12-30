/**
 * Coins, gems, rewarded ads, the shop, and the region-resolved remote config.
 *
 * All balances live in `wallets`, mutated ONLY through the wallet_apply /
 * gem_apply RPCs (atomic, overdraw-guarded, ledgered). Sources: winning a pot,
 * the daily bonus, rewarded ads (SSV-verified only), and a once-a-day pity
 * grant at zero. 0010's unlimited floor top-up is gone — it made coins
 * impossible to run out of, so nothing was worth earning.
 */

// @deno-types="../_shared/engine/index.d.ts"
import type { GameState } from "../_shared/engine/index.js";
import {
  deepMerge,
  json,
  LIMITS,
  QUICK_STAKE,
  rateLimited,
  rateOk,
  safeError,
  serverConfig,
  utcDay,
  type Json,
  type SupabaseClient,
} from "./lib.ts";
import { gemApply, liveStreak, pityReady, readWallet, walletApply } from "./wallet.ts";

/** Gem products. Fallback only — gems.products in server config wins. Kept
 *  minimal on purpose: three places carry these (migration seed, this const,
 *  client DEFAULT_CONFIG) and the config read is preferred everywhere. */
const GEM_PRODUCTS: Record<string, number> = {
  "gems.small": 60,
  "gems.medium": 340,
  "gems.large": 750,
};

/** Daily bonus: base plus a step per consecutive day, capped. */
const DAILY_BONUS_BASE = 50;
const DAILY_STREAK_STEP = 25;
const DAILY_STREAK_MAX = 7;

/** Streak finale also pays gems. Fallbacks; economy.gemDay/gemAmount win. */
const DAILY_GEM_DAY = 7;
const DAILY_GEM_AMOUNT = 5;

/** Amounts per rewarded ad, by placement. Server-owned — the client never says
 *  how much a view is worth, it only says which placement it wants.
 *
 *  The `gems` placement is denominated in GEMS, not coins; ad_rewards.currency
 *  (0027) carries which, and functions/ads-ssv branches the credit on it. */
const REWARD_COINS: Record<string, number> = {
  coins: 100,
  "free-entry": QUICK_STAKE,
  "double-pot": 0, // computed from the game's stake at intent time
  gems: 1, // overridden by gems.adGrant.amount
};
/** Rewarded grants a single account can bank per UTC day, by placement. */
const REWARD_DAILY_CAP: Record<string, number> = {
  coins: 8,
  "free-entry": 5,
  "double-pot": 3,
  gems: 1, // overridden by gems.adGrant.dailyCap
};

/** Which currency a placement pays in. Anything unlisted is coins. */
const REWARD_CURRENCY: Record<string, "coins" | "gems"> = {
  gems: "gems",
};

/** A positive number from a config value, or the fallback. Config is operator
 *  input, not player input, but a typo shouldn't mint or zero out a grant. */
function positiveNumber(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback;
}

/** Ad pacing + economy display config, resolved for the caller's region.
 *
 *  Region comes from the edge network's geo header when present, falling back
 *  to whatever the client claims. That fallback is spoofable — fine here,
 *  since everything this returns is pacing and presentation. Never gate coin
 *  PURCHASES on it; use the store receipt's billing country for that. */
export async function opConfig(
  admin: SupabaseClient,
  userId: string,
  req: Request,
  claimed: string | null,
): Promise<Response> {
  if (!(await rateOk(admin, userId, "config", LIMITS.config))) return rateLimited();
  const geo = req.headers.get("cf-ipcountry") ?? req.headers.get("x-vercel-ip-country");
  const region = (geo && geo !== "XX" ? geo : claimed ?? "").trim().toUpperCase().slice(0, 2);

  const keys = region ? ["default", region] : ["default"];
  const { data } = await admin.from("app_config").select("key, value").in("key", keys);

  const rows = data ?? [];
  const base = (rows.find((r) => r.key === "default")?.value ?? {}) as Json;
  const local = region ? ((rows.find((r) => r.key === region)?.value ?? {}) as Json) : {};
  // Server-only: the reward spin's tables and test-account allowlist (0086).
  // The app gets each wheel from spinState, never from here.
  const { spin: _serverOnly, ...config } = deepMerge(base, local);
  return json({ config, region: region || null });
}

export async function opWalletGet(admin: SupabaseClient, userId: string): Promise<Response> {
  const w = await readWallet(admin, userId);
  return json({ balance: w.balance });
}

/** Everything the wallet UI needs in one round trip. */
export async function opWalletState(admin: SupabaseClient, userId: string): Promise<Response> {
  const [w, doubleDaily, weekendStreak, friendsWeekend] = await Promise.all([
    readWallet(admin, userId),
    doubleDailyStatus(admin, userId),
    eventStatus(admin, "event_weekend_streak_status", userId),
    eventStatus(admin, "event_friends_weekend_status", userId),
  ]);
  const today = utcDay();
  return json({
    balance: w.balance,
    purchasedBalance: w.purchased_balance,
    gems: w.gems,
    streakDay: liveStreak(w, today),
    bonusClaimable: w.last_bonus_on !== today,
    pityAvailable: pityReady(w),
    // Double Daily Bonus weekend (0091). Absent when the read fails, which the
    // app treats as "no event": a banner must never promise 2x the server won't pay.
    ...(doubleDaily ? { doubleDaily } : {}),
    // The weekend events (0098), the same way: absent means no event.
    ...(weekendStreak ? { weekendStreak } : {}),
    ...(friendsWeekend ? { friendsWeekend } : {}),
  });
}

/** The Double Daily Bonus weekend as the banner needs it (0091), or null. */
async function doubleDailyStatus(admin: SupabaseClient, userId: string): Promise<Json | null> {
  const { data, error } = await admin.rpc("event_double_daily_status", { p_user: userId });
  return error || !data || typeof data !== "object" ? null : (data as Json);
}

/** A weekend event's status for this player (0098), sent only while its window
 *  is open. Null when the read fails or the function is missing (a function
 *  deployed ahead of its migration), which the app reads as "no event". */
async function eventStatus(admin: SupabaseClient, fn: string, userId: string): Promise<Json | null> {
  const { data, error } = await admin.rpc(fn, { p_user: userId });
  if (error || !data || typeof data !== "object") return null;
  return (data as Json).inWindow === true ? (data as Json) : null;
}

// --- Gems --------------------------------------------------------------------
//
// Purchases are double-locked: gems.purchasesEnabled is the public flag, and
// while the provider is the stub, gems.allowStubProvider (server-only, never
// seeded true) must ALSO be set — a mistakenly flipped public flag cannot
// mint unpaid gems. A real store receipt later swaps the stub branch for
// verification and credits through the exact same table + rpc.
export async function opGemsBuy(admin: SupabaseClient, userId: string, productId: string): Promise<Response> {
  if (!(await rateOk(admin, userId, "gemsBuy", LIMITS.gemsBuy))) return rateLimited();
  const cfg = await serverConfig(admin);
  const gems = (cfg.gems ?? {}) as Json;
  if (gems.enabled !== true || gems.purchasesEnabled !== true) {
    return json({ error: "Purchases aren't available yet." });
  }
  if (gems.allowStubProvider !== true) {
    return json({ error: "Purchases aren't available yet." });
  }

  const products = Array.isArray(gems.products) ? (gems.products as { id?: string; gems?: number }[]) : [];
  const fromCfg = products.find((p) => p.id === productId)?.gems;
  const amount = typeof fromCfg === "number" && fromCfg > 0 ? fromCfg : GEM_PRODUCTS[productId];
  if (!amount) return json({ error: "Unknown product." });

  const { data: purchase, error } = await admin
    .from("iap_purchases")
    .insert({ user_id: userId, product_id: productId, gems: amount, provider: "stub" })
    .select("id")
    .single();
  if (error || !purchase) return json({ error: "Could not start the purchase." });

  const newGems = await gemApply(admin, userId, amount, "iap-stub", `iap:${purchase.id}`);
  if (newGems === null) return json({ error: "Could not complete the purchase." });

  await admin
    .from("iap_purchases")
    .update({ status: "credited", credited_at: new Date().toISOString() })
    .eq("id", purchase.id);
  return json({ gems: newGems, purchaseId: purchase.id });
}

/** One-way gems→coins at the server's rate. `key` makes a client retry a
 *  no-op — without one, each call is its own exchange. */
export async function opGemsExchange(
  admin: SupabaseClient,
  userId: string,
  gemsWanted: number,
  key: string | null,
): Promise<Response> {
  if (!(await rateOk(admin, userId, "gemsExchange", LIMITS.gemsExchange))) return rateLimited();
  const cfg = await serverConfig(admin);
  const gemsCfg = (cfg.gems ?? {}) as Json;
  if (gemsCfg.enabled !== true) return json({ error: "Exchange isn't available." });

  const rate = typeof gemsCfg.exchangeRate === "number" && gemsCfg.exchangeRate > 0 ? gemsCfg.exchangeRate : 10;
  const min = typeof gemsCfg.exchangeMin === "number" && gemsCfg.exchangeMin > 0 ? gemsCfg.exchangeMin : 10;
  const amount = Math.floor(gemsWanted);
  if (!Number.isFinite(amount) || amount < min) {
    return json({ error: `Exchange at least ${min} gems.` });
  }

  const extId = `gemx:${userId}:${key ?? crypto.randomUUID()}`;
  const { data, error } = await admin.rpc("gems_exchange", {
    p_user: userId,
    p_gems: amount,
    p_rate: rate,
    p_ext_id: extId,
  });
  if (error) {
    return json({ error: error.message.includes("insufficient") ? "Not enough gems." : "Exchange failed." });
  }
  const row = Array.isArray(data) ? data[0] : data;
  return json({ gems: (row?.gems as number | null) ?? 0, balance: (row?.balance as number | null) ?? 0 });
}

/**
 * Once per UTC day, growing with the streak.
 *
 * The claim-the-day and credit-the-coins halves are ONE transaction inside
 * daily_bonus_claim (0033). They used to be a CAS here followed by a separate
 * wallet_apply, which could burn the day and then fail to pay — the player
 * saw a "+50" celebration with an unchanged balance and no way to retry.
 * Anything short of both halves landing now rolls back to neither.
 */
export async function opDailyBonus(admin: SupabaseClient, userId: string): Promise<Response> {
  if (!(await rateOk(admin, userId, "dailyBonus", LIMITS.dailyBonus))) return rateLimited();
  const today = utcDay();

  const { data, error } = await admin.rpc("daily_bonus_claim", {
    p_user: userId,
    p_base: DAILY_BONUS_BASE,
    p_step: DAILY_STREAK_STEP,
    p_max: DAILY_STREAK_MAX,
  });
  // A failed claim must NOT read as "already claimed" — that is what told
  // players with a flaky connection the bonus was gone for the day. Surface the
  // error so the client can offer the button again.
  if (error) return json({ error: "Could not claim the bonus. Try again." });

  const row = (Array.isArray(data) ? data[0] : data) as
    | {
      balance: number;
      streak_day: number;
      claimed: number;
      already: boolean;
      /** The streak BEFORE this claim (0057). Absent on a server whose
       *  migration has not landed yet — see the finale check below. */
      prev_streak_day?: number;
    }
    | null;
  if (!row) return json({ error: "Could not claim the bonus. Try again." });

  const streak = row.streak_day;
  const w = await readWallet(admin, userId);
  if (row.already) {
    return json({
      balance: row.balance,
      gems: w.gems,
      streakDay: streak,
      claimed: 0,
      gemsClaimed: 0,
      bonusClaimable: false,
    });
  }

  // Streak finale also pays gems (0027). Separate ledger, so it keeps its own
  // replay guard: the claim above owns the DAY, and this ext_id owns the GEMS —
  // a retry that lands after the claim but before this still cannot double-pay.
  const cfg = await serverConfig(admin);
  const gemsCfg = (cfg.gems ?? {}) as Json;
  const economyCfg = (cfg.economy ?? {}) as Json;
  const gemDay = positiveNumber(economyCfg.gemDay, DAILY_GEM_DAY);
  const gemAmount = positiveNumber(economyCfg.gemAmount, DAILY_GEM_AMOUNT);

  /**
   * Did this claim ARRIVE at the finale, rather than sit on it?
   *
   * The streak clamps at DAILY_STREAK_MAX instead of climbing, so a player who
   * keeps showing up reads 7 forever — and `streak === gemDay` was therefore
   * true every day, paying the finale's gems again and again against a replay
   * guard keyed per day. Two users collected it nine times before anyone
   * noticed.
   *
   * The run length is not recoverable from the streak once it clamps, so the
   * transition has to come from the database (0057). A server that predates
   * that migration sends nothing, and `undefined !== gemDay` is true — which
   * keeps the old, paying behaviour rather than silently withholding a bonus
   * from players on a half-deployed stack. The per-day ext_id still bounds it
   * to once a day there.
   */
  const arrivedAtFinale = row.prev_streak_day !== gemDay;

  let gems = w.gems;
  let gemsClaimed = 0;
  if (gemsCfg.enabled === true && streak === gemDay && arrivedAtFinale) {
    const next = await gemApply(admin, userId, gemAmount, "daily-bonus", `daily-gems:${userId}:${today}`);
    if (next !== null) {
      gems = next;
      gemsClaimed = gemAmount;
    }
  }

  // Double Daily Bonus weekend (0091): the database decides whether this claim
  // earns the extra (window, budget, once a day) and pays it as its own ledger
  // row. Any failure there costs the player the bonus, never the claim.
  let doubled = 0;
  const extra = await admin.rpc("event_double_daily_grant", { p_user: userId, p_base: row.claimed });
  if (!extra.error && typeof extra.data === "number" && extra.data > 0) doubled = extra.data;

  // Weekend streak (0098): pays once, on the claim that completes every day of
  // the window. Same contract: a failure costs the bonus, never the claim.
  let weekendBonus = 0;
  if (row.claimed > 0) {
    const streakBonus = await admin.rpc("event_weekend_streak_grant", { p_user: userId });
    if (!streakBonus.error && typeof streakBonus.data === "number" && streakBonus.data > 0) weekendBonus = streakBonus.data;
  }

  return json({
    balance: row.balance + doubled + weekendBonus,
    gems,
    streakDay: streak,
    claimed: row.claimed,
    gemsClaimed,
    doubled,
    weekendBonus,
    bonusClaimable: false,
  });
}

export async function opWalletTopup(admin: SupabaseClient, userId: string): Promise<Response> {
  if (!(await rateOk(admin, userId, "walletTopup", LIMITS.walletTopup))) return rateLimited();
  const w = await readWallet(admin, userId);
  if (!pityReady(w)) return json({ balance: w.balance, granted: 0 });

  // CAS on last_pity_at so concurrent calls can't double-grant.
  const stamp = admin.from("wallets").update({ last_pity_at: new Date().toISOString() }).eq("user_id", userId);
  const { data: claimed } = await (w.last_pity_at === null
    ? stamp.is("last_pity_at", null)
    : stamp.eq("last_pity_at", w.last_pity_at)
  ).select("user_id").maybeSingle();
  if (!claimed) return json({ balance: w.balance, granted: 0 });

  const balance = await walletApply(admin, userId, QUICK_STAKE, "pity-topup", null);
  return json({ balance: balance ?? w.balance, granted: QUICK_STAKE });
}

// --- Rewarded ads ------------------------------------------------------------
// Two-phase by design. The client asks for an INTENT (this grants nothing), the
// ad plays, and AdMob's signed server-to-server callback is what actually
// credits coins — see functions/ads-ssv. A client that lies, replays, or skips
// the ad entirely gets nothing, which matters because these coins are staked
// against other players and will later be purchasable with real money.
/** The exact words a player sees when the day's allowance is gone. One const so
 *  the refusal and the sheet's popup cannot say two different things. */
export const CAP_REACHED = "No more ads left for today \u2014 come back tomorrow.";

/**
 * Amount and daily cap for a placement, with the gem placement's operator
 * overrides applied.
 *
 * `disabled` is the gems-tier-off case, which is NOT the same as a zero cap:
 * one means this door does not exist, the other means you have used it up
 * today. The sheet renders those differently — hidden vs greyed.
 *
 * Shared with opAdRewardQuota on purpose. The number the button greys itself
 * out on has to be the same number the grant is refused by; if those two are
 * computed separately they drift, and a lit button over an endpoint that only
 * says no is worse than no button.
 */
async function rewardTerms(
  admin: SupabaseClient,
  placement: string,
): Promise<{ amount: number; cap: number; currency: "coins" | "gems"; disabled: boolean }> {
  const currency = REWARD_CURRENCY[placement] ?? "coins";
  let amount = REWARD_COINS[placement] ?? 0;
  let cap = REWARD_DAILY_CAP[placement] ?? 0;
  if (currency === "gems") {
    const cfg = await serverConfig(admin);
    const gemsCfg = (cfg.gems ?? {}) as Json;
    if (gemsCfg.enabled !== true) return { amount, cap, currency, disabled: true };
    const adGrant = (gemsCfg.adGrant ?? {}) as Json;
    amount = positiveNumber(adGrant.amount, REWARD_COINS[placement]!);
    cap = positiveNumber(adGrant.dailyCap, REWARD_DAILY_CAP[placement]!);
  }
  return { amount, cap, currency, disabled: false };
}

/**
 * Grants BANKED in the trailing 24h.
 *
 * Only `granted` rows count. An intent that was minted and never settled — ad
 * closed early, SSV never landed — must not burn a slot, or backing out of one
 * video silently costs a player the rest of the day's allowance.
 */
async function grantsUsed(admin: SupabaseClient, userId: string, placement: string): Promise<number> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin
    .from("ad_rewards")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("placement", placement)
    .eq("status", "granted")
    .gte("created_at", since);
  return count ?? 0;
}

/**
 * How much of a placement's daily allowance is left. Read-only — mints nothing,
 * and is safe to call on every sheet open.
 *
 * Returns `cap` even when exhausted so the sheet can say "0 of 5 left" instead
 * of just refusing, and so the row's subtitle never has to guess.
 */
export async function opAdRewardQuota(
  admin: SupabaseClient,
  userId: string,
  placement: string,
): Promise<Response> {
  if (!(placement in REWARD_COINS)) return json({ error: "Unknown placement." });
  const terms = await rewardTerms(admin, placement);
  if (terms.disabled) {
    return json({ amount: 0, cap: 0, used: 0, remaining: 0, currency: terms.currency, enabled: false });
  }
  const used = await grantsUsed(admin, userId, placement);
  return json({
    amount: terms.amount,
    cap: terms.cap,
    used,
    remaining: Math.max(0, terms.cap - used),
    currency: terms.currency,
    enabled: true,
  });
}

export async function opAdRewardIntent(
  admin: SupabaseClient,
  userId: string,
  placement: string,
  gameId: string | null,
): Promise<Response> {
  if (!(await rateOk(admin, userId, "adReward", LIMITS.adReward))) return rateLimited();
  if (!(placement in REWARD_COINS)) return json({ error: "Unknown placement." });

  const terms = await rewardTerms(admin, placement);
  if (terms.disabled) return json({ error: "Nothing to award here." });
  const { currency, cap } = terms;
  let coins = terms.amount;

  if ((await grantsUsed(admin, userId, placement)) >= cap) {
    return json({ error: CAP_REACHED });
  }

  if (placement === "double-pot") {
    // Half the pot again, house-funded. Post-match and paid by us, never
    // debited from the loser — a reward may never come out of an opponent.
    //
    // Every other placement pays a fixed amount this function owns. This one is
    // sized from a game the CALLER names, which makes the game id an input that
    // has to be authorized rather than merely read. Until 0055 it wasn't: any
    // signed-in caller could name any game — one they lost, or were never in —
    // and be paid half its pot. Three checks, in the order that leaks least.
    if (!gameId) return json({ error: "Missing game." });
    const { data: g } = await admin
      .from("games")
      .select("stake, state, status")
      .eq("id", gameId)
      .maybeSingle();
    // One refusal for "no such game", "not yours" and "not finished" alike —
    // three different messages would tell a prober which of the three it got
    // past, and the room id space is enumerable.
    const nothingToAward = json({ error: "Nothing to award here." });
    if (!g || g.status !== "finished") return nothingToAward;

    const state = g.state as GameState | null;
    const me = state?.players.find((p) => p.userId === userId);
    if (!me) return nothingToAward;

    // Won it, by the same rule finish.ts pays the pot on: the first seat to
    // finish, falling back to the engine's winner field.
    const winnerId = state!.finishedOrder?.[0] ?? state!.winnerPlayerId;
    if (!winnerId || winnerId !== me.id) return nothingToAward;

    // Once per game. ad_reward_settle and a unique index (0100) are what hold
    // this; asking here saves the player an ad that would pay nothing.
    const { count: doubled } = await admin
      .from("ad_rewards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("placement", "double-pot")
      .eq("status", "granted")
      .eq("game_id", gameId);
    if ((doubled ?? 0) > 0) return nothingToAward;

    const stake = (g.stake as number | null) ?? 0;
    const seats = state!.players.length;
    coins = Math.floor((stake * seats) / 2);
  }
  if (coins <= 0) return json({ error: "Nothing to award here." });

  const { data: row, error } = await admin
    .from("ad_rewards")
    // The cap travels with the row. The check above only counts what has been
    // granted so far, and many intents can be open at once; the one that holds
    // is made again when Google's callback settles this row (0100).
    .insert({ user_id: userId, placement, coins, game_id: gameId, currency, daily_cap: cap })
    .select("id, coins, currency")
    .single();
  if (error || !row) return safeError("adReward.intent", error, "Could not start the reward.");

  return json({ nonce: row.id as string, coins: row.coins as number, currency: row.currency as string });
}

/** Polled after the ad reports EARNED_REWARD, until SSV lands. */
export async function opAdRewardStatus(admin: SupabaseClient, userId: string, nonce: string): Promise<Response> {
  // Loose ceiling: this is the once-a-second poll that runs while an ad settles,
  // so a real player legitimately spends hundreds of these an hour. It is here
  // to bound a script, not to shorten anyone's wait.
  if (!(await rateOk(admin, userId, "adRewardStatus", LIMITS.adRewardStatus))) return rateLimited();
  const { data } = await admin
    .from("ad_rewards")
    .select("status, coins, currency")
    .eq("id", nonce)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return json({ error: "Unknown reward." });
  const w = await readWallet(admin, userId);
  return json({
    status: data.status as string,
    coins: data.coins as number,
    currency: (data.currency as string | null) ?? "coins",
    balance: w.balance,
    gems: w.gems,
  });
}

// --- Shop --------------------------------------------------------------------

export async function opEntitlementsGet(admin: SupabaseClient, userId: string): Promise<Response> {
  if (!(await rateOk(admin, userId, "entitlements", LIMITS.entitlements))) return rateLimited();
  // Grandfather: pricing the cosmetics came AFTER people had already picked
  // them, so anyone already wearing a now-paid avatar keeps it for free. Taking
  // something back that a player is currently using is never worth the coins.
  const { data: profile } = await admin
    .from("profiles")
    .select("avatar_id")
    .eq("user_id", userId)
    .maybeSingle();
  const wornSku = profile?.avatar_id ? `avatar.${profile.avatar_id as string}` : null;
  if (wornSku) {
    // Already granted is the normal path, so it must not be an error: a plain
    // insert here put an entitlements_pkey 409 in the logs on every shop load
    // by anyone wearing an avatar they own. Same shape as opShopBuy's grant.
    await admin
      .from("entitlements")
      .upsert({ user_id: userId, sku: wornSku, source: "grant" }, { onConflict: "user_id,sku", ignoreDuplicates: true });
  }

  const [owned, catalog] = await Promise.all([
    admin.from("entitlements").select("sku").eq("user_id", userId),
    admin.from("catalog").select("sku, kind, price, currency, active").eq("active", true),
  ]);
  return json({
    skus: (owned.data ?? []).map((r) => r.sku as string),
    catalog: catalog.data ?? [],
  });
}

/**
 * The parts a set sku grants. `set.amber` is not equippable — it is a cheaper
 * way to buy `theme.amber` and `dice.amber` together, so a purchase leaves the
 * two parts in entitlements plus the set row as a receipt.
 *
 * Deliberately derived from the key rather than stored in a table: the whole
 * point of a set is that its parts are the same name, and a mapping table is
 * one more thing that can disagree with the catalog.
 */
export function setParts(sku: string): string[] {
  const key = sku.slice("set.".length);
  return [`theme.${key}`, `dice.${key}`];
}

/** Buy a cosmetic. Price AND currency come from the catalog, never from the
 *  client, and the debit is what gates the grant — no debit, no entitlement. */
export async function opShopBuy(admin: SupabaseClient, userId: string, sku: string): Promise<Response> {
  if (!(await rateOk(admin, userId, "shopBuy", LIMITS.shopBuy))) return rateLimited();
  const { data: item } = await admin
    .from("catalog")
    .select("sku, price, currency, active")
    .eq("sku", sku)
    .maybeSingle();
  if (!item || !item.active) return json({ error: "That item isn't available." });

  // A set is owned when its PARTS are owned, however they were bought — buying
  // the Amber board and then the Amber set would otherwise charge for a board
  // the player already has.
  const isSet = sku.startsWith("set.");
  const wanted = isSet ? [sku, ...setParts(sku)] : [sku];
  const { data: held } = await admin
    .from("entitlements")
    .select("sku")
    .eq("user_id", userId)
    .in("sku", wanted);
  const have = new Set((held ?? []).map((r) => r.sku as string));
  if (isSet ? setParts(sku).every((s) => have.has(s)) : have.has(sku)) {
    return json({ error: "You already own that." });
  }

  const price = (item.price as number | null) ?? 0;
  const inGems = item.currency === "gems";
  if (price > 0) {
    const paid = inGems
      ? await gemApply(admin, userId, -price, `shop:${sku}`)
      : await walletApply(admin, userId, -price, "shop-purchase", null);
    if (paid === null) return json({ error: inGems ? "Not enough gems." : "Not enough coins." });
  }

  const source = inGems ? "gems" : "coins";
  // Upsert rather than insert: a set may include a part the player already
  // bought on its own, and a duplicate key there must not fail the purchase
  // they have just been charged for.
  const { error } = await admin
    .from("entitlements")
    .upsert(
      wanted.map((s) => ({ user_id: userId, sku: s, source })),
      { onConflict: "user_id,sku", ignoreDuplicates: true },
    );
  if (error) {
    // Refund rather than silently pocketing the currency.
    if (price > 0) {
      if (inGems) await gemApply(admin, userId, price, "shop-refund");
      else await walletApply(admin, userId, price, "shop-refund", null);
    }
    return json({ error: "Could not complete the purchase." });
  }

  const w = await readWallet(admin, userId);
  return json({ sku, balance: w.balance, gems: w.gems });
}
