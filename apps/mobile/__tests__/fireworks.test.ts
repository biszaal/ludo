import { describe, expect, it } from "vitest";
import { BURST_COUNT, LIGHT_SHOW, SPARKS_PER_BURST, burstProgress, planFireworks } from "../src/lib/fireworks";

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
  it("keeps clear of the winner's name and the line under it", () => {
    // The name sits near y 0.36 of the screen; a burst centre must stay above
    // the band so its sparks frame the avatar instead of covering the text.
    for (const b of plan) expect(b.y).toBeLessThanOrEqual(844 * 0.25);
  });
  it("can run on the UI thread", () => {
    // useDerivedValue calls burstProgress from a worklet. Without the directive
    // Reanimated throws on the UI thread and the app aborts on the win screen,
    // which no logic test catches, so check the directive itself.
    expect(burstProgress.toString()).toContain("worklet");
  });
  it("has a small show for weak phones: fewer bursts, fewer sparks, same places", () => {
    const small = planFireworks(390, 844, 4, () => 0.5, LIGHT_SHOW);
    expect(small).toHaveLength(LIGHT_SHOW.bursts);
    for (const b of small) expect(b.sparks).toHaveLength(LIGHT_SHOW.sparks);
    const drawn = LIGHT_SHOW.bursts * LIGHT_SHOW.sparks;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThanOrEqual((BURST_COUNT * SPARKS_PER_BURST) / 4);
    expect(small[0]).toMatchObject({ x: plan[0]!.x, y: plan[0]!.y, start: plan[0]!.start });
  });
  it("progress clamps", () => {
    const b = { start: 0.2, end: 0.6 };
    expect(burstProgress(0, b)).toBe(0);
    expect(burstProgress(0.4, b)).toBeCloseTo(0.5);
    expect(burstProgress(1, b)).toBe(1);
  });
});
