/** What the Account page knows before it draws anything (src/lib/accountCard.ts). */

import { describe, expect, it } from "vitest";
import { accountDoor, gameTotals, howLongAgo, nameState } from "../src/lib/accountCard";

const NONE = { played: 0, won: 0 };

describe("nameState", () => {
  const nova = { displayName: "Nova", nameChangedAt: null };

  it("says nothing about a name nobody typed", () => {
    const s = nameState({ draft: "Nova", edited: false, mine: nova, displayName: "Nova" });
    expect(s).toEqual({ current: "Nova", guest: false, locked: false, claiming: false, spends: false });
  });

  it("goes by the server's name when a restored account's phone still holds a guest name", () => {
    const s = nameState({ draft: "guest482913", edited: false, mine: nova, displayName: "guest482913" });
    expect(s.current).toBe("Nova");
    expect(s.guest).toBe(false);
    expect(s.claiming).toBe(false);
  });

  it("goes by the phone's name until the server has answered, and locks nothing", () => {
    const s = nameState({ draft: "Nova", edited: false, mine: null, displayName: "Nova" });
    expect(s.current).toBe("Nova");
    expect(s.locked).toBe(false);
  });

  it("gives the first name away and charges for the second", () => {
    const first = nameState({ draft: "Nova", edited: true, mine: { displayName: "guest482913", nameChangedAt: null }, displayName: "guest482913" });
    expect(first).toMatchObject({ guest: true, claiming: true, spends: false });
    const second = nameState({ draft: "Comet", edited: true, mine: nova, displayName: "Nova" });
    expect(second).toMatchObject({ guest: false, claiming: true, spends: true });
  });

  it("allows no third name", () => {
    const s = nameState({ draft: "Third", edited: true, mine: { displayName: "Comet", nameChangedAt: "2026-12-01T00:00:00Z" }, displayName: "Comet" });
    expect(s).toMatchObject({ locked: true, spends: false });
  });

  it("does not take a guest name for a used change", () => {
    const s = nameState({ draft: "guest482913", edited: false, mine: { displayName: "guest482913", nameChangedAt: "2026-12-01T00:00:00Z" }, displayName: "guest482913" });
    expect(s).toMatchObject({ guest: true, locked: false });
  });

  it("does not take the same name in other letters, or with a space, for a new one", () => {
    const s = nameState({ draft: " NOVA ", edited: true, mine: nova, displayName: "Nova" });
    expect(s).toMatchObject({ claiming: false, spends: false });
  });
});

describe("accountDoor", () => {
  const guest = { userId: "u1", isGuest: true, email: null };
  const saved = { userId: "u1", isGuest: false, email: "me@example.com" };

  it("waits, and never offers to save, before the answer", () => {
    expect(accountDoor(null, "hidden")).toBe("wait");
    expect(accountDoor(null, "skeleton")).toBe("wait");
  });

  it("says so when the answer doesn't come", () => {
    expect(accountDoor(null, "stalled")).toBe("failed");
  });

  it("goes by the answer as soon as there is one", () => {
    expect(accountDoor(guest, "hidden")).toBe("guest");
    expect(accountDoor(saved, "hidden")).toBe("saved");
    expect(accountDoor(saved, "stalled")).toBe("saved");
    expect(accountDoor(guest, "content")).toBe("guest");
  });
});

describe("gameTotals", () => {
  it("adds up the games and the wins", () => {
    const t = gameTotals({ ai: { played: 34, won: 15 }, pass: { played: 6, won: 0 }, online: { played: 48, won: 21 } });
    // Pass & play has no "you" to win, so its games are not in the share that was won.
    expect(t).toEqual({ games: 88, wins: 36, rate: 44 });
  });

  it("has no share without a game that can be won", () => {
    expect(gameTotals({ ai: NONE, pass: { played: 3, won: 0 }, online: NONE })).toEqual({ games: 3, wins: 0, rate: null });
    expect(gameTotals({ ai: NONE, pass: NONE, online: NONE })).toEqual({ games: 0, wins: 0, rate: null });
  });
});

describe("howLongAgo", () => {
  const now = Date.UTC(2026, 11, 30, 12);
  const ago = (ms: number) => howLongAgo(now - ms, now);
  const MIN = 60_000;
  const HOUR = 60 * MIN;

  it("counts minutes, hours and days, and then gives the date", () => {
    expect(ago(20_000)).toEqual({ unit: "now", n: 0 });
    expect(ago(25 * MIN)).toEqual({ unit: "min", n: 25 });
    expect(ago(59.9 * MIN)).toEqual({ unit: "min", n: 59 });
    expect(ago(60 * MIN)).toEqual({ unit: "hour", n: 1 });
    expect(ago(23.9 * HOUR)).toEqual({ unit: "hour", n: 23 });
    expect(ago(24 * HOUR)).toEqual({ unit: "day", n: 1 });
    expect(ago(6.9 * 24 * HOUR)).toEqual({ unit: "day", n: 6 });
    expect(ago(7 * 24 * HOUR)).toEqual({ unit: "date", n: 0 });
  });

  it("calls a game from the future now, because the phone's clock was moved", () => {
    expect(ago(-3 * HOUR)).toEqual({ unit: "now", n: 0 });
  });
});
