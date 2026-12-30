/**
 * Fills a grid of costly tiles a few at a time, so the screen it is on opens at once.
 * Every place is held from the start: only what is drawn in it comes later, nearest to
 * where the grid opens first.
 */

import { useEffect, useState } from "react";

/** Whether tile `i` is drawn: `first` of them from `start`, and `more` on either side. */
export const filled = (i: number, start: number, first: number, more: number) => i >= start - more && i < start + first + more;

/** Long enough for a frame to be shown in between. */
const PAUSE_MS = 24;

export function useFilling(total: number, start: number, first: number, step: number): (i: number) => boolean {
  const [from] = useState(start);
  const [more, setMore] = useState(0);
  const all = from - more <= 0 && from + first + more >= total;
  useEffect(() => {
    if (all) return;
    const timer = setTimeout(() => setMore((n) => n + step), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [all, more, step]);
  return (i) => filled(i, from, first, more);
}
