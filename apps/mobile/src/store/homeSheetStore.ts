/**
 * "Collect today's chest" and "Take your free spin" from the results screen.
 *
 * Both sheets live on Home, and the game has to be left the usual way first
 * (the after-game ad included), so the tap is parked here and Home opens the
 * sheet when it next mounts. The same hand-off as roomInviteStore.
 *
 * Why the results screen at all: of 99 new guests (24 Nov to 8 Dec), 34
 * finished an online game, but only 3 took the first-game spin and 7 claimed
 * the daily chest, although Home opens both by itself. New players act where
 * they already are, at the end of a game, and many never look at Home again.
 */

import { create } from "zustand";

export type HomeSheet = "bonus" | "spin";

interface HomeSheetStore {
  pending: HomeSheet | null;
  request: (sheet: HomeSheet) => void;
  clear: () => void;
}

export const useHomeSheet = create<HomeSheetStore>((set) => ({
  pending: null,
  request: (sheet) => set({ pending: sheet }),
  clear: () => set({ pending: null }),
}));
