/**
 * The ways to get coins, as the Get coins window shows them: which there are, what each
 * one says and pays right now, how they share its rows, and how big it is all drawn.
 * Pure, so it is tested in Node (__tests__/getCoins.test.ts).
 *
 * A way that can't be used today keeps its place and says when it can. Only one that is
 * switched off is left out.
 */

import { contentMaxWidth, layoutTier } from "./layout";
import { ART_AIR, CARD_EDGE, CARD_MARGIN, CARD_PAD, LINE, WINDOW_AIR } from "./setupWindow";
import { formatCountdown, wheelName, type TileView } from "./spin";
import type { DailyRoad } from "./dailyRoad";
import type { AdRewardQuota } from "../net/api";
import { t } from "../i18n";

export type CoinWayId = "rescue" | "bonus" | "spin" | "ad" | "gems" | "invite";

export interface CoinWay {
  id: CoinWayId;
  label: string;
  detail: string;
  /** Can be had right now: its picture is bright, and what it pays is in gold. */
  now: boolean;
  /** The coins it brings, when that is known. */
  pays: number | null;
  /** Costs nothing and pays something that can't be named beforehand. */
  free: boolean;
}

export interface CoinsNow {
  /** The wallet has been read. */
  known: boolean;
  /** What the once-a-day grant at zero coins pays; null when it is not on offer. */
  rescue: number | null;
  road: Pick<DailyRoad, "claim" | "tomorrow" | "pawn" | "home">;
  spin: TileView;
  /** The wheel the next spin uses. */
  wheel: string;
  /** Null when the placement is switched off. The quota is null until the server has answered. */
  ad: { ready: boolean; quota: AdRewardQuota | null } | null;
  /** Null while gems are switched off. */
  coinsPerGem: number | null;
  /** The referral programme's offer; null while it is off or unread. */
  invite: { coins: number; games: number } | null;
}

export function coinWays({ known, rescue, road, spin, wheel, ad, coinsPerGem, invite }: CoinsNow): CoinWay[] {
  const ways: CoinWay[] = [];
  const add = (id: CoinWayId, label: string, detail: string, now: boolean, pays: number | null = null, free = false) =>
    ways.push({ id, label, detail, now, pays, free });

  if (rescue !== null) add("rescue", t("coins.outOfCoins"), t("coins.enoughForOneGame"), true, rescue);

  const bonus = t("home.dailyBonus");
  if (!known) add("bonus", bonus, t("common.loading"), false);
  else if (road.claim) add("bonus", bonus, t("coins.dayReady", { day: road.home ? road.pawn : road.pawn + 1 }), true, road.claim.coins);
  else add("bonus", bonus, t("coins.tomorrowPays", { prize: t("coins.count", { count: road.tomorrow?.coins ?? 0 }) }), false);

  const spinning = t("spin.title");
  if (spin.kind === "ready") add("spin", spinning, wheelName(wheel, t), true, null, true);
  else if (spin.kind === "locked") add("spin", spinning, t("spin.tileLockedSub"), false);
  else if (spin.kind === "countdown") add("spin", spinning, t("spin.next", { time: t("spin.countdown", formatCountdown(spin.ms)) }), false);

  if (ad && ad.quota?.enabled !== false) {
    const watch = t("coins.watchAd");
    if (!ad.ready) add("ad", watch, t("coins.notAvailable"), false);
    else if (!ad.quota) add("ad", watch, t("coins.adSubtitle"), true);
    else if (ad.quota.remaining === 0) add("ad", watch, t("coins.noneLeftToday"), false);
    else add("ad", watch, t("gems.adLeft", { n: ad.quota.remaining }), true, ad.quota.amount);
  }

  if (coinsPerGem !== null) add("gems", t("coins.tradeGems"), t("coins.perGem", { coins: coinsPerGem }), true);
  if (invite) add("invite", t("coins.inviteFriend"), t("coins.friendPlays", { games: invite.games }), false, invite.coins);
  return ways;
}

/** Two to a row. One left over, and the rescue coins, take a whole row. */
export function coinRows(ways: CoinWay[]): CoinWay[][] {
  const [first, ...others] = ways;
  if (first?.id === "rescue") return [[first], ...coinRows(others)];
  const rows: CoinWay[][] = [];
  for (let i = 0; i < ways.length; i += 2) rows.push(ways.slice(i, i + 2));
  return rows;
}

/** The pile of coins on the window's top edge: its size, and how much of it stands above the card. */
export const HOARD = { w: 190, h: 147, up: 92 };

interface Sizes {
  gap: number;
  /** The heights of the tiles, under-edge included. */
  tile: number;
  wide: number;
  balance: number;
  padBottom: number;
}
const FULL: Sizes = { gap: 10, tile: 137, wide: 79, balance: 37, padBottom: 18 };
const SLIM: Sizes = { gap: 7, tile: 110, wide: 66, balance: 35, padBottom: 13 };
/** What it says at the bottom takes two lines. */
const FOOT = 34;

export interface CoinsFit extends Sizes {
  slim: boolean;
  scale: number;
  /** The pile's size against HOARD. */
  art: number;
  /** The width the tiles share. */
  inner: number;
  padTop: number;
  /** The place for what it says at the bottom. */
  foot: number;
  /** The window's height, pile included, and what the screen has for it. */
  estimate: number;
  room: number;
}

/** Full size where that fits, then a smaller pile or slimmer tiles, then both, and only then does it scroll. */
export function coinsFit(screen: { width: number; height: number; top: number; bottom: number; scale: number; rows: { length: number }[] }): CoinsFit {
  const { width, height, top, bottom, scale, rows } = screen;
  const inner = Math.min(width - 2 * CARD_MARGIN, contentMaxWidth(layoutTier(width, height)) ?? width) - 2 * CARD_PAD;
  const room = height - top - bottom - WINDOW_AIR - CARD_EDGE;
  const tries = [[FULL, 1], [FULL, 0.8], [SLIM, 1], [SLIM, 0.8], [SLIM, 0.6]] as const;
  let last!: CoinsFit;
  for (const [sizes, art] of tries) {
    const n = (v: number) => Math.round(v * scale);
    const s = { gap: n(sizes.gap), tile: n(sizes.tile), wide: n(sizes.wide), balance: n(sizes.balance), padBottom: n(sizes.padBottom) };
    const foot = n(FOOT);
    const padTop = Math.round((HOARD.h - HOARD.up) * art * scale) + ART_AIR;
    const tiles = rows.reduce((sum, row) => sum + s.gap + (row.length > 1 ? s.tile : s.wide), 0);
    const estimate = Math.round(HOARD.up * art * scale) + padTop + n(LINE.title) + s.gap + s.balance + tiles + s.gap + foot + s.padBottom;
    last = { ...s, slim: sizes === SLIM, scale, art, inner, padTop, foot, estimate, room };
    if (estimate <= room) break;
  }
  return last;
}
