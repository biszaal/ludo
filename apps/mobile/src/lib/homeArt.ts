/**
 * What Home shows, decided apart from how it is drawn: which picture, which
 * badge, and where the board scene's pieces stand. Pure, so it is tested in Node
 * (__tests__/homeArt.test.ts).
 */

import type { Color as PlayerColor } from "@ludo/engine";

/** The pieces drawn by scripts/home3d/render.mjs. */
export type HomePicture =
  | "chestShut" | "chestOpen"
  | "vs" | "pass" | "room"
  | "home" | "shop" | "friends" | "you"
  | "coin" | "gem" | "gear";

/** Each file's width and height in pixels, so a piece can be laid out from its width alone. */
export const PICTURE_SIZE: Record<HomePicture, [number, number]> = {
  chestShut: [240, 198],
  chestOpen: [240, 231],
  vs: [250, 212],
  pass: [250, 223],
  room: [250, 244],
  home: [150, 135],
  shop: [150, 132],
  friends: [150, 132],
  you: [150, 145],
  coin: [140, 147],
  gem: [120, 103],
  gear: [100, 103],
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
