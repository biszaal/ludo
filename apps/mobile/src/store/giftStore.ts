/**
 * Gift notes waiting to be read (0104).
 *
 * The coins are already the player's, so everything here fails quietly: with no
 * answer from the server, or a server without the table, there is no letter.
 *
 * `closed` is kept on the phone because the report that a note was read can be
 * lost. Such a note never shows here again, and is reported again on the next
 * load so another phone stops showing it too.
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { kvStorage } from "../lib/storage";
import { getGiftNotes, markGiftSeen } from "../net/api";
import { sortNotes, type GiftNote } from "../lib/gifts";

/** Home remounts after every game, and the app may come forward many times. */
const THROTTLE_MS = 60_000;

interface GiftStoreState {
  /** Unread notes, oldest first. */
  notes: GiftNote[];
  closed: string[];
  /** Epoch ms of the last attempt, successful or not. */
  loadedAt: number;
  load: () => Promise<void>;
  close: (id: string) => void;
  /** Another account now owns this phone. */
  reset: () => void;
}

/** An answer for the previous account must not land in the next one. */
let generation = 0;

export const useGifts = create<GiftStoreState>()(
  persist(
    (set, get) => ({
      notes: [],
      closed: [],
      loadedAt: 0,

      load: async () => {
        if (Date.now() - get().loadedAt < THROTTLE_MS) return;
        set({ loadedAt: Date.now() });
        const mine = generation;
        try {
          const unread = await getGiftNotes();
          if (mine !== generation) return;
          // Nobody signed in yet, so nothing was asked: don't hold up the next try.
          if (!unread) {
            set({ loadedAt: 0 });
            return;
          }
          const { show, report } = sortNotes(unread, get().closed);
          set({ notes: show });
          for (const id of report) void markGiftSeen(id).catch(() => {});
        } catch {
          // Keep what we had; the next visit to Home asks again.
        }
      },

      close: (id) => {
        const { notes, closed } = get();
        set({ notes: notes.filter((n) => n.id !== id), closed: closed.includes(id) ? closed : [...closed, id] });
        void markGiftSeen(id).catch(() => {});
      },

      reset: () => {
        generation += 1;
        set({ notes: [], loadedAt: 0 });
      },
    }),
    {
      name: "ludo-gifts",
      version: 1,
      storage: createJSONStorage(kvStorage),
      partialize: (s) => ({ closed: s.closed }),
    },
  ),
);
