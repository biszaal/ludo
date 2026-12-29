/**
 * Numbers counting up, as pure maths (Node-testable). Two places use it: the
 * wallet's "a reward landed" moment (components/WalletPulse.tsx) and the
 * amounts in a gift's letter (components/GiftNoteSheet.tsx).
 *
 * The wallet's count has to finish inside the Doherty threshold (400 ms): it is
 * the confirmation of a tap the player already made, so it may not become a wait.
 */

/** Length of the count-up. Kept just over the threshold's 400 ms because the
 *  ease-out puts the number within a coin or two of the end well before it. */
export const COUNT_UP_MS = 420;

/** Length of a gift's count. Long on purpose: here the climb is the show, and
 *  Collect works at any moment, so nobody has to wait for it. */
export const GIFT_COUNT_MS = 1500;

/** Fast at first so the change reads at once, settling onto the real value. */
const quick = (p: number) => 1 - (1 - p) ** 3;

/** Nearly even speed, slowing a little at the end: a climb you can follow. */
export const steady = (p: number) => Math.sin((p * Math.PI) / 2);

/** True only when a balance we already showed goes UP. The first read (null →
 *  number) is the wallet loading, and a drop is spending: neither pulses. */
export function isGain(prev: number | null, next: number | null): boolean {
  return prev !== null && next !== null && next > prev;
}

/** The whole number to show at progress `t` (0..1) of a count from `from` to
 *  `to`. */
export function countUpAt(from: number, to: number, t: number, ease = quick): number {
  const p = Math.min(1, Math.max(0, t));
  if (p >= 1) return to;
  const v = Math.round(from + (to - from) * ease(p));
  return from <= to ? Math.min(v, to) : Math.max(v, to);
}
