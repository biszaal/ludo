/**
 * The throw, the hit, the hop and the stop: every number the die is drawn from
 * during a landing, read off one clock (render/dieRoll.ts).
 *
 * What these pin is what a player would see go wrong: a die that jumps, one
 * that changes speed when the answer arrives (which reads as a second roll),
 * and one that stops anywhere but on its resting pose.
 */

import { describe, expect, it } from "vitest";
import { DICE_LANDING_MS, DICE_ROLL_MS, DICE_SETTLE_MS, DICE_SPIN_REV_PER_MS, diceLandingMs, diceLandingTarget } from "../src/lib/moveTiming";
import { cubeFaces, rotateVec } from "../src/render/dieMath";
import {
  DIE_EDGE,
  DIE_OVERHANG,
  DIE_RING,
  DIE_RING_STILL,
  DIE_SHAPE,
  DIE_WIDTH,
  FACE_ROUND,
  HIT_AT,
  KNOCK_MS,
  knockAt,
  landingTurn,
  restPose,
  throwLift,
  waitLift,
} from "../src/render/dieRoll";

const HIT = DICE_LANDING_MS * HIT_AT;
/** Largest change between neighbouring samples `step` ms apart. */
function biggestStep(f: (t: number) => number, from: number, to: number, step = 1): number {
  let worst = 0;
  for (let t = from; t < to; t += step) worst = Math.max(worst, Math.abs(f(t + step) - f(t)));
  return worst;
}

describe("the turn of a landing", () => {
  it("runs from nothing to the whole distance, and never backwards", () => {
    expect(landingTurn(0)).toBe(0);
    expect(landingTurn(1)).toBeCloseTo(1, 12);
    for (let p = 0; p < 1; p += 0.01) expect(landingTurn(p + 0.01)).toBeGreaterThanOrEqual(landingTurn(p));
  });

  it("has no jump at the hit", () => {
    expect(biggestStep((t) => landingTurn(t / DICE_LANDING_MS), 0, DICE_LANDING_MS)).toBeLessThan(0.01);
  });

  it("opens at exactly the speed the die was waiting at", () => {
    // Whatever phase the answer arrives at. A step in speed here is what players
    // called "it rolls twice".
    for (const phi of [0, 0.25, 0.5, 0.999, 4.2]) {
      const ms = diceLandingMs(phi);
      const turned = (diceLandingTarget(phi) - phi) * landingTurn(0.01 / ms);
      expect(turned / 0.01).toBeCloseTo(DICE_SPIN_REV_PER_MS, 6);
    }
  });
});

describe("the height of a throw", () => {
  it("leaves the table, comes down on the hit, hops once and stays down", () => {
    const lift = (t: number) => throwLift(t, DICE_LANDING_MS, 0);
    expect(lift(0)).toBe(0);
    expect(Math.max(...Array.from({ length: 400 }, (_, t) => lift(t)))).toBeCloseTo(1, 3);
    expect(lift(HIT)).toBeCloseTo(0, 6);
    const hop = lift((HIT + DICE_LANDING_MS) / 2);
    expect(hop).toBeGreaterThan(0.1);
    expect(hop).toBeLessThan(0.2);
    for (const t of [DICE_LANDING_MS, DICE_LANDING_MS + 1, DICE_ROLL_MS, 1e9]) expect(lift(t)).toBe(0);
  });

  it("never jumps, however long the die had been waiting", () => {
    for (const waited of [0, 40, 149, 150, 900, 5000]) {
      const ms = diceLandingMs(waited * DICE_SPIN_REV_PER_MS);
      expect(biggestStep((t) => throwLift(t, ms, waited), 0, ms + DICE_SETTLE_MS)).toBeLessThan(0.03);
      // …and picks up exactly where the wait left it.
      expect(throwLift(0, ms, waited)).toBeCloseTo(waitLift(waited), 9);
    }
  });

  it("climbs once while waiting and then holds", () => {
    expect(waitLift(0)).toBe(0);
    expect(waitLift(150)).toBe(1);
    expect(waitLift(9000)).toBe(1);
  });
});

