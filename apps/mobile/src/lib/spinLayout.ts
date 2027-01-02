/**
 * Where everything stands in the full-screen spin window, on any phone or
 * tablet. The wheel takes whatever height the rest leaves it. Pure, so the
 * smallest phones are checked in Node.
 */

/** How much of the wheel's square is the wheel: above and below it there is only
 *  light, which other things may stand on. */
export const WHEEL_AIR = { top: 0.03, bottom: 0.05 } as const;

/** The seven lamps as drawn, before `lampScale`. */
export const LAMPS = { width: 302, height: 44 } as const;

export interface SpinLayout {
  /** The whole window. */
  width: number;
  height: number;
  /** Room at each side. */
  side: number;
  barTop: number;
  titleTop: number;
  /** The wheel's square stage, centred. Wider than the screen on a tall phone:
   *  only its light runs off the edges. */
  wheel: number;
  wheelTop: number;
  /** The lamps and their line, and the room they have above the note. */
  lampsTop: number;
  lampsHeight: number;
  lampScale: number;
  /** Type size of the line under the lamps. */
  streakText: number;
  /** The hint, the prize, or when the next spin comes. */
  noteTop: number;
  noteHeight: number;
  button: number;
  buttonTop: number;
  buttonSide: number;
  /** A short screen: smaller type, less air. */
  tight: boolean;
}

export function spinLayout(width: number, height: number, insetTop: number, insetBottom: number): SpinLayout {
  const tight = height - insetTop - insetBottom < 640;
  const column = Math.min(width, 520);
  const side = (width - column) / 2 + (tight ? 14 : 20);
  const barTop = insetTop + (tight ? 4 : 10);
  const titleTop = barTop + 44 + (tight ? 0 : 10);
  const titleHeight = tight ? 34 + 4 + 27 : 44 + 8 + 27;
  const button = tight ? 52 : 64;
  const buttonTop = height - Math.max(insetBottom, 12) - (tight ? 8 : 14) - button - 5;
  const noteHeight = tight ? 58 : 66;
  const noteTop = buttonTop - (tight ? 4 : 10) - noteHeight;
  // A tablet is held further away. On its side a small one has no height to give.
  const large = width >= 700 && !tight;
  const lampsHeight = tight ? 84 : large ? 122 : 94;
  const lampsTop = noteTop - lampsHeight;
  // What is left, and the wheel that fills it.
  const from = titleTop + titleHeight + (tight ? 2 : 8);
  const free = lampsTop - 8 - from;
  const wheel = Math.floor(Math.min(free / (1 - WHEEL_AIR.top - WHEEL_AIR.bottom), width * 1.12, 640));
  const seen = wheel * (1 - WHEEL_AIR.top - WHEEL_AIR.bottom);
  const wheelTop = from + (free - seen) / 2 - wheel * WHEEL_AIR.top;
  return {
    width,
    height,
    side,
    barTop,
    titleTop,
    wheel,
    wheelTop,
    lampsTop,
    lampsHeight,
    lampScale: Math.min(large ? 1.45 : 1.1, (width - 16) / LAMPS.width),
    streakText: large ? 23 : 18,
    noteTop,
    noteHeight,
    button,
    buttonTop,
    buttonSide: (width - Math.min(column - 40, 420)) / 2,
    tight,
  };
}
