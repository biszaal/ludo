/**
 * The Delete account confirm: a guest is told what they hold, offered "Save my
 * account instead", and asked twice; a saved account keeps its single confirm.
 */
import { describe, expect, it } from "vitest";
import { deleteGuard } from "../src/lib/deleteGuard";

describe("deleteGuard", () => {
  it("a guest sees their balance, the save option, and a second confirm", () => {
    const g = deleteGuard({ isGuest: true, coins: 12_500, gems: 30 });
    expect(g.message).toContain("12,500 coins");
    expect(g.message).toContain("30 gems");
    expect(g.offerSave).toBe(true);
    expect(g.secondConfirm).toBe(true);
  });

  it("a guest whose wallet has not loaded gets no made-up numbers", () => {
    const g = deleteGuard({ isGuest: true, coins: null, gems: 4 });
    expect(g.message).not.toMatch(/\d/);
    expect(g.message).not.toContain("{");
    expect(g.offerSave).toBe(true);
    expect(g.secondConfirm).toBe(true);
  });

  it("a guest with nothing still gets the guard: the account itself is not recoverable", () => {
    const g = deleteGuard({ isGuest: true, coins: 0, gems: 0 });
    expect(g.offerSave).toBe(true);
    expect(g.secondConfirm).toBe(true);
  });

  it("a saved account keeps the single confirm it always had", () => {
    const g = deleteGuard({ isGuest: false, coins: 12_500, gems: 30 });
    expect(g.offerSave).toBe(false);
    expect(g.secondConfirm).toBe(false);
    expect(g.message).not.toContain("12,500");
  });
});
