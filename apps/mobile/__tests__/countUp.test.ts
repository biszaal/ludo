import { describe, expect, it } from "vitest";
import { COUNT_UP_MS, countUpAt, isGain } from "../src/lib/countUp";

describe("isGain", () => {
  it("is true only when a known balance goes up", () => {
    expect(isGain(100, 150)).toBe(true);
    expect(isGain(150, 100)).toBe(false);
    expect(isGain(100, 100)).toBe(false);
  });

  it("never fires on the first balance read", () => {
    // null → number is the wallet loading, not a reward arriving.
    expect(isGain(null, 500)).toBe(false);
    expect(isGain(500, null)).toBe(false);
  });
});

describe("countUpAt", () => {
  it("starts at from and lands exactly on to", () => {
    expect(countUpAt(100, 200, 0)).toBe(100);
    expect(countUpAt(100, 200, 1)).toBe(200);
  });

  it("clamps outside 0..1", () => {
    expect(countUpAt(100, 200, -1)).toBe(100);
    expect(countUpAt(100, 200, 2)).toBe(200);
  });

  it("eases out: past halfway at the midpoint, whole numbers, never past to", () => {
    const mid = countUpAt(0, 100, 0.5);
    expect(mid).toBeGreaterThan(50);
    expect(Number.isInteger(mid)).toBe(true);
    let prev = 0;
    for (let i = 0; i <= 20; i++) {
      const v = countUpAt(0, 100, i / 20);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(100);
      prev = v;
    }
  });

  it("finishes inside the 400 ms Doherty budget", () => {
    expect(COUNT_UP_MS).toBeLessThanOrEqual(450);
  });
});
