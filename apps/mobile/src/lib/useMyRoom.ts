/** The room the player is in, as the Friends page and a player's window need to know it. */

import { useOnlineStore } from "../store/onlineStore";
import type { LobbyPlayer } from "../net/api";

export interface MyRoom {
  code: string | null;
  stake: number;
  /** Everyone in it, the player too. */
  people: LobbyPlayer[];
  /** Friends can be invited to it. */
  canInvite: boolean;
  /** In no room and not on the way into one, so one can be opened. */
  canHost: boolean;
  /** Still waiting for people, so there are seats to fill. */
  waiting: boolean;
}

export function useMyRoom(): MyRoom {
  const code = useOnlineStore((s) => s.roomCode);
  const status = useOnlineStore((s) => s.status);
  const stake = useOnlineStore((s) => s.stake);
  const people = useOnlineStore((s) => s.lobby);
  return {
    code,
    stake,
    people,
    canInvite: !!code && (status === "lobby" || status === "active"),
    canHost: !code && (status === "idle" || status === "error"),
    waiting: !!code && status === "lobby",
  };
}
