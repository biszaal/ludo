/**
 * Who sits where at the table of a waiting room, and what its white key does. Pure, so
 * every way a room can fill up is tested in Node (__tests__/roomTable.test.ts).
 *
 * The colours are the ones the game will deal, and the board is turned so that the
 * player's own colour is bottom left, as in the game: what they see here is where they
 * will sit.
 */

import { COLOR_ORDER, seatColors, type Color } from "@ludo/engine";

/** Clockwise from the player's own corner. */
export const CORNERS = ["bottomLeft", "topLeft", "topRight", "bottomRight"] as const;
export type Corner = (typeof CORNERS)[number];

export type RoomSeat = { corner: Corner; color: Color } & ({ kind: "person"; id: string } | { kind: "bot" | "free" | "none" });

/** The colours of `count` people, in the order they came in. */
export function dealtColors(count: number, gameId: string | null, fill: boolean): Color[] {
  const four = seatColors(4, gameId);
  // Bots take the seats between two people, so the two still face each other.
  if (fill && count === 2) return [four[0]!, four[2]!];
  return seatColors(count, gameId);
}

interface RoomTableInput {
  /** Everybody in the room, the player too, in the order they came in. */
  people: readonly string[];
  me: string | null;
  /** One for each of them. */
  colors: readonly Color[];
  /** A quick match for two has two seats. */
  size: 2 | 4;
  /** Bots take the free seats. */
  fill: boolean;
}

export function roomTable({ people, me, colors, size, fill }: RoomTableInput): { view: Color; seats: RoomSeat[] } {
  const mine = people.indexOf(me ?? "");
  // Not in the list yet: a colour nobody has, so that nobody else sits in the player's place.
  const view = colors[mine] ?? COLOR_ORDER.find((c) => !colors.includes(c)) ?? COLOR_ORDER[0]!;
  const from = COLOR_ORDER.indexOf(view);
  const seats = CORNERS.map((corner, i): RoomSeat => {
    const color = COLOR_ORDER[(from + i) % COLOR_ORDER.length]!;
    const id = people[colors.indexOf(color)];
    if (id !== undefined) return { corner, color, kind: "person", id };
    return { corner, color, kind: size === 2 && i % 2 === 1 ? "none" : fill ? "bot" : "free" };
  });
  return { view, seats };
}

export type RoomKey = "invite" | "start" | "startBots" | "starting" | "wait";

interface RoomKeyInput {
  isHost: boolean;
  count: number;
  fill: boolean;
  starting: boolean;
  /** The last start was refused: somebody is short of coins, or the line dropped. */
  failed: boolean;
}

export function roomKey({ isHost, count, fill, starting, failed }: RoomKeyInput): RoomKey {
  if (!isHost) return "wait";
  // A fourth person starts the game by themselves.
  if (starting || (count >= 4 && !failed)) return "starting";
  if (count >= 4) return "start";
  if (fill) return "startBots";
  return count >= 2 ? "start" : "invite";
}
