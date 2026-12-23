/**
 * The wallet's "a reward landed" moment, as pure maths (Node-testable; the
 * hook that drives it lives in components/WalletPulse.tsx).
 *
 * The count-up has to finish inside the Doherty threshold (400 ms): it is the
 * confirmation of a tap the player already made, so it may not become a wait.
 */

/** Length of the count-up. Kept just over the threshold's 400 ms because the
 *  ease-out puts the number within a coin or two of the end well before it. */
export const COUNT_UP_MS = 420;

/** True only when a balance we already showed goes UP. The first read (null →
 *  number) is the wallet loading, and a drop is spending: neither pulses. */
export function isGain(prev: number | null, next: number | null): boolean {
  return prev !== null && next !== null && next > prev;
}

/** The whole number to show at progress `t` (0..1) of a count from `from` to
 *  `to`. Ease-out cubic: fast at first so the change reads at once, settling
 *  onto the real value. */
export function countUpAt(from: number, to: number, t: number): number {
  const p = Math.min(1, Math.max(0, t));
  if (p >= 1) return to;
  const eased = 1 - (1 - p) ** 3;
  const v = Math.round(from + (to - from) * eased);
  return from <= to ? Math.min(v, to) : Math.max(v, to);
}
