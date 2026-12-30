/**
 * Where the player's board, die and avatar stand on Preview's table, and which of them
 * comes forward. Pure, so it is tested in Node (__tests__/tableScene.test.ts).
 *
 * The board and its pawns are drawn once and only moved, so changing what is looked at
 * is three pieces gliding and nothing drawn again.
 */

import type { CosmeticCategory } from "./cosmetics";
import { heroLayout } from "./homeArt";

/** The scene as it was designed: its width, how much of it shows, and the picture of the board with its pawns. */
export const SCENE = { width: 402, height: 268, table: 280 } as const;

/** For each look: the scale and the shift of the table, then the scale and the top left corner of the other two. */
const LOOKS: Record<CosmeticCategory, { table: Spot; die: Spot; avatar: Spot }> = {
  board: { table: [1, 0, 0], die: [0.44, 296, 184], avatar: [0.5, 14, 10] },
  dice: { table: [0.86, -6, 0], die: [0.96, 228, 112], avatar: [0.42, 10, 8] },
  avatar: { table: [0.86, 58, 14], die: [0.36, 338, 202], avatar: [1.08, 8, 64] },
};
type Spot = [scale: number, x: number, y: number];

/** The die's own edge inside the box it was placed by, and the avatar's medal. */
const DIE = { box: 150, edge: 72 };
const AVATAR = 130;

/** The largest each is ever shown, before the scene's own scale: they are drawn at this and made smaller. */
export const DIE_MOST = DIE.edge * 0.96;
export const AVATAR_MOST = AVATAR * 1.08;

/** A piece by its middle and its size across. */
export interface Place {
  x: number;
  y: number;
  size: number;
}

export interface TableScene {
  /** The scene's size against the design. */
  k: number;
  /** The picture of the board and its pawns, by its middle and its scale. */
  table: { x: number; y: number; scale: number };
  board: Place;
  die: Place;
  avatar: Place;
}

export function tableScene(width: number, height: number, look: CosmeticCategory): TableScene {
  const k = Math.min(width / SCENE.width, height / SCENE.height);
  const left = (width - SCENE.width * k) / 2;
  const to = LOOKS[look];
  const [scale, dx, dy] = to.table;
  const middle = { x: SCENE.width / 2 + dx, y: SCENE.table / 2 + dy };
  const at = (x: number, y: number, size: number): Place => ({ x: left + x * k, y: y * k, size: size * k });
  const inBox = ([s, x, y]: Spot, box: number, size: number) => at(x + (s * box) / 2, y + (s * box) / 2, s * size);

  const hero = heroLayout(SCENE.width, SCENE.table, false);
  return {
    k,
    table: { x: left + middle.x * k, y: middle.y * k, scale },
    board: at(middle.x + (hero.cx - SCENE.width / 2) * scale, middle.y + (hero.cy - SCENE.table / 2) * scale, hero.board * scale),
    die: inBox(to.die, DIE.box, DIE.edge),
    avatar: inBox(to.avatar, AVATAR, AVATAR),
  };
}
