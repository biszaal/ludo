import { describe, expect, it } from "vitest";
import { COLOR_ORDER, seatColors } from "@ludo/engine";

import { dealtColors, roomKey, roomTable, type RoomSeat } from "../src/lib/roomTable";

/** One game id for each way the colours can be turned. */
const GAMES = ["a0", "a1", "a2", "a3"];
const PEOPLE = ["ana", "ben", "cai", "dia"];
const sit = (count: number, me: string, { gameId = "a0", fill = false, size = 4 as 2 | 4 } = {}) =>
  roomTable({ people: PEOPLE.slice(0, count), me, colors: dealtColors(count, gameId, fill), size, fill });
const who = (seats: RoomSeat[]) => seats.map((s) => (s.kind === "person" ? s.id : s.kind));

describe("dealtColors", () => {
  it("are the colours the game deals", () => {
    for (const id of GAMES) for (const n of [1, 2, 3, 4]) expect(dealtColors(n, id, false)).toEqual(seatColors(n, id));
  });

  it("put two people across from each other when bots take the other seats", () => {
    for (const id of GAMES) {
      const four = seatColors(4, id);
      expect(dealtColors(2, id, true)).toEqual([four[0], four[2]]);
      expect(dealtColors(1, id, true)).toEqual([four[0]]);
      expect(dealtColors(3, id, true)).toEqual(four.slice(0, 3));
    }
  });
});

describe("roomTable", () => {
  it("has the player bottom left, whoever they are and whatever the colours", () => {
    for (const gameId of GAMES) {
      for (const n of [1, 2, 3, 4]) {
        for (const me of PEOPLE.slice(0, n)) {
          const { view, seats } = sit(n, me, { gameId });
          expect(seats[0]).toMatchObject({ corner: "bottomLeft", kind: "person", id: me, color: view });
          expect(seats.filter((s) => s.kind === "person")).toHaveLength(n);
        }
      }
    }
  });

  it("goes clockwise round the board from there, as in the game", () => {
    for (const gameId of GAMES) {
      const { view, seats } = sit(4, "ben", { gameId });
      const from = COLOR_ORDER.indexOf(view);
      expect(seats.map((s) => s.color)).toEqual([0, 1, 2, 3].map((i) => COLOR_ORDER[(from + i) % 4]));
      expect(seats.map((s) => s.corner)).toEqual(["bottomLeft", "topLeft", "topRight", "bottomRight"]);
      expect(who(seats)).toEqual(["ben", "cai", "dia", "ana"]);
    }
  });

  it("leaves the other seats free", () => {
    expect(who(sit(1, "ana").seats)).toEqual(["ana", "free", "free", "free"]);
  });

  it("has two people face each other, and moves one of them when a third comes", () => {
    expect(who(sit(2, "ana").seats)).toEqual(["ana", "free", "ben", "free"]);
    expect(who(sit(2, "ben").seats)).toEqual(["ben", "free", "ana", "free"]);
    expect(who(sit(3, "ana").seats)).toEqual(["ana", "ben", "cai", "free"]);
    expect(who(sit(3, "ben").seats)).toEqual(["ben", "cai", "free", "ana"]);
  });

  it("closes up when somebody leaves", () => {
    const left = ["ana", "cai"];
    const { seats } = roomTable({ people: left, me: "cai", colors: dealtColors(2, "a1", false), size: 4, fill: false });
    expect(who(seats)).toEqual(["cai", "free", "ana", "free"]);
  });

  it("shows the bots that will take the free seats", () => {
    expect(who(sit(1, "ana", { fill: true }).seats)).toEqual(["ana", "bot", "bot", "bot"]);
    expect(who(sit(2, "ana", { fill: true }).seats)).toEqual(["ana", "bot", "ben", "bot"]);
    expect(who(sit(3, "ana", { fill: true }).seats)).toEqual(["ana", "ben", "cai", "bot"]);
  });

  it("never gives the player's place to somebody else while the list is on its way", () => {
    const { seats } = sit(2, "me");
    expect(who(seats)[0]).toBe("free");
    expect(who(seats)).toEqual(expect.arrayContaining(["ana", "ben"]));
    expect(who(roomTable({ people: [], me: null, colors: [], size: 4, fill: false }).seats)).toEqual(["free", "free", "free", "free"]);
  });

  it("has two seats across from each other in a quick match for two", () => {
    const two = (people: string[], colors: ("red" | "yellow")[], me: string) => roomTable({ people, me, colors, size: 2, fill: false });
    expect(who(two(["ana"], ["red"], "ana").seats)).toEqual(["ana", "none", "free", "none"]);
    expect(who(two(["ana", "ben"], ["red", "yellow"], "ben").seats)).toEqual(["ben", "none", "ana", "none"]);
  });
});

describe("roomKey", () => {
  const key = (over: Partial<Parameters<typeof roomKey>[0]>) => roomKey({ isHost: true, count: 1, fill: false, starting: false, failed: false, ...over });

  it("invites while the host is alone", () => expect(key({})).toBe("invite"));
  it("starts with two or three", () => {
    expect(key({ count: 2 })).toBe("start");
    expect(key({ count: 3 })).toBe("start");
  });
  it("starts with bots, also when the host is alone", () => {
    for (const count of [1, 2, 3]) expect(key({ count, fill: true })).toBe("startBots");
  });
  it("says so while the game starts, and when four people start it by themselves", () => {
    expect(key({ count: 2, starting: true })).toBe("starting");
    expect(key({ count: 4 })).toBe("starting");
  });
  it("lets the host try again when four people could not start", () => {
    expect(key({ count: 4, failed: true })).toBe("start");
    expect(key({ count: 4, failed: true, starting: true })).toBe("starting");
  });
  it("has everybody else wait for the host", () => {
    for (const count of [2, 3, 4]) expect(key({ isHost: false, count })).toBe("wait");
  });
});
