/**
 * The quick-match search as the cancel counter sees it (0095). Pure, so the
 * phase rule is testable without the online store.
 */

export interface QuickSearch {
  startedAt: number;
  /** When the seat-fill timer fires; null until it is armed. */
  fillDueAt: number | null;
  /** The fill request is out: the table is being set. */
  filling: boolean;
}

export type SearchPhase = "waiting" | "filling" | "error";

/** What the search screen was doing when the player cancelled. An error on
 *  screen wins: it is what they were looking at. */
export function searchPhase(search: QuickSearch, error: string | null): SearchPhase {
  if (error) return "error";
  return search.filling ? "filling" : "waiting";
}

/** The counter's payload for a cancel at `now`, or undefined outside a search. */
export function cancelReport(search: QuickSearch | null, error: string | null, now: number): { searchMs: number; phase: SearchPhase } | undefined {
  if (!search) return undefined;
  return { searchMs: Math.max(0, now - search.startedAt), phase: searchPhase(search, error) };
}
