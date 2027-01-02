/**
 * What Home, the windows that start a game, the daily bonus, the shop, Settings,
 * Account, Friends, the waiting room and the results show, decided apart from how it is drawn: which
 * picture, which badge, and where the board scene's pieces stand. Pure, so it is tested in Node
 * (__tests__/homeArt.test.ts).
 */

import type { Color as PlayerColor } from "@ludo/engine";

/** The pieces drawn by scripts/home3d/render.mjs. */
export type HomePicture =
  | "chestShut" | "chestOpen"
  | "vs" | "pass" | "room"
  | "home" | "shop" | "friends" | "you"
  | "coin" | "gem" | "gear"
  | "classic" | "blitz" | "frenzy"
  | "free" | "coins1" | "coins2" | "coins3" | "hoard"
  | "people2" | "people3" | "people4"
  | "bots2" | "bots3" | "bots4"
  | DayPicture | "gems1" | "gems2" | "gems3" | "adScreen"
  | "sound" | "music" | "buzz" | "moves" | "letter" | "bell" | "bars" | "globe" | "book" | "write"
  | "cup" | "safe" | "clock"
  | "gift" | "add" | SeatPicture
  | "chat" | "talk" | "link" | "bot" | "pair" | "find" | "crown";
type SeatPicture = "seatRed" | "seatGreen" | "seatYellow" | "seatBlue" | "seatFree";
type DayPicture = "day1" | "day2" | "day3" | "day4" | "day5" | "day6";

/** Each file's width and height in pixels, so a piece can be laid out from its width alone. */
export const PICTURE_SIZE: Record<HomePicture, [number, number]> = {
  chestShut: [330, 271],
  chestOpen: [330, 319],
  vs: [440, 375],
  pass: [440, 391],
  room: [440, 429],
  home: [150, 135],
  shop: [150, 132],
  friends: [380, 332],
  you: [410, 397],
  coin: [140, 147],
  gem: [120, 103],
  gear: [100, 103],
  classic: [230, 186],
  blitz: [180, 190],
  frenzy: [230, 185],
  free: [170, 161],
  coins1: [197, 99],
  coins2: [266, 152],
  coins3: [300, 226],
  hoard: [500, 388],
  people2: [190, 124],
  people3: [240, 143],
  people4: [290, 168],
  bots2: [210, 155],
  bots3: [250, 172],
  bots4: [300, 185],
  day1: [144, 77],
  day2: [156, 86],
  day3: [180, 97],
  day4: [195, 108],
  day5: [200, 127],
  day6: [200, 161],
  gems1: [270, 183],
  gems2: [290, 231],
  gems3: [290, 265],
  adScreen: [200, 167],
  sound: [234, 193],
  music: [216, 193],
  buzz: [192, 157],
  moves: [188, 157],
  letter: [198, 157],
  bell: [170, 158],
  bars: [456, 396],
  globe: [166, 158],
  book: [180, 157],
  write: [194, 157],
  cup: [440, 391],
  safe: [400, 365],
  clock: [190, 167],
  gift: [270, 219],
  add: [400, 359],
  seatRed: [380, 294],
  seatGreen: [380, 294],
  seatYellow: [380, 294],
  seatBlue: [380, 294],
  seatFree: [380, 290],
  chat: [110, 94],
  talk: [110, 94],
  link: [110, 99],
  bot: [200, 215],
  pair: [120, 106],
  find: [150, 137],
  crown: [320, 241],
};

/** The daily chest: open only once the wallet has said a bonus is waiting. */
export function chestPicture(claimable: boolean, loading: boolean): "chestShut" | "chestOpen" {
  return claimable && !loading ? "chestOpen" : "chestShut";
}

/**
 * The number on the Friends button. One at a time: friends online, unless a
 * request is waiting, because that is the one that needs an answer.
 */
export function friendsBadge(requests: number, online: number): { kind: "requests" | "online"; text: string } | null {
  const kind = requests > 0 ? "requests" : "online";
  const n = requests > 0 ? requests : online;
  return n > 0 ? { kind, text: n > 9 ? "9+" : String(n) } : null;
}

/** The pile for one of `count` entries, cheapest first: a few coins, some stacks, a hoard. */
export function stakePicture(index: number, count: number): "coins1" | "coins2" | "coins3" {
  if (index <= 0) return "coins1";
  return index >= count - 1 ? "coins3" : "coins2";
}

/** A day's coins on the daily road: a bigger pile every day, up to six. */
export function dayPicture(day: number): DayPicture {
  return `day${Math.max(1, Math.min(6, day)) as 1 | 2 | 3 | 4 | 5 | 6}`;
}

/**
 * The gems for sale in one of `count` packs, smallest first: a few, a heap, a chest full.
 * By place in the line and never by number of gems, because the packs come from the
 * server and their sizes change. A lone pack is the best on offer, so it gets the chest.
 */
export function gemPicture(index: number, count: number): "gems1" | "gems2" | "gems3" {
  if (index >= count - 1) return "gems3";
  return index <= 0 ? "gems1" : "gems2";
}

/** Who sits down: you and robots, or people sharing the phone. */
export function whoPicture(against: "ai" | "pass", players: 2 | 3 | 4): HomePicture {
  return `${against === "ai" ? "bots" : "people"}${players}`;
}

export interface HeroLayout {
  /** The board's side, and its middle in the box. */
  board: number;
  cx: number;
  cy: number;
  /** Back to front. */
  pawns: { team: PlayerColor; x: number; y: number; r: number }[];
  die: { x: number; y: number; size: number };
}

/** The table scene: the board, three pawns standing round it, and the die on its near corner. */
export function heroLayout(width: number, height: number, big: boolean): HeroLayout {
  const board = Math.min(width * (big ? 0.76 : 0.71), height * 0.84);
  const cx = width / 2;
  const cy = height / 2 - board * 0.03;
  const at = (x: number, y: number) => ({ x: cx + x * board, y: cy + y * board });
  const r = board * 0.092;
  return {
    board,
    cx,
    cy,
    pawns: [
      { team: "green", ...at(0.42, -0.34), r: r * 0.55 },
      { team: "blue", ...at(0.54, -0.16), r: r * 0.7 },
      { team: "red", ...at(-0.54, 0.38), r },
    ],
    die: { ...at(0.485, 0.344), size: board * 0.183 },
  };
}
