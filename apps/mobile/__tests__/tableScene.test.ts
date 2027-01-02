import { describe, expect, it } from "vitest";
import type { CosmeticCategory } from "../src/lib/cosmetics";
import { AVATAR_MOST, DIE_MOST, tableScene, type Place } from "../src/lib/tableScene";

const BOXES: [string, number, number][] = [
  ["large phone", 402, 268],
  ["narrow phone", 360, 268],
  ["short phone", 375, 178],
  ["tablet", 640, 348],
];
const LOOKS: CosmeticCategory[] = ["avatar", "board", "dice"];
/** The 3D die is seen from a corner, so it reaches past its own edge. */
const REACH = 1.5;

const sides = ({ x, y, size }: Place, reach = 1) => ({ l: x - (size * reach) / 2, r: x + (size * reach) / 2, t: y - (size * reach) / 2, b: y + (size * reach) / 2 });

describe("tableScene", () => {
  for (const [name, w, h] of BOXES) {
    for (const look of LOOKS) {
      const scene = tableScene(w, h, look);

      it(`keeps every piece on the ${name}'s table, looking at the ${look}`, () => {
        for (const box of [sides(scene.board), sides(scene.die, REACH), sides(scene.avatar)]) {
          expect(box.l).toBeGreaterThanOrEqual(0);
          expect(box.r).toBeLessThanOrEqual(w);
          expect(box.t).toBeGreaterThanOrEqual(0);
          expect(box.b).toBeLessThanOrEqual(h);
        }
      });

      it(`never puts the avatar over the die on the ${name}, looking at the ${look}`, () => {
        expect(sides(scene.avatar).r).toBeLessThan(sides(scene.die, REACH).l);
      });
    }

    it(`brings what is looked at forward on the ${name}`, () => {
      const [avatar, board, dice] = LOOKS.map((look) => tableScene(w, h, look));
      expect(dice.die.size).toBeGreaterThan(board.die.size * 1.8);
      expect(avatar.avatar.size).toBeGreaterThan(board.avatar.size * 1.8);
      expect(board.board.size).toBeGreaterThan(dice.board.size);
      expect(board.board.size).toBeGreaterThan(avatar.board.size);
    });

    it(`never draws a piece larger than it was made on the ${name}`, () => {
      for (const look of LOOKS) {
        const { k, die, avatar } = tableScene(w, h, look);
        expect(die.size).toBeLessThanOrEqual(DIE_MOST * k + 1e-9);
        expect(avatar.size).toBeLessThanOrEqual(AVATAR_MOST * k + 1e-9);
      }
    });
  }

  it("stands in the middle of a wide box", () => {
    const { board } = tableScene(640, 268, "board");
    expect(board.x).toBeCloseTo(320, 5);
  });
});
