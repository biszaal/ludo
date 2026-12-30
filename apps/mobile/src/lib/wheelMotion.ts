/**
 * How the reward wheel moves: the spin-up, a flick, the landing on the prize the
 * server picked, the pointer and the lights. Pure sums, most of them run every
 * frame on the UI thread; SpinSheet and SpinWheel put them on screen.
 *
 * Angles are degrees, clockwise; speeds are degrees per millisecond, positive
 * clockwise.
 */

import { wheelTarget } from "./spin";

/** The Spin button: a short wind-up, then up to a steady free spin that lasts
 *  until the server has answered (and at least this long). */
export const WIND_UP = { deg: 12, ms: 180 } as const;
export const SPIN_UP = { deg: 110, ms: 320 } as const;
export const FREE_SPEED = 0.75;
export const MIN_FREE_MS = 650;

/** A flick slower than this only nudges the wheel; the rest are kept between
 *  these two, so a gentle one still gets there and a wild one can be followed. */
export const FLICK_MIN = 0.22;
export const FLICK_SLOWEST = 0.6;
export const FLICK_FASTEST = 1.7;
/** A flick is already turning, so it waits less before it may slow down. */
export const MIN_FLICK_MS = 280;

/** Slowing down: 1-(1-t)^SLOWDOWN. It leaves at SLOWDOWN times the average
 *  speed, so a landing timed by that factor starts exactly as fast as the wheel
 *  was already turning, and only ever gets slower. */
export const SLOWDOWN = 2.4;
const LAND_MS = 4900;
export const SETTLE_MS = 420;

export function slowing(t: number): number {
  "worklet";
  return 1 - Math.pow(1 - Math.min(1, t), SLOWDOWN);
}

export interface Landing {
  /** Where it slows to: a touch past the middle of the wedge. */
  past: number;
  ms: number;
  /** Where it settles: the middle. */
  rest: number;
}

/** From `from`, turning at `speed`, onto the middle of `segment`. */
export function landing(segment: number, count: number, from: number, speed: number): Landing {
  "worklet";
  const dir = speed < 0 ? -1 : 1;
  const v = Math.max(0.05, Math.abs(speed));
  const turns = Math.max(1, Math.round((v * LAND_MS) / SLOWDOWN / 360) - 1);
  const rest = wheelTarget(segment, count, from, turns, dir);
  const past = rest + dir * Math.min(5, (360 / count) * 0.12);
  return { past, rest, ms: (Math.abs(past - from) * SLOWDOWN) / v };
}

/** The angle of a touch about the wheel's middle. `x` and `y` run right and down
 *  from it; `lean` is how much shorter the leaning wheel looks than it is. */
export function touchAngle(x: number, y: number, lean: number): number {
  return (Math.atan2(x, -y / lean) * 180) / Math.PI;
}

/** The short way round from one angle to another. */
export function angleStep(from: number, to: number): number {
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}

/** How fast the finger was turning the wheel when it let go, from the last tenth
 *  of a second of it: [time, angle], oldest first. */
export function flickSpeed(track: readonly (readonly [number, number])[], now: number): number {
  const recent = track.filter(([at]) => now - at <= 100);
  const first = recent[0];
  const last = recent.at(-1);
  if (!first || !last || now - first[0] < 8) return 0;
  return (last[1] - first[1]) / (now - first[0]);
}

/** The speed a flick spins at, or null when it is too gentle to count. */
export function spinSpeed(flick: number): number | null {
  if (Math.abs(flick) < FLICK_MIN) return null;
  return Math.sign(flick) * Math.min(FLICK_FASTEST, Math.max(FLICK_SLOWEST, Math.abs(flick)));
}

/** How far a peg is pushing the pointer over, in degrees, the way the wheel
 *  turns: nothing over the middle of a wedge, most just before the peg slips by. */
export function pegPush(rotation: number, count: number, dir: number): number {
  "worklet";
  const step = 360 / count;
  const phase = ((((rotation * dir + step / 2) % step) + step) % step) / step;
  return phase > 0.72 ? ((phase - 0.72) / 0.28) * 15 * dir : 0;
}

/** How far into the slow finish a landing wheel is, 0 to 1: it starts once the
 *  wheel is down to about half the speed it began to slow at. */
export function finishAt(speed: number, began: number): number {
  "worklet";
  if (began <= 0) return 0;
  return Math.min(1, Math.max(0, (0.47 - Math.abs(speed) / began) / 0.23));
}

export interface LightState {
  /** Milliseconds since the window opened. */
  time: number;
  /** Where the running light is, in bulbs. */
  head: number;
  /** 0 at rest, 1 at full speed. */
  speed: number;
  /** The slow finish. */
  dim: number;
  /** Milliseconds since the win, or -1. */
  won: number;
}

/** How bright bulb `i` of `count` should be, 0 to 1. At rest the odd and even
 *  ones trade places; turning, four lights chase each other round with the wheel;
 *  in the finish all but the top go down; on a win they all flash, then breathe. */
export function bulbLevel(i: number, count: number, s: LightState): number {
  "worklet";
  if (s.won >= 0) {
    if (s.won < 2600) return (i + Math.floor(s.won / 130)) % 2 ? 1 : 0.12;
    return 0.55 + 0.45 * Math.sin(s.time * 0.004 + i * Math.PI);
  }
  const rest = 0.5 + 0.5 * Math.sin(s.time * 0.0032 + (i % 2) * Math.PI);
  const run = count / 4;
  const behind = (((s.head - i) % run) + run) % run;
  const chase = 0.06 + 0.94 * Math.exp(-behind * 0.75);
  const fromTop = Math.min(i, count - i) / count;
  return (rest * (1 - s.speed) + chase * s.speed) * (1 - s.dim * 0.75 * Math.min(1, fromTop * 7));
}

/** How far the winning wedge has sprung up, `ms` after the win. */
export function liftAt(ms: number): number {
  "worklet";
  const u = ms / 1000;
  return 1 - Math.exp(-u * 7) * Math.cos(u * 16);
}
