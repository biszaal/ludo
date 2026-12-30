/**
 * The reward wheel's movement. The prize is the server's; what matters here is
 * that the wheel always stops on it, and never jumps or speeds up on the way.
 */
import { describe, expect, it } from "vitest";
import {
  angleStep,
  bulbLevel,
  finishAt,
  flickSpeed,
  FLICK_FASTEST,
  FLICK_SLOWEST,
  FREE_SPEED,
  landing,
  liftAt,
  pegPush,
  slowing,
  spinSpeed,
  touchAngle,
} from "../src/lib/wheelMotion";

const under = (rotation: number, count: number) => ((Math.round((-rotation / 360) * count) % count) + count) % count;

describe("landing", () => {
  const speeds = [FREE_SPEED, FLICK_SLOWEST, FLICK_FASTEST, -FLICK_SLOWEST, -1.1, -FLICK_FASTEST];

  it("stops on the wedge it was given, from anywhere, at any speed, either way", () => {
    for (const count of [5, 8, 9, 10, 12])
      for (let seg = 0; seg < count; seg++)
        for (const from of [0, 98.4, 1234.5, -777])
          for (const v of speeds) {
            const l = landing(seg, count, from, v);
            expect(under(l.rest, count)).toBe(seg);
            expect(under(l.past, count)).toBe(seg); // the overshoot stays on it too
            expect(Math.sign(l.rest - from)).toBe(Math.sign(v));
          }
  });

  it("takes over at the speed the wheel had, and only slows from there", () => {
    for (const v of speeds) {
      const { past, ms } = landing(3, 9, 50, v);
      const at = (t: number) => 50 + (past - 50) * slowing(t / ms);
      let before = Math.abs(v);
      for (let t = 0; t < ms; t += 16) {
        const now = Math.abs(at(t + 16) - at(t)) / 16;
        expect(now).toBeLessThanOrEqual(before + 1e-6);
        if (t === 0) expect(now).toBeGreaterThan(Math.abs(v) * 0.98);
        before = now;
      }
    }
  });

  it("takes about three to six seconds", () => {
    for (const v of speeds)
      for (let seg = 0; seg < 9; seg++) {
        const { ms } = landing(seg, 9, 11, v);
        expect(ms).toBeGreaterThan(2800);
        expect(ms).toBeLessThan(6500);
      }
  });

  it("turns further for a harder flick", () => {
    const far = (v: number) => Math.abs(landing(0, 9, 0, v).rest);
    expect(far(1.7)).toBeGreaterThan(far(1.1));
    expect(far(1.1)).toBeGreaterThan(far(0.6));
  });
});

describe("a flick", () => {
  it("reads the finger's angle clockwise from the top, allowing for the lean", () => {
    expect(touchAngle(0, -10, 0.9)).toBeCloseTo(0);
    expect(touchAngle(10, 0, 0.9)).toBeCloseTo(90);
    expect(touchAngle(0, 9, 0.9)).toBeCloseTo(180);
    expect(touchAngle(-10, 0, 0.9)).toBeCloseTo(-90);
    expect(touchAngle(10, -9, 0.9)).toBeCloseTo(45);
  });

  it("goes the short way across the bottom of the wheel", () => {
    expect(angleStep(175, -175)).toBeCloseTo(10);
    expect(angleStep(-175, 175)).toBeCloseTo(-10);
    expect(angleStep(10, 40)).toBeCloseTo(30);
  });

  it("measures only the last moments, so a finger that stopped first does not spin it", () => {
    expect(flickSpeed([[0, 0], [16, 10], [32, 20], [48, 30]], 50)).toBeCloseTo(0.6);
    expect(flickSpeed([[0, 0], [16, 60], [32, 120]], 400)).toBe(0);
    expect(flickSpeed([], 10)).toBe(0);
  });

  it("ignores a nudge and keeps the rest between the two limits, either way", () => {
    expect(spinSpeed(0.1)).toBeNull();
    expect(spinSpeed(-0.21)).toBeNull();
    expect(spinSpeed(0.3)).toBe(FLICK_SLOWEST);
    expect(spinSpeed(-0.9)).toBe(-0.9);
    expect(spinSpeed(-5)).toBe(-FLICK_FASTEST);
  });
});

describe("the pointer", () => {
  it("hangs straight over the middle of a wedge and leans the way the wheel turns", () => {
    expect(pegPush(0, 8, 1)).toBe(0);
    expect(pegPush(landing(3, 8, 0, 0.75).rest, 8, 1)).toBe(0);
    expect(pegPush(20.5, 8, 1)).toBeGreaterThan(10);
    expect(pegPush(23.5, 8, 1)).toBe(0); // the peg has gone by
    expect(pegPush(-20.5, 8, -1)).toBeLessThan(-10);
  });
});

describe("the slow finish", () => {
  it("waits for the wheel to be slowing, and is complete before it stops", () => {
    expect(finishAt(0.75, 0)).toBe(0); // free spin
    expect(finishAt(0.75, 0.75)).toBe(0);
    expect(finishAt(0.1, 0.75)).toBe(1);
    expect(finishAt(-0.2, 0.6)).toBeGreaterThan(0);
  });
});

describe("the lights", () => {
  const rest = { time: 400, head: 0, speed: 0, dim: 0, won: -1 };
  const levels = (s: typeof rest) => Array.from({ length: 20 }, (_, i) => bulbLevel(i, 20, s));

  it("always stay between off and full", () => {
    for (const s of [rest, { ...rest, speed: 1, head: -7.3 }, { ...rest, speed: 0.5, dim: 1 }, { ...rest, won: 900 }, { ...rest, won: 9000 }])
      for (const v of levels(s)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
  });

  it("trade places at rest, and chase with four heads while it turns", () => {
    const [a, b] = levels(rest);
    expect(a! + b!).toBeCloseTo(1);
    const run = levels({ ...rest, speed: 1, head: 12 });
    expect(run.map((v, i) => (v > 0.95 ? i : -1)).filter((i) => i >= 0)).toEqual([2, 7, 12, 17]);
  });

  it("go down in the finish, all but the top", () => {
    const [top, , , , , side] = levels({ ...rest, dim: 1, time: 0 });
    expect(top).toBeCloseTo(0.5);
    expect(side).toBeCloseTo(0.125);
  });
});

it("the winning wedge springs up past its height and rests there", () => {
  expect(liftAt(0)).toBe(0);
  expect(Math.max(...Array.from({ length: 60 }, (_, i) => liftAt(i * 16)))).toBeGreaterThan(1.1);
  expect(liftAt(1500)).toBeCloseTo(1, 2);
});
