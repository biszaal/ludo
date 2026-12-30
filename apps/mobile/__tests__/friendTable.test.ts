import { describe, expect, it } from "vitest";

import { friendTable, sit } from "../src/lib/friendTable";

const ME = "me";
const FRIENDS = ["maya", "arjun", "sofia", "dev"];
const table = (picked: string[], room: string[] | null = null, friends = FRIENDS) => friendTable({ me: ME, picked, friends, room });
const names = (t: ReturnType<typeof friendTable>) => t.seats.map((s) => s?.id ?? null);

describe("friendTable", () => {
  it("has three free seats and a hint when nobody was tapped", () => {
    expect(table([])).toEqual({ seats: [null, null, null], picked: [], free: 3, key: "hint" });
  });

  it.each([1, 2, 3])("seats %i tapped friends in the order they were tapped", (n) => {
    const picked = ["arjun", "maya", "dev"].slice(0, n);
    const t = table(picked);
    expect(names(t)).toEqual([...picked, null, null, null].slice(0, 3));
    expect(t.seats.every((s) => !s || !s.here)).toBe(true);
    expect(t.free).toBe(3 - n);
    expect(t.key).toBe("play");
  });

  it("offers to add a friend while there are none, in a room or not", () => {
    expect(table([], null, []).key).toBe("add");
    expect(table([], [ME, "stranger"], []).key).toBe("add");
  });

  it("gives the people in the room their seats first, whoever they are", () => {
    const t = table(["arjun"], [ME, "stranger"]);
    expect(t.seats).toEqual([{ id: "stranger", here: true }, { id: "arjun", here: false }, null]);
    expect(t.free).toBe(1);
    expect(t.key).toBe("invite");
  });

  it("only hints in a room until someone is tapped", () => {
    expect(table([], [ME])).toEqual({ seats: [null, null, null], picked: [], free: 3, key: "hint" });
    expect(table([], [ME, "maya", "sofia"]).key).toBe("hint");
  });

  it("invites nobody to a room with four people in it", () => {
    const t = table(["dev"], ["maya", ME, "arjun", "sofia"]);
    expect(names(t)).toEqual(["maya", "arjun", "sofia"]);
    expect(t).toMatchObject({ picked: [], free: 0, key: "full" });
  });

  it("drops the last one tapped when the room filled up meanwhile", () => {
    const t = table(["arjun", "dev"], [ME, "maya", "sofia"]);
    expect(names(t)).toEqual(["maya", "sofia", "arjun"]);
    expect(t.picked).toEqual(["arjun"]);
  });

  it("frees the seat of someone who is no longer a friend", () => {
    const t = table(["maya", "gone", "dev"]);
    expect(t.picked).toEqual(["maya", "dev"]);
    expect(names(t)).toEqual(["maya", "dev", null]);
  });

  it("seats a tapped friend once after they join the room", () => {
    const t = table(["maya", "arjun"], [ME, "maya"]);
    expect(t.seats).toEqual([{ id: "maya", here: true }, { id: "arjun", here: false }, null]);
    expect(t.picked).toEqual(["arjun"]);
  });
});

describe("sit", () => {
  it("sits a friend down and stands them up again", () => {
    expect(sit(["maya"], "dev", 2)).toEqual(["maya", "dev"]);
    expect(sit(["maya", "dev"], "maya", 1)).toEqual(["dev"]);
  });

  it("refuses a fourth, but still lets someone stand up", () => {
    expect(sit(["maya", "arjun", "sofia"], "dev", 0)).toBe("full");
    expect(sit(["maya", "arjun", "sofia"], "arjun", 0)).toEqual(["maya", "sofia"]);
  });
});
