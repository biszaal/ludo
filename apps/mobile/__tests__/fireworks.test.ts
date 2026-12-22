import { describe, expect, it } from "vitest";
import { BURST_COUNT, SPARKS_PER_BURST, burstProgress, planFireworks } from "../src/lib/fireworks";

describe("fireworks plan", () => {
  const plan = planFireworks(390, 844, 4, () => 0.5);
  it("has the fixed number of bursts and sparks", () => {
    expect(plan).toHaveLength(BURST_COUNT);
    for (const b of plan) expect(b.sparks).toHaveLength(SPARKS_PER_BURST);
  });
  it("keeps every burst on screen and inside the timeline", () => {
    for (const b of plan) {
      expect(b.x - b.radius).toBeGreaterThanOrEqual(-1);
      expect(b.x + b.radius).toBeLessThanOrEqual(391);
      expect(b.y).toBeLessThan(844 * 0.5);
      expect(b.end).toBeLessThanOrEqual(1);
    }
  });
  it("sizes by the short side on a tablet", () => {
    expect(planFireworks(1024, 768, 4)[0]!.radius).toBeCloseTo(768 * 0.22);
  });
  it("progress clamps", () => {
    const b = { start: 0.2, end: 0.6 };
    expect(burstProgress(0, b)).toBe(0);
    expect(burstProgress(0.4, b)).toBeCloseTo(0.5);
    expect(burstProgress(1, b)).toBe(1);
  });
});
