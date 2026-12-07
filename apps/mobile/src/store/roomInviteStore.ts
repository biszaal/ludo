/**
 * "Play with friends on WhatsApp" from the results screen: open a free room
 * and send its link. The tap happens inside a finished game, which first has
 * to be left the usual way (the after-game ad included), so the request is
 * parked here and Home carries it out once the online store is idle again.
 * Starting the room from the game screen instead could race the leave: a
 * leave that lands after the new room was created would reset it.
 */

import { create } from "zustand";

interface RoomInviteStore {
  pending: boolean;
  request: () => void;
  clear: () => void;
}

export const useRoomInvite = create<RoomInviteStore>((set) => ({
  pending: false,
  request: () => set({ pending: true }),
  clear: () => set({ pending: false }),
}));