describe("arriving", () => {
  it("knocks the table from the hit, and is over before the roll is", () => {
    for (const phi of [0, 0.5, 0.999, 3.01]) {
      const ms = diceLandingMs(phi);
      const hit = ms * HIT_AT;
      expect(knockAt(hit - 1, ms)).toBe(1);
      expect(knockAt(hit, ms)).toBe(0);
      expect(knockAt(hit + KNOCK_MS, ms)).toBe(1);
      expect(hit + KNOCK_MS).toBeLessThanOrEqual(ms + DICE_SETTLE_MS);
    }
  });
});

describe("the resting pose", () => {
  it("shows the rolled face first, and exactly two others", () => {
    for (let value = 1; value <= 6; value++) {
      const seen = cubeFaces(value)
        .map((f) => ({ value: f.value, z: restPose(f.n).z }))
        .filter((f) => f.z < -0.06)
        .sort((a, b) => a.z - b.z);
      expect(seen).toHaveLength(3);
      expect(seen[0]!.value).toBe(value);
      // Clearly first: the others are seen side-on.
      expect(seen[0]!.z).toBeLessThan(seen[1]!.z - 0.2);
    }
  });

  it("is where every whole revolution ends", () => {
    const n = { x: 0, y: 0, z: -1 };
    for (const phi of [1, 2, 7]) {
      const turned = rotateVec(n, 4 * Math.PI * phi, -2 * Math.PI * phi, 0.4 * Math.sin(2 * Math.PI * phi));
      const at = restPose(turned);
      const still = restPose(n);
      expect(at.x).toBeCloseTo(still.x, 9);
      expect(at.y).toBeCloseTo(still.y, 9);
      expect(at.z).toBeCloseTo(still.z, 9);
    }
  });

  it("keeps lengths, so the die never swells or shears as it settles", () => {
    const v = restPose({ x: 0.3, y: -0.5, z: 0.8 });
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(Math.hypot(0.3, -0.5, 0.8), 12);
  });
});

describe("the room round a resting die", () => {
  /** How far the resting die reaches from its middle, in shares of `size`. */
  const reach = (() => {
    const inner = 1 - FACE_ROUND;
    const most = { any: 0, up: 0, side: 0 };
    for (const x of [-inner, inner]) for (const y of [-inner, inner]) for (const z of [-inner, inner]) {
      const p = restPose({ x, y, z });
      const share = (d: number) => ((d + FACE_ROUND) * DIE_EDGE) / 2;
      most.any = Math.max(most.any, share(Math.hypot(p.x, p.y)));
      most.up = Math.max(most.up, share(Math.abs(p.y)));
      most.side = Math.max(most.side, share(Math.abs(p.x)));
    }
    return most;
  })();

  it("is what the layout is told to leave", () => {
    expect(0.5 + DIE_OVERHANG).toBeGreaterThanOrEqual(reach.up);
    expect(0.5 + DIE_OVERHANG).toBeLessThan(reach.up + 0.04);
    expect(DIE_WIDTH / 2).toBeGreaterThanOrEqual(reach.side);
    expect(DIE_WIDTH / 2).toBeLessThan(reach.side + 0.04);
  });

  it("a ring that runs out sets off from behind the die", () => {
    expect(DIE_RING / 2).toBeLessThanOrEqual(reach.side);
    expect(DIE_RING / 2).toBeGreaterThan(reach.side - 0.04);
  });

  it("a ring that may not move is clear of the die all the way round", () => {
    // Its inner edge: SixCue's line, the thicker of the two, is 0.07 wide and
    // drawn inwards from the outline.
    expect((DIE_RING / 2 - 0.07) * DIE_RING_STILL).toBeGreaterThan(reach.any);
  });
});

describe("the room round the 2D die", () => {
  // One square face, exactly as big as its place in the layout.
  const flat = DIE_SHAPE["2d"];

  it("is none at all", () => {
    expect([flat.overhang, flat.width]).toEqual([0, 1]);
  });

  it("gives it a ring that starts on its edge, and a still one clear of it", () => {
    expect(flat.ring).toBe(1);
    expect((flat.ring / 2 - 0.07) * flat.ringStill).toBeGreaterThan(0.5);
  });
});
