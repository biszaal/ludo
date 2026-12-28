/**
 * The standing pawn: where its pictures go, that it fits the canvas the board
 * gives it, and which pawn a tap is meant for now that they are taller than the
 * squares they stand on.
 */

import { describe, expect, it } from "vitest";
import { BASE_BELOW_R, HEAD_ABOVE_R, nearestPawn, pawnBox, shadowBox } from "../src/render/pawnBox";
import { PAWN_LIGHT } from "../src/render/pieceLight";

const CELL = 24;
const R = CELL * 0.4;

describe("the pawn's pictures", () => {
  it("covers the pawn it is meant to hold, at any size", () => {
    for (const [r, dpr] of [[6, 2], [8.9, 3], [9.4, 3], [21, 2], [39, 3.5]] as const) {
      const b = pawnBox(r, dpr);
      expect(b.y).toBeLessThanOrEqual(-HEAD_ABOVE_R * r);
      expect(b.y + b.height).toBeGreaterThanOrEqual(BASE_BELOW_R * r);
      expect(b.x).toBeLessThan(-r);
      expect(b.x + b.width).toBeGreaterThan(r);
      // Whole pixels, drawn one to one: anything else would blur it.
      expect(b.pxWidth).toBe(Math.ceil(PAWN_LIGHT.w / b.ratio));
      expect(b.width * dpr).toBeCloseTo(b.pxWidth, 9);
      expect(shadowBox(r, dpr).width * dpr).toBeCloseTo(shadowBox(r, dpr).pxWidth, 9);
    }
  });

  it("stands about a cell tall, with its foot inside its own square", () => {
    expect(HEAD_ABOVE_R * R).toBeGreaterThan(CELL * 0.75);
    expect(HEAD_ABOVE_R * R).toBeLessThan(CELL);
    expect(BASE_BELOW_R * R).toBeLessThan(CELL / 2);
  });
});

describe("which pawn a tap is for", () => {
  const at = (id: string, col: number, row: number, r = R) => ({ id, x: col * CELL, y: row * CELL, r });

  it("takes the pawn whose head was tapped, not the one on the square behind it", () => {
    const front = at("front", 5, 6);
    const behind = at("behind", 5, 5);
    const head = front.y - (HEAD_ABOVE_R - 0.5) * R;
    // The head covers the square behind, so the square alone would pick wrongly.
    expect(Math.abs(head - behind.y)).toBeLessThan(Math.abs(head - front.y));
    expect(nearestPawn([behind, front], front.x, head, CELL * 1.1)?.id).toBe("front");
  });

  it("still takes a pawn tapped on its own square", () => {
    const pawns = [at("a", 5, 4), at("b", 5, 5), at("c", 5, 6), at("d", 6, 5)];
    for (const p of pawns) expect(nearestPawn(pawns, p.x, p.y, CELL * 1.1)?.id).toBe(p.id);
  });

  it("tells pawns sharing a square apart", () => {
    const r = R * 0.78;
    const left = { id: "up", x: 100, y: 100 - CELL * 0.2, r };
    const right = { id: "down", x: 100, y: 100 + CELL * 0.2, r };
    expect(nearestPawn([left, right], 100, left.y - r, CELL * 1.1)?.id).toBe("up");
    expect(nearestPawn([left, right], 100, right.y, CELL * 1.1)?.id).toBe("down");
  });

  it("ignores a tap that is nowhere near a pawn", () => {
    expect(nearestPawn([at("a", 1, 1)], 10 * CELL, 10 * CELL, CELL * 1.1)).toBeNull();
    expect(nearestPawn([], 0, 0, CELL)).toBeNull();
  });
});
