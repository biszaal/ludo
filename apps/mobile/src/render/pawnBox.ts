/**
 * How big the pawn stands and where its pictures go. Skia-free, so the board's
 * tap rule and the tests can ask too.
 *
 * Everything hangs off `r`, the radius a board spot is given (0.4 of a cell,
 * less when pawns share one): the size every pawn in the app is placed by.
 */

import { PAWN_LIGHT } from "./pieceLight";

/** One cell of the light, in `r`s. Chosen in the preview as "Medium": tall
 *  enough to stand up off the board, short enough that two pawns of a colour on
 *  neighbouring squares keep their heads apart. */
const UNIT_R = 2.1;
/** The foot stands this far below the middle of the spot, in `r`s. */
const FOOT_R = 0.325;
/** Top of the head to the foot, in cells of the light: a head at 1.08 with a
 *  radius of 0.278, seen from 34 degrees above. */
const TALL = 1.08 * Math.cos((34 * Math.PI) / 180) + 0.278;

/** How far the top of a standing pawn's head is above the middle of its spot. */
export const HEAD_ABOVE_R = TALL * UNIT_R - FOOT_R;
/** How far the front of its base comes below the middle of its spot. */
export const BASE_BELOW_R = FOOT_R + 0.405 * Math.sin((34 * Math.PI) / 180) * UNIT_R;
/** The middle of the pawn you see, above the middle of its spot. */
const BODY_ABOVE_R = (HEAD_ABOVE_R - BASE_BELOW_R) / 2;

/**
 * The pawn a tap was meant for: the one whose body is nearest the finger, or
 * null when none is within `reach` points. Measured to the body and not to the
 * square, because a pawn's head stands over the square behind it.
 */
export function nearestPawn<T extends { x: number; y: number; r: number }>(pawns: T[], x: number, y: number, reach: number): T | null {
  let best: T | null = null;
  let bestDist = reach;
  for (const p of pawns) {
    const dist = Math.hypot(p.x - x, p.y - BODY_ABOVE_R * p.r - y);
    if (dist <= bestDist) {
      best = p;
      bestDist = dist;
    }
  }
  return best;
}

export interface PawnBox {
  /** In points, from the middle of the pawn's spot. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** In screen pixels. */
  pxWidth: number;
  pxHeight: number;
}

export function pawnBox(r: number, dpr: number): PawnBox & { ratio: number } {
  const unit = UNIT_R * r;
  const ratio = PAWN_LIGHT.px / (unit * dpr);
  const pxWidth = Math.ceil(PAWN_LIGHT.w / ratio);
  const pxHeight = Math.ceil(PAWN_LIGHT.h / ratio);
  return {
    x: (-PAWN_LIGHT.ox * unit) / PAWN_LIGHT.px,
    y: FOOT_R * r - (PAWN_LIGHT.oy * unit) / PAWN_LIGHT.px,
    width: pxWidth / dpr,
    height: pxHeight / dpr,
    pxWidth,
    pxHeight,
    ratio,
  };
}

export function shadowBox(r: number, dpr: number): PawnBox & { unit: number; foot: number } {
  const unit = UNIT_R * r;
  const foot = FOOT_R * r;
  const pxWidth = Math.ceil(1.6 * unit * dpr);
  const pxHeight = Math.ceil(0.96 * unit * dpr);
  return { x: -0.62 * unit, y: foot - 0.44 * unit, width: pxWidth / dpr, height: pxHeight / dpr, pxWidth, pxHeight, unit, foot };
}
