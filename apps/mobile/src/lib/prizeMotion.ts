/**
 * How the mystery box moves: it rocks while it waits, shakes hard, then throws
 * its lid off. Pure, so it is tested in Node.
 */

/** From the tap to still again, and how far in the lid comes off. */
export const BOX_OPEN_MS = 1150;
export const BOX_BURST_MS = 420;
const BURST = BOX_BURST_MS / BOX_OPEN_MS;

/** The lean, in degrees, of a box waiting to be opened: two quick rocks, then a
 *  rest. `t` runs 0 to 1 and starts again. */
export function rockAt(t: number): number {
  "worklet";
  if (t <= 0 || t >= 0.42) return 0;
  const u = t / 0.42;
  return 6 * Math.sin(u * Math.PI * 6) * Math.sin(u * Math.PI);
}

export interface BoxPose {
  /** Degrees. */
  shake: number;
  /** Squash and stretch. */
  wide: number;
  tall: number;
  /** The lid, in box widths from where it sat. */
  lid: { x: number; y: number; turn: number; opacity: number };
  /** The flash as it opens, 0 to 1; 0 is none yet. */
  flash: number;
}

/** The box `t` of the way through opening (0 shut, 1 open and still). */
export function boxAt(t: number): BoxPose {
  "worklet";
  if (t < BURST) {
    // Winding up: a growing shake, pressed down just before the lid goes.
    const u = Math.max(0, t) / BURST;
    const press = 0.14 * u * u;
    return { shake: 5 * u * Math.sin(u * Math.PI * 10), wide: 1 + press * 0.6, tall: 1 - press, lid: { x: 0, y: 0, turn: 0, opacity: 1 }, flash: 0 };
  }
  const u = Math.min(1, (t - BURST) / (1 - BURST));
  const settle = Math.exp(-5 * u) * Math.cos(u * 14) * (1 - u);
  const up = 1 - (1 - u) * (1 - u);
  return {
    shake: 0,
    wide: 1 - 0.08 * settle,
    tall: 1 + 0.13 * settle,
    lid: { x: 0.42 * u, y: -1.15 * up, turn: 62 * u, opacity: u < 0.55 ? 1 : Math.max(0, 1 - (u - 0.55) / 0.4) },
    flash: Math.min(1, u * 1.7),
  };
}
