/**
 * Which part of an emoji's sheet to show, and when. A sheet is 30 frames of one
 * loop on one picture, 6 across and 5 down (scripts/emoji3d/render.mjs).
 *
 * Pure, so the Node suite can pin the numbers.
 */

export const EMOJI_COLUMNS = 6;
export const EMOJI_ROWS = 5;
export const EMOJI_FRAMES = EMOJI_COLUMNS * EMOJI_ROWS;
/** Twenty frames a second. */
export const EMOJI_LOOP_MS = 1500;

/** The frame for a point in the loop, 0 to 1. */
export function frameAt(progress: number): number {
  "worklet";
  return Math.min(EMOJI_FRAMES - 1, Math.floor(progress * EMOJI_FRAMES));
}

/** How far to move the sheet so that this frame is in the window. */
export function frameShift(frame: number, cell: number): { x: number; y: number } {
  "worklet";
  // `0 -`, not a minus sign: a plain -0 is a different number to a strict check.
  return { x: 0 - (frame % EMOJI_COLUMNS) * cell, y: 0 - Math.floor(frame / EMOJI_COLUMNS) * cell };
}
