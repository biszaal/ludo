/**
 * A gift with a note (0104). Everything the player reads is the row's own text:
 * nothing about a particular gift lives in the app.
 */

export interface GiftNote {
  id: string;
  title: string;
  message: string;
  /** Who it is from; null for an unsigned note. */
  signature: string | null;
  coins: number;
  gems: number;
}

/** Notes to show and notes to report again, from what the server still calls
 *  unread and what this phone has already closed. */
export function sortNotes(unread: readonly GiftNote[], closed: readonly string[]): { show: GiftNote[]; report: string[] } {
  const done = new Set(closed);
  return {
    show: unread.filter((n) => !done.has(n.id)),
    report: unread.filter((n) => done.has(n.id)).map((n) => n.id),
  };
}

export type Currency = "coin" | "gem";

/** How many coins and gems fly to the wallet when a gift is collected. */
export const FLIGHT_COUNT: Record<Currency, number> = { coin: 7, gem: 4 };
/** One piece's trip, the gap between pieces, and the gems' head start for the coins. */
export const FLIGHT_MS = 520;
export const FLIGHT_STEP_MS = 45;
export const FLIGHT_GEM_DELAY_MS = 90;

/** When piece `i` of `kind` takes off. */
export function takeOffMs(kind: Currency, i: number): number {
  return (kind === "gem" ? FLIGHT_GEM_DELAY_MS : 0) + i * FLIGHT_STEP_MS;
}

/** When the last piece is down, given which currencies fly. */
export function flightMs(kinds: readonly Currency[]): number {
  return Math.max(0, ...kinds.map((k) => takeOffMs(k, FLIGHT_COUNT[k] - 1) + FLIGHT_MS));
}
