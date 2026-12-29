/**
 * Guards the tumbling die's 3D math: a standard die layout (opposite faces sum
 * to 7), a rotation that really is orthonormal, and the affine matrices that
 * map face-local pips onto the screen. If these drift the roll can land showing
 * the wrong number.
 */

import { describe, it, expect } from "vitest";
import {
  cubeFaces,
  faceMatrix,
  faceValues,
  lambert,
  rotateScaleAbout,
  rotateVec,
  sidesTurn,
  swirlPoints,
  tumbleFaceValue,
  type Vec3,
} from "../src/render/dieMath";

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 10);

describe("faceValues", () => {
  it("keeps the rolled value on the front face", () => {
    for (let v = 1; v <= 6; v++) expect(faceValues(v).front).toBe(v);
  });

  it("makes every opposite pair sum to 7", () => {
    for (let v = 1; v <= 6; v++) {
      const f = faceValues(v);
      expect(f.front + f.back).toBe(7);
      expect(f.left + f.right).toBe(7);
      expect(f.top + f.bottom).toBe(7);
    }
  });

  it("uses each value exactly once", () => {
    for (let v = 1; v <= 6; v++) {
      const f = faceValues(v);
      const all = [f.front, f.back, f.left, f.right, f.top, f.bottom].sort();
      expect(all).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });
});

describe("one real die", () => {
  // It used to be six different ones. The four sides were dealt out in counting
  // order for each number, so the two you can see were always a 6, a 5 or a 4,
  // and some numbers came out as the mirror image of others.
  const NUMBERS = [1, 2, 3, 4, 5, 6];
  const TURNS = [0, 1, 2, 3];
  const facing = (top: number, turn: number, value: number) => cubeFaces(top, turn).find((f) => f.value === value)!.n;

  it("has the same numbers next to each other whatever it lands on", () => {
    // 1, 2 and 3 run anticlockwise round the corner they share, as on most dice
    // sold. Mirrored, they would run the other way and this would be -1.
    for (const top of NUMBERS) for (const turn of TURNS) {
      const [a, b, c] = [1, 2, 3].map((v) => facing(top, turn, v)) as [Vec3, Vec3, Vec3];
      const corner = a.x * (b.y * c.z - b.z * c.y) + a.y * (b.z * c.x - b.x * c.z) + a.z * (b.x * c.y - b.y * c.x);
      expect(corner, `${top} on top, turn ${turn}`).toBe(1);
    }
  });

  it("keeps the rolled number on top, and opposite sides adding up to 7, in every turn", () => {
    for (const top of NUMBERS) for (const turn of TURNS) {
      const f = faceValues(top, turn);
      expect([f.front, f.front + f.back, f.left + f.right, f.top + f.bottom]).toEqual([top, 7, 7, 7]);
      expect([f.front, f.back, f.left, f.right, f.top, f.bottom].sort()).toEqual(NUMBERS);
    }
  });

  it("can lie four ways round, so every number but the hidden one gets its turn in view", () => {
    for (const top of NUMBERS) {
      const seen = TURNS.map((turn) => faceValues(top, turn)).map((f) => `${f.left}${f.bottom}`);
      expect(new Set(seen).size).toBe(4);
      expect([...new Set(seen.join(""))].sort()).toEqual(NUMBERS.filter((v) => v !== top && v !== 7 - top).map(String));
    }
  });
});

describe("which way round a roll lies", () => {
  it("is settled by the roll, so the die lies the same if it is drawn again", () => {
    for (let roll = 0; roll < 50; roll++) {
      expect(sidesTurn(roll)).toBe(sidesTurn(roll));
      expect([0, 1, 2, 3]).toContain(sidesTurn(roll));
    }
  });

  it("goes through all four in any seven of your rolls, at a table of any size", () => {
    // With four players yours is every fourth roll. Counting the turns off one
    // by one would show you the same two sides all game.
    for (const seats of [1, 2, 3, 4]) for (let first = 1; first <= seats; first++) {
      const mine = Array.from({ length: 100 }, (_, i) => sidesTurn(first + i * seats));
      for (let i = 0; i + 7 <= mine.length; i++) {
        const seven = mine.slice(i, i + 7);
        expect(new Set(seven).size, `${seats} players, seat ${first}, from roll ${i}`).toBe(4);
        expect(seven[0] === seven[1] && seven[1] === seven[2]).toBe(false);
      }
    }
  });
});

describe("cubeFaces", () => {
  it("builds six faces whose axes are orthonormal", () => {
    for (const face of cubeFaces(3)) {
      const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
      close(dot(face.n, face.u), 0);
      close(dot(face.n, face.v), 0);
      close(dot(face.u, face.v), 0);
      close(dot(face.n, face.n), 1);
      close(dot(face.u, face.u), 1);
      close(dot(face.v, face.v), 1);
    }
  });

  it("puts the rolled value toward the camera (front face, normal -z)", () => {
    const front = cubeFaces(5).find((f) => f.n.z === -1)!;
    expect(front.value).toBe(5);
  });
});

describe("rotateVec", () => {
  const p: Vec3 = { x: 0.3, y: -0.7, z: 0.5 };

  it("is the identity at zero angles", () => {
    const r = rotateVec(p, 0, 0, 0);
    close(r.x, p.x);
    close(r.y, p.y);
    close(r.z, p.z);
  });

  it("returns after a full turn on every axis", () => {
    const r = rotateVec(p, 2 * Math.PI, 2 * Math.PI, 2 * Math.PI);
    close(r.x, p.x);
    close(r.y, p.y);
    close(r.z, p.z);
  });

  it("preserves length (pure rotation)", () => {
    const r = rotateVec(p, 1.1, -0.4, 2.7);
    close(Math.hypot(r.x, r.y, r.z), Math.hypot(p.x, p.y, p.z));
  });

  it("flips the front normal to the back after a half X turn", () => {
    const r = rotateVec({ x: 0, y: 0, z: -1 }, Math.PI, 0, 0);
    close(r.z, 1);
  });
});

describe("whole-turn offsets (the airborne hold's spin)", () => {
  // Dice.tsx keeps the die rolling while the server's value is in flight by
  // adding WHOLE turns to the tumble's x/y angles — the arc parks at its apex,
  // so those turns are the only thing still moving. It relies on such an offset
  // being exactly the identity at ANY base angle, not just at zero: the hold
  // unwinds to a whole number as the cube goes flat, and if that were not a
  // no-op the die would land tilted or showing the wrong face.
  it("leaves every face axis where it was, at any base angle", () => {
    const [ax, ay, az] = [1.37, -0.62, 0.24];
    for (const turns of [1, 2, 5]) {
      const k = turns * 2 * Math.PI;
      // Both signs: the y angle carries the tumble's direction (seed-dependent).
      for (const ky of [k, -k]) {
        for (const face of cubeFaces(4)) {
          for (const v of [face.n, face.u, face.v]) {
            const base = rotateVec(v, ax, ay, az);
            const spun = rotateVec(v, ax + k, ay + ky, az);
            close(spun.x, base.x);
            close(spun.y, base.y);
            close(spun.z, base.z);
          }
        }
      }
    }
  });
});

describe("lambert", () => {
  it("stays within 0..1 and lights the camera-facing face the most", () => {
    const faces = cubeFaces(1);
    const values = faces.map((f) => lambert(f.n));
    for (const b of values) {
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
    }
    const front = lambert({ x: 0, y: 0, z: -1 });
    for (const b of values) expect(front).toBeGreaterThanOrEqual(b);
  });
});

describe("faceMatrix", () => {
  it("maps face-local corners through unrotated axes to the screen", () => {
    // Front face at identity: local (1,1) should land h right and h down of center.
    const m = faceMatrix({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, 20, 100, 200);
    const apply = (x: number, y: number) => ({
      x: m[0]! * x + m[1]! * y + m[2]!,
      y: m[3]! * x + m[4]! * y + m[5]!,
    });
    close(apply(0, 0).x, 100);
    close(apply(0, 0).y, 200);
    close(apply(1, 1).x, 120);
    close(apply(1, 1).y, 220);
  });
});

describe("rotateScaleAbout", () => {
  const apply = (m: number[], x: number, y: number) => ({
    x: m[0]! * x + m[1]! * y + m[2]!,
    y: m[3]! * x + m[4]! * y + m[5]!,
  });

  it("is the identity at zero rotation and unit scale", () => {
    const m = rotateScaleAbout(0, 1, 1, 50, 60);
    close(apply(m, 12, 34).x, 12);
    close(apply(m, 12, 34).y, 34);
  });

  it("keeps the pivot fixed under rotation and scale", () => {
    const m = rotateScaleAbout(0.8, 1.3, 0.7, 50, 60);
    close(apply(m, 50, 60).x, 50);
    close(apply(m, 50, 60).y, 60);
  });

  it("scales distances from the pivot per axis", () => {
    const m = rotateScaleAbout(0, 2, 0.5, 10, 10);
    close(apply(m, 20, 10).x, 30); // 10 right of pivot doubles
    close(apply(m, 10, 20).y, 15); // 10 below pivot halves
  });
});

/**
 * A tumbling die must never let the player read a number the server has not
 * sent yet.
 *
 * REPORTED: "the die rolls and lands on 1 before rolling again and getting the
 * actual number." The lap machinery already guarantees the die never STOPS on a
 * placeholder — but stopping was never the problem. Each lap's rotation eases
 * out to identity, so the camera face is face-on and plainly readable for the
 * tail of EVERY lap, landing or not. With the cube laid out around `value ?? 1`
 * and its pips painted, that tail reads as a rolled 1.
 *
 * The numbers below are the ones Dice.tsx actually animates: `back = (1-t)^3`
 * scaled by TUMBLE_TURNS_X[0] = 2 whole turns.
 */
describe("the tumbling placeholder", () => {
  /** Rotation still to unwind at `t` through a lap — Dice.tsx's own curve. */
  const back = (t: number) => (1 - t) * (1 - t) * (1 - t);
  /** How far off camera-on the landing face is, in degrees, at `t`. */
  const degreesOff = (t: number) => Math.abs(2 * back(t) * 360) % 360;

  it("is face-on and readable well before a lap ends", () => {
    // This is the fact that makes a placeholder dangerous. If this ever stops
    // being true the bug below cannot happen — but it is true, by design: the
    // ease-out exists so a landing is legible.
    expect(degreesOff(0.7)).toBeLessThan(20);
    expect(degreesOff(0.8)).toBeLessThan(10);
    expect(degreesOff(1)).toBeCloseTo(0);
  });

  it("paints no number at all while the roll is unanswered", () => {
    // The guard Dice.tsx has documented since c4450a5 and never implemented:
    // "Blank while the roll is still waiting on its number ... the die is never
    // seen decelerating onto a placeholder."
    expect(tumbleFaceValue(null)).toBeNull();
  });

  it("paints the real number once it is known", () => {
    for (const v of [1, 2, 3, 4, 5, 6]) expect(tumbleFaceValue(v)).toBe(v);
  });

  it("never lets a waiting die be mistaken for a rolled one", () => {
    // The whole bug in one line: a waiting die and a die that genuinely rolled
    // a 1 must not look the same at the readable end of a lap.
    expect(tumbleFaceValue(null)).not.toBe(tumbleFaceValue(1));
  });
});

/**
 * The mark a tumbling die wears while it has no number.
 *
 * Painting nothing was the first answer to the placeholder problem and only got
 * half of it: a spinning cube with no markings reads as a blank block, not a
 * die — reported as "the die looks blank while it waits for the server". The
 * swirl is what the resting face already shows for "not rolled yet", so the
 * tumbling faces wear the same thing. What it must never be is mistakable for a
 * value, which is the property the placeholder failed.
 */
describe("swirlPoints", () => {
  it("stays inside the face it is drawn on", () => {
    // Face-local units: a face spans 2, so nothing may exceed 1 from centre or
    // it bleeds over the cube's edge onto its neighbours.
    for (const pt of swirlPoints()) {
      expect(Math.hypot(pt.x, pt.y)).toBeLessThanOrEqual(1);
    }
  });

  it("spirals outward from the middle", () => {
    const pts = swirlPoints();
    expect(Math.hypot(pts[0]!.x, pts[0]!.y)).toBeCloseTo(0, 6);
    const last = pts[pts.length - 1]!;
    expect(Math.hypot(last.x, last.y)).toBeGreaterThan(0.5);
    // Monotonic, so it reads as one continuous coil rather than a scribble.
    let prev = -1;
    for (const pt of pts) {
      const r = Math.hypot(pt.x, pt.y);
      expect(r).toBeGreaterThanOrEqual(prev);
      prev = r;
    }
  });

  it("draws enough points to look like a curve", () => {
    expect(swirlPoints().length).toBeGreaterThan(20);
    expect(swirlPoints(8)).toHaveLength(9);
  });
});
