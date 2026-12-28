/**
 * When the die celebrates a six (lib/sixCue.ts).
 *
 * The one it must never celebrate is the third six in a row, which loses the
 * turn: a gold ring round the die that just cost you the move is worse than no
 * ring at all.
 */

import { describe, expect, it } from "vitest";
import { createGame, type GameState } from "@ludo/engine";
import { sixCue } from "../src/lib/sixCue";

const base: GameState = createGame([
  { id: "p1", userId: "u1" },
  { id: "p2", userId: "u2" },
]);
const roller = base.currentTurnPlayerId;
const someoneElse = base.players.find((p) => p.id !== roller)!.id;
/** The roller has already thrown `n` sixes this turn and is rolling again. */
const rolling = (n: number, forfeits = true): GameState => ({
  ...base,
  phase: "awaiting-roll",
  consecutiveSixes: n,
  rules: { ...base.rules, threeSixesForfeit: forfeits },
});

describe("sixCue", () => {
  it("shows and sounds for my own six", () => {
    expect(sixCue(6, rolling(0), { rollerId: roller, meId: roller })).toEqual({ show: true, sound: true });
  });

  it("shows but stays quiet for another player's six", () => {
    expect(sixCue(6, rolling(0), { rollerId: roller, meId: someoneElse })).toEqual({ show: true, sound: false });
  });

  it("sounds for every seat on a shared phone", () => {
    expect(sixCue(6, rolling(0), { rollerId: roller, meId: undefined })).toEqual({ show: true, sound: true });
  });

  it("ignores every other number", () => {
    for (const n of [1, 2, 3, 4, 5]) {
      expect(sixCue(n, rolling(0), { rollerId: roller, meId: roller })).toEqual({ show: false, sound: false });
    }
  });

  it("celebrates the second six in a row", () => {
    expect(sixCue(6, rolling(1), { rollerId: roller, meId: roller }).show).toBe(true);
    const held: GameState = { ...rolling(2), phase: "awaiting-move", diceValue: 6 };
    expect(sixCue(6, held, { rollerId: roller, meId: roller }).show).toBe(true);
  });

  it("never celebrates the third, which loses the turn", () => {
    expect(sixCue(6, rolling(2), { rollerId: roller, meId: roller })).toEqual({ show: false, sound: false });
    expect(sixCue(6, rolling(0), { rollerId: roller, meId: roller, busted: true })).toEqual({ show: false, sound: false });
  });

  it("celebrates a third six where the rules let it stand", () => {
    expect(sixCue(6, rolling(2, false), { rollerId: roller, meId: roller }).show).toBe(true);
  });

  it("reads Frenzy as mine only, where the turn fields mean nothing", () => {
    const frenzy: GameState = { ...rolling(2), frenzy: { dice: {} } };
    expect(sixCue(6, frenzy, { rollerId: roller, meId: roller })).toEqual({ show: true, sound: true });
    expect(sixCue(6, frenzy, { rollerId: roller, meId: someoneElse })).toEqual({ show: false, sound: false });
  });
});
