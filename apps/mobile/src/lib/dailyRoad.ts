/**
 * The daily bonus as a road: a square for each day, and the player's pawn on the last
 * one they claimed. What each square says, where the pawn stands and what a claim
 * pays, decided from the wallet and the server's settings; then how big it is all
 * drawn. Pure, so it is tested in Node (__tests__/dailyRoad.test.ts).
 */

import { dailyBonusLadder } from "./economy";
import { contentMaxWidth, layoutTier } from "./layout";
import { CARD_EDGE, CARD_MARGIN, CARD_PAD, LINE, WINDOW_AIR } from "./setupWindow";

export interface Prize {
  coins: number;
  gems: number;
}
export interface RoadDay extends Prize {
  day: number;
  state: "done" | "today" | "later";
}
export interface DailyRoad {
  days: RoadDay[];
  /** The day the pawn stands on; 0 is the yard it starts from. */
  pawn: number;
  /** It has reached the last square, and stays there. */
  home: boolean;
  /** What today's claim pays; null when it is taken. */
  claim: Prize | null;
  /** What tomorrow brings; null while today's is still waiting. */
  tomorrow: Prize | null;
}

type Economy = Parameters<typeof dailyBonusLadder>[0];

export function dailyRoad(wallet: { streakDay: number; bonusClaimable: boolean }, economy: Economy, gemsEnabled: boolean): DailyRoad {
  const ladder = dailyBonusLadder(economy);
  const last = ladder.length;
  const pawn = Math.max(0, Math.min(wallet.streakDay, last));
  const next = Math.min(pawn + 1, last);
  const days = ladder.map(({ day, coins, gems }): RoadDay => ({
    day,
    coins,
    // Paid on arriving there. The server pays none for staying.
    gems: gemsEnabled && day > pawn ? gems : 0,
    state: wallet.bonusClaimable && day === next ? "today" : day <= pawn ? "done" : "later",
  }));
  const { coins, gems } = days[next - 1]!;
  const prize = { coins, gems };
  return { days, pawn, home: pawn === last, claim: wallet.bonusClaimable ? prize : null, tomorrow: wallet.bonusClaimable ? null : prize };
}

interface Point {
  x: number;
  y: number;
}

export interface RoadFit {
  slim: boolean;
  scale: number;
  /** The width the road has. */
  inner: number;
  square: { w: number; h: number };
  /** The middle of each day's square, in the road's box. The last one is as wide as the road. */
  spots: Point[];
  /** The corners the road is drawn through. */
  path: Point[];
  roadHeight: number;
  gap: number;
  /** The Claim key, under-edge included. */
  key: number;
  padTop: number;
  padBottom: number;
  /** The window's height, and what the screen has for it. */
  estimate: number;
  room: number;
}

const FULL = { w: 88, h: 84, pitch: 106, tail: 8, gap: 9, key: 69, padTop: 20, padBottom: 18 };
const SLIM = { w: 88, h: 68, pitch: 88, tail: 6, gap: 6, key: 62, padTop: 18, padBottom: 12 };
/** The chest stands taller than its square. */
const CHEST_AIR = 4;
/** How it works takes three lines, and four on a narrow card. */
const words = (inner: number, scale: number) => (inner < 300 * scale ? 76 : 58);
const PER_ROW = 3;

export function roadFit(screen: { width: number; height: number; top: number; bottom: number; scale: number; days: number }): RoadFit {
  const { width, height, top, bottom, scale, days } = screen;
  const inner = Math.min(width - 2 * CARD_MARGIN, contentMaxWidth(layoutTier(width, height)) ?? width) - 2 * CARD_PAD;
  const room = height - top - bottom - WINDOW_AIR - CARD_EDGE;
  const sized = (s: typeof FULL): RoadFit => {
    const n = (v: number) => Math.round(v * scale);
    const w = Math.min(n(s.w), Math.floor((inner - 28) / PER_ROW));
    const h = n(s.h);
    const columns = [w / 2, inner / 2, inner - w / 2];
    // It turns at the end of each row, so every square is next to the one before it.
    const squares = Array.from({ length: days - 1 }, (_, i): Point => {
      const row = Math.floor(i / PER_ROW);
      const column = i % PER_ROW;
      return { x: columns[row % 2 ? PER_ROW - 1 - column : column]!, y: h / 2 + row * n(s.pitch) };
    });
    const end = squares.at(-1);
    const homeY = end ? end.y + n(s.pitch + CHEST_AIR) : h / 2;
    const roadHeight = homeY + h / 2 + n(s.tail);
    const [gap, key, padTop, padBottom] = [n(s.gap), n(s.key), n(s.padTop), n(s.padBottom)];
    return {
      slim: s === SLIM,
      scale,
      inner,
      square: { w, h },
      spots: [...squares, { x: inner / 2, y: homeY }],
      path: [...squares, { x: end?.x ?? inner / 2, y: homeY }],
      roadHeight,
      gap,
      key,
      padTop,
      padBottom,
      estimate: padTop + n(LINE.title) + gap + n(words(inner, scale)) + gap + roadHeight + gap + key + padBottom,
      room,
    };
  };
  const full = sized(FULL);
  return full.estimate <= room ? full : sized(SLIM);
}
