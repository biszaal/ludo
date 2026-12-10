/**
 * The persisted tally of offline games (lib/offlinePlay.ts holds the rules).
 * Counts only; nothing here identifies the player.
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { kvStorage } from "../lib/storage";
import { countGame, dropDay, pruneOld, type Ledger, type OfflineKind, type Tally } from "../lib/offlinePlay";
import type { Variant } from "../lib/standings";

interface OfflinePlayState {
  ledger: Ledger;
  count: (day: string, game: { kind: OfflineKind; variant: Variant; players: number }, field: keyof Tally) => void;
  sent: (day: string) => void;
  prune: (nowMs: number) => void;
}

export const useOfflinePlay = create<OfflinePlayState>()(
  persist(
    (set, get) => ({
      ledger: {},
      count: (day, game, field) => set({ ledger: countGame(get().ledger, day, game, field) }),
      sent: (day) => set({ ledger: dropDay(get().ledger, day) }),
      prune: (nowMs) => set({ ledger: pruneOld(get().ledger, nowMs) }),
    }),
    {
      name: "ludo-offline-play",
      version: 1,
      storage: createJSONStorage(kvStorage),
      partialize: (s) => ({ ledger: s.ledger }),
    },
  ),
);
