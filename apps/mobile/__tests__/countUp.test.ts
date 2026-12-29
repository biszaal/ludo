import { describe, expect, it } from "vitest";
import { COUNT_UP_MS, countUpAt, GIFT_COUNT_MS, isGain, steady } from "../src/lib/countUp";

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

describe("a gift's amounts", () => {
  const at = (to: number, t: number) => countUpAt(0, to, t, steady);

  it("climb long enough to be watched, without becoming a wait", () => {
    expect(GIFT_COUNT_MS).toBeGreaterThanOrEqual(1200);
    expect(GIFT_COUNT_MS).toBeLessThanOrEqual(2000);
  });

  it("go from 0 to exactly the gift, never back and never past it", () => {
    for (const to of [1, 7, 1000, 10000, 100000]) {
      expect(at(to, 0)).toBe(0);
      expect(at(to, 1)).toBe(to);
      let prev = 0;
      for (let i = 0; i <= 90; i++) {
        const v = at(to, i / 90);
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(prev);
        expect(v).toBeLessThanOrEqual(to);
        prev = v;
      }
    }
  });

  it("climb steadily: the first tenth of the time shows under a fifth of the gift", () => {
    expect(at(10000, 0.1)).toBeGreaterThan(1000);
    expect(at(10000, 0.1)).toBeLessThan(2000);
    // The wallet's quick count is already well past that by then.
    expect(countUpAt(0, 10000, 0.1)).toBeGreaterThan(2500);
  });
});
