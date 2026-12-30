import { describe, expect, it } from "vitest";
import { boxAt, BOX_BURST_MS, BOX_OPEN_MS, rockAt } from "../src/lib/prizeMotion";

const steps = Array.from({ length: 401 }, (_, i) => i / 400);

describe("the mystery box", () => {
  it("rocks, rests, and joins up with itself", () => {
    expect(rockAt(0)).toBe(0);
    expect(rockAt(1)).toBe(0);
    expect(Math.max(...steps.map((t) => Math.abs(rockAt(t))))).toBeGreaterThan(3);
    for (let i = 1; i < steps.length; i++) expect(Math.abs(rockAt(steps[i]!) - rockAt(steps[i - 1]!))).toBeLessThan(1);
  });

  it("starts shut and still, and ends open and still", () => {
    expect(boxAt(0)).toEqual({ shake: 0, wide: 1, tall: 1, lid: { x: 0, y: 0, turn: 0, opacity: 1 }, flash: 0 });
    const end = boxAt(1);
    expect([end.shake, end.lid.opacity, end.flash]).toEqual([0, 0, 1]);
    expect(end.wide).toBeCloseTo(1);
    expect(end.tall).toBeCloseTo(1);
  });

  it("keeps its lid on until the moment the prize comes out", () => {
    const burst = BOX_BURST_MS / BOX_OPEN_MS;
    for (const t of steps) {
      const { lid, flash } = boxAt(t);
      if (t < burst) expect([lid.x, lid.y, lid.opacity, flash]).toEqual([0, 0, 1, 0]);
      else if (t > burst + 0.05) expect(lid.y).toBeLessThan(-0.05);
    }
  });
});
