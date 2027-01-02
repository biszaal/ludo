/**
 * How big the screens at the end of a game are. On an iPhone SE all of it shows without
 * scrolling. Everything scrolls when it can't: a phone on its side, or very large text.
 */

import type { Layout } from "./useLayout";

/** Shorter than this gets the small faces and keys, as in the waiting room. */
const SHORT = 700;
/** As wide as the keys get on a phone on its side. */
const WIDEST = 560;

export function endSizes({ height, scale, insets, maxWidth }: Pick<Layout, "height" | "scale" | "insets" | "maxWidth">) {
  const slim = height < SHORT * scale;
  const side = 16;
  return {
    slim,
    scale,
    /** Between the keys. */
    gap: slim ? 8 : 11,
    /** The white key and the dark ones, under-edge included. */
    key: Math.round((slim ? 63 : 69) * scale),
    keyText: 19 * scale,
    low: Math.round((slim ? 53 : 59) * scale),
    /** Round the page, clear of the notch and the home bar. */
    page: {
      paddingTop: insets.top + (slim ? 6 : 14),
      paddingBottom: Math.max(16, insets.bottom + 10),
      paddingLeft: insets.left + side,
      paddingRight: insets.right + side,
    },
    column: { width: "100%", maxWidth: maxWidth ?? WIDEST, alignSelf: "center" },
  } as const;
}
