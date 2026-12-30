/**
 * Which tab the Shop is showing, for this session only. It is a store and not the Shop's
 * own state because other places open the Shop on a tab: the gem pill, and "Shop for more"
 * in the window that changes the look.
 */

import { create } from "zustand";
import type { CosmeticCategory } from "../lib/cosmetics";

/** The three cosmetic kinds, plus where gems come from. */
export type ShopTab = CosmeticCategory | "gems";

interface CosmeticsUI {
  tab: ShopTab;
  setTab: (tab: ShopTab) => void;
}

export const useCosmeticsUI = create<CosmeticsUI>((set) => ({
  tab: "avatar",
  setTab: (tab) => set({ tab }),
}));
