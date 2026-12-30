/**
 * Reward spin, app side (server: migration 0086, ops spinState / spinClaim).
 *
 * The server decides what is owed and which prize each spin pays; nothing here
 * can change a result. These helpers only present it: what the Home tile
 * says, the countdown to the next reset, and the rotation that stops the wheel
 * on the segment the server picked. (No odds list: see SpinSheet.)
 *
 * Pure, so it is tested in Node (__tests__/spin.test.ts).
 */

import type { useT } from "../i18n";

export type SpinSource = "first" | "daily" | "match";

/** A wedge that is not an amount (0106): a mystery box, an avatar, a dice design. */
export type WedgeItem = "box" | "avatar" | "dice";

/** One wedge; `w` is its weight. `jackpot` (0093) arrives only while jackpots are
 *  switched on, `item` only while the new prizes are. */
export type Segment =
  | { coins: number; w: number; jackpot?: boolean }
  | { gems: number; w: number; jackpot?: boolean }
  | { item: WedgeItem; w: number; jackpot?: boolean };

/** What a spin paid: coins, gems, or `item`, the sku of an avatar or dice design
 *  the player now owns. `box`: the coins or gems came out of a mystery box. */
export interface Prize {
  coins?: number;
  gems?: number;
  item?: string;
  box?: boolean;
}

/** spin_status, as the server sends it. Only `enabled` is present when off. */
export interface SpinState {
  enabled: boolean;
  tableVersion?: number;
  owed?: { first: "owed" | "used" | "locked"; daily: boolean; match: number };
  matchMax?: number;
  tier?: "bronze" | "silver" | "gold";
  next?: { source: SpinSource; wheel: string; segments: Segment[] } | null;
  /** 0089: with nothing owed, the daily wheel the next spin uses (null while one
   *  is owed; absent from servers before 0089). Shown, never spun. */
  preview?: { wheel: string; segments: Segment[] } | null;
  resetsAt?: string;
}

export type TileView =
  | { kind: "hidden" }
  | { kind: "ready"; count: number }
  | { kind: "countdown"; ms: number }
  | { kind: "locked" };

/** What the Home tile shows for this state at this moment. */
export function tileView(s: SpinState | null, now: number): TileView {
  if (!s || !s.enabled || !s.owed) return { kind: "hidden" };
  const { first, daily, match } = s.owed;
  const count = (first === "owed" ? 1 : 0) + (daily ? 1 : 0) + Math.max(0, match);
  if (count > 0) return { kind: "ready", count };
  if (first === "locked") return { kind: "locked" };
  return { kind: "countdown", ms: msUntilReset(s, now) ?? 0 };
}

/**
 * Should Home open the first-game spin by itself? Only while the server says
 * it is owed (spin on, first game finished, not yet spun), and only if this
 * device has not already opened it once.
 */
export function firstSpinDue(s: SpinState | null, alreadyShown: boolean): boolean {
  return !alreadyShown && !!s?.enabled && s.owed?.first === "owed";
}

/** Time left to the daily reset (never negative), or null when the spin is off or unread. */
export function msUntilReset(s: SpinState | null, now: number): number | null {
  if (!s || !s.enabled || !s.resetsAt) return null;
  const reset = Date.parse(s.resetsAt);
  return Number.isFinite(reset) ? Math.max(0, reset - now) : null;
}

/**
 * How long the Home tile waits before it re-reads the clock. Once a minute
 * normally; when the reset is less than a minute away, just after it, so the
 * tile can ask the server what the new day owes. Once the reset has passed
 * (and the re-read hasn't landed yet), back to once a minute, so a failing
 * read is not retried in a tight loop.
 */
export function tileTickMs(ms: number): number {
  if (ms <= 0) return 60_000;
  return ms < 60_000 ? ms + 1_000 : 60_000;
}

export type RimMetal = "bronze" | "silver" | "gold";

/** The rim's metal says which wheel this is; the first-game wheel is gold. */
export function rimMetal(wheel: string): RimMetal {
  if (wheel === "bronze" || wheel === "gold") return wheel;
  if (wheel === "firstGame") return "gold";
  return "silver";
}

/** "Silver wheel", as the spin's tiles call it. */
export function wheelName(wheel: string, t: ReturnType<typeof useT>): string {
  return wheel === "firstGame" ? t("spin.source.first") : t("spin.tileWheel", { tier: t(`spin.tier.${rimMetal(wheel)}`) });
}

/** What each day of the login streak lights: bronze, silver from day 3, gold on 7. */
export const STREAK_METALS: readonly RimMetal[] = ["bronze", "bronze", "silver", "silver", "silver", "silver", "gold"];

/** The wheel a streak is on its way to, and how many days off it is. */
export interface Streak {
  /** 1 to 7: today, as the server counts it for the daily wheel. */
  day: number;
  /** Null once the gold wheel is reached. */
  next: { wheel: "silver" | "gold"; days: number } | null;
}

/**
 * The streak lamps under the daily wheel. The day is spin_effective_streak's:
 * today's bonus counts whether or not it has been collected yet. Null (no lamps)
 * for a wheel that has nothing to do with the streak, and when the server's own
 * tier disagrees, because then the days here would promise the wrong wheel.
 */
export function streakFor(s: SpinState | null, streakDay: number, bonusClaimable: boolean): Streak | null {
  if (!s?.enabled || (s.next && s.next.source !== "daily")) return null;
  const day = Math.min(7, Math.max(1, bonusClaimable ? streakDay + 1 : streakDay));
  if (STREAK_METALS[day - 1] !== s.tier) return null;
  return { day, next: day >= 7 ? null : day >= 3 ? { wheel: "gold", days: 7 - day } : { wheel: "silver", days: 3 - day } };
}

/** Time left, rounded up to whole minutes and never below one. */
export function formatCountdown(ms: number): { h: number; m: number } {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return { h: Math.floor(minutes / 60), m: minutes % 60 };
}

/**
 * The absolute rotation (degrees, clockwise) that stops the wheel with
 * `segment`'s centre under the pointer at the top, at least `turns` full turns
 * on from `fromDeg` and less than one more, turning clockwise or (`dir` -1) the
 * other way. Segment 0 is centred at the top when the rotation is 0, and
 * segments run clockwise.
 */
export function wheelTarget(segment: number, count: number, fromDeg: number, turns: number, dir: 1 | -1 = 1): number {
  "worklet";
  const base = fromDeg + dir * turns * 360;
  const ahead = (((dir * ((-segment * 360) / count - base)) % 360) + 360) % 360;
  return base + dir * ahead;
}
