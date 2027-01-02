/**
 * Who sits at the table on the Friends page, and what the white key under it does.
 *
 * The player has the fourth seat. The other three go to the people already in their room
 * and then to the friends they tapped. Pure, so it is tested in Node
 * (__tests__/friendTable.test.ts).
 */

/** Seats for other people. */
const SEATS = 3;

export interface TableSeat {
  id: string;
  /** In the player's room already, so not waiting for an invitation. */
  here: boolean;
}

export interface FriendTable {
  /** In the order they fill up. */
  seats: (TableSeat | null)[];
  /** The tapped friends who really have a seat. */
  picked: string[];
  free: number;
  key: "add" | "hint" | "play" | "invite" | "full";
}

interface TableInput {
  me: string | null;
  /** Tapped, in that order. May still name someone who was removed or has joined since. */
  picked: string[];
  friends: string[];
  /** Everyone in the player's room. Null outside one. */
  room: string[] | null;
}

export function friendTable({ me, picked, friends, room }: TableInput): FriendTable {
  const here = (room ?? []).filter((id) => id !== me).slice(0, SEATS);
  const coming = picked.filter((id) => friends.includes(id) && !here.includes(id)).slice(0, SEATS - here.length);
  const taken = [...here.map((id) => ({ id, here: true })), ...coming.map((id) => ({ id, here: false }))];
  const key = friends.length === 0 ? "add" : here.length === SEATS ? "full" : coming.length === 0 ? "hint" : room ? "invite" : "play";
  return {
    seats: Array.from({ length: SEATS }, (_, i) => taken[i] ?? null),
    picked: coming,
    free: SEATS - taken.length,
    key,
  };
}

/** Tapping a friend: down onto a free seat, or up again. */
export function sit(picked: string[], id: string, free: number): string[] | "full" {
  if (picked.includes(id)) return picked.filter((other) => other !== id);
  return free > 0 ? [...picked, id] : "full";
}
