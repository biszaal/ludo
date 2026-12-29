/**
 * How the die is thrown and how it comes to rest: pure numbers off ONE clock.
 *
 * `t` is milliseconds since the landing began and `ms` is how long it lasts
 * (lib/moveTiming's diceLandingMs). The turn, the height and the knock on the
 * table are all read off that one number, so no two of them can drift apart.
 * Chained animations did exactly that to the pawns: each link lost up to a frame
 * (see render/walkPath.ts).
 *
 * A landing, answered at the tap: up for 150 ms, down hard at 400, one small
 * hop, still at 560, and a last squash to 700. Everything is worklet-safe and
 * free of Skia, so it unit-tests in Node.
 */

import type { Vec3 } from "./dieMath";

/** The share of a landing at which the die hits the table. */
export const HIT_AT = 5 / 7;
/** How much of its turning is done by then. The rest happens in the hop. */
const TURNED_AT_HIT = 0.86;
/** How sharply it slows on the way down: a cubic would have it nearly still
 *  before it hits, and a die that lands without tumbling does not look thrown. */
const SLOWING = 1.7;
/** Leaving the table, at the start of a roll. */
const CLIMB_MS = 150;
/** The hop, as a share of the throw. */
const HOP = 0.14;
/** How long the ring the hit knocks out of the table lasts. */
export const KNOCK_MS = 260;

/** How fast `landingTurn` starts, in whole distances per landing. moveTiming
 *  spins a waiting die at this speed, so the answer arriving changes nothing. */
export const LANDING_OPENS_AT = (TURNED_AT_HIT * SLOWING) / HIT_AT;

/** Share of the turning done at share `p` of the landing. */
export function landingTurn(p: number): number {
  "worklet";
  if (p >= 1) return 1;
  if (p < HIT_AT) return TURNED_AT_HIT * (1 - Math.pow(1 - p / HIT_AT, SLOWING));
  return 1 - (1 - TURNED_AT_HIT) * Math.pow(1 - (p - HIT_AT) / (1 - HIT_AT), 3);
}

/** Height while still waiting for a number: up, and staying up. 0 to 1. */
export function waitLift(waited: number): number {
  "worklet";
  const left = 1 - Math.min(1, waited / CLIMB_MS);
  return 1 - left * left;
}

/** Height during the landing, 0 on the table to 1 at the top. `waited` is how
 *  long the die had been in the air before it: one answered on the way up goes
 *  on climbing first. */
export function throwLift(t: number, ms: number, waited: number): number {
  "worklet";
  if (t >= ms) return 0;
  const hit = ms * HIT_AT;
  if (t >= hit) {
    const x = (2 * (t - hit)) / (ms - hit) - 1;
    return HOP * (1 - x * x);
  }
  const top = Math.max(0, CLIMB_MS - waited);
  if (t < top) return waitLift(waited + t);
  const fallen = (t - top) / (hit - top);
  return 1 - fallen * fallen;
}

/** How far the ring has run: 0 at the hit, 1 when there is none to draw. */
export function knockAt(t: number, ms: number): number {
  "worklet";
  const since = t - ms * HIT_AT;
  return since < 0 || since >= KNOCK_MS ? 1 : since / KNOCK_MS;
}

// --- The resting pose --------------------------------------------------------

/** Turned about the rolled face, then tipped back so that two sides show. */
const SPIN = (-24 * Math.PI) / 180;
const TILT = (-37 * Math.PI) / 180;
const CS = Math.cos(SPIN);
const SS = Math.sin(SPIN);
const CT = Math.cos(TILT);
const ST = Math.sin(TILT);

/** Lay a direction down in the resting pose. Applied after the tumble, so at a
 *  whole revolution, where the tumble is no turn at all, this is all there is. */
export function restPose(p: Vec3): Vec3 {
  "worklet";
  const y = p.x * SS + p.y * CS;
  return { x: p.x * CS - p.y * SS, y: y * CT - p.z * ST, z: y * ST + p.z * CT };
}

/** The die's corner radius and dot size, on a face that spans -1 to 1. */
export const FACE_ROUND = 0.3;
export const DOT_R = 0.2;

/** One edge of the die, as a share of the space it is given in the layout. It
 *  is a little bigger than the flat die was, because it is seen at an angle. */
export const DIE_EDGE = 53 / 48;
/** How far the resting die stands out past that space, above and below, as a
 *  share of it. Anything put right under a die has to leave this much room. */
export const DIE_OVERHANG = 0.32;
/** How wide it is, corner to corner, as a share of it. */
export const DIE_WIDTH = 1.37;

/** A ring round the die (RollCue, SixCue): its width before it runs out, just
 *  under the die's own, so that it comes out from behind it. A circle, because the
 *  resting die has corners all the way round. */
export const DIE_RING = 1.35;
/** How much bigger it is when it may not move and has to show all the time. */
export const DIE_RING_STILL = 1.42;

/** The die a player can choose in Settings: the solid one, or the flat, square
 *  face the game had before it (components/FlatDie). */
export type DiceStyle = "3d" | "2d";

/** The room each of them needs round its place in the layout, in shares of its
 *  size. Ask this and not the numbers above, which are the 3D die's alone. */
export const DIE_SHAPE: Record<DiceStyle, {
  overhang: number;
  width: number;
  ring: number;
  ringStill: number;
  /** Corner radius of the ring: half is a circle. */
  ringCorner: number;
}> = {
  "3d": { overhang: DIE_OVERHANG, width: DIE_WIDTH, ring: DIE_RING, ringStill: DIE_RING_STILL, ringCorner: 0.5 },
  "2d": { overhang: 0, width: 1, ring: 1, ringStill: 1.26, ringCorner: 0.22 },
};
