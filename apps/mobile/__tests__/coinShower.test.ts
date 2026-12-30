/** The coin shower's sums: how many are thrown, and that they all get home. */
import { describe, expect, it } from "vitest";
import { HOME_MS, pieceAt, pieceCount, showerTimes, throwPieces, throwSlips } from "../src/lib/coinShower";

/** The same throws every run. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe("the coin shower", () => {
  it("throws more for a bigger prize, and most for a jackpot", () => {
    const n = [25, 100, 500, 1000].map((coins) => pieceCount({ coins }, false, false));
    expect(n).toEqual([...n].sort((a, b) => a - b));
    expect(n[0]).toBe(14);
    expect(n.at(-1)).toBe(34);
    expect(pieceCount({ coins: 10_000 }, true, false)).toBe(90);
    expect(pieceCount({ gems: 5 }, false, false)).toBe(12);
    expect(pieceCount({ coins: 10_000 }, true, true)).toBeLessThanOrEqual(24); // a phone that struggles
  });

  it("starts at the wedge, never jumps, and ends at the balance", () => {
    const home = { x: 40, y: 60 };
    for (const p of throwPieces(200, { x: 200, y: 300 }, true, seeded(7))) {
      expect(pieceAt(p, p.wait - 1, home)).toBeNull();
      const start = pieceAt(p, p.wait, home)!;
      expect(Math.hypot(start.x - 200, start.y - 300)).toBeLessThan(16);
      let last = start;
      for (let t = p.wait; t < p.wait + p.free + HOME_MS; t += 8) {
        const at = pieceAt(p, t, home)!;
        expect(Math.hypot(at.x - last.x, at.y - last.y)).toBeLessThan(40);
        last = at;
      }
      expect(Math.hypot(last.x - home.x, last.y - home.y)).toBeLessThan(8);
      expect(pieceAt(p, p.wait + p.free + HOME_MS + 1, home)).toBeNull();
    }
  });

  it("knows when the first and the last piece land", () => {
    const pieces = throwPieces(20, { x: 0, y: 0 }, false, seeded(3));
    const { first, last } = showerTimes(pieces);
    expect(first).toBeGreaterThanOrEqual(620 + HOME_MS);
    expect(last).toBeLessThanOrEqual(160 + 1140 + HOME_MS);
    expect(first).toBeLessThanOrEqual(last);
  });

  it("starts confetti above the window", () => {
    for (const s of throwSlips(30, 390, ["#fff"], seeded(5))) expect(s.y).toBeLessThan(0);
  });
});
