/** What the results say: places, coins, and the keys below them. Played out by the real engine. */

import { createGame, leaveGame, type Color, type GameState } from "@ludo/engine";
import { describe, expect, it } from "vitest";

import { payoutSplit } from "../src/lib/economy";
import { REMATCH_SECONDS, type Proposal } from "../src/lib/rematch";
import { answers, collectNow, resultKeys, resultRows } from "../src/lib/results";

const COLORS: Color[] = ["red", "green", "yellow", "blue"];
const game = (count: number): GameState => createGame(COLORS.slice(0, count).map((color, i) => ({ id: `p${i + 1}`, userId: `u${i + 1}`, color })));

/** All of a player's pawns come home, and the last one left in the race gets the last place, as in applyMove. */
function home(state: GameState, id: string): GameState {
  const finishedOrder = [...state.finishedOrder, id];
  const racing = state.players.filter((p) => !p.hasLeft && !finishedOrder.includes(p.id));
  const over = racing.length < 2;
  return {
    ...state,
    tokens: state.tokens.map((t) => (t.playerId === id ? { ...t, position: "finished" as const } : t)),
    finishedOrder: over ? [...finishedOrder, ...racing.map((p) => p.id)] : finishedOrder,
    status: over ? "finished" : "active",
  };
}
const said = (state: GameState, stake = 0) => resultRows(state, stake).map((r) => [r.playerId, r.place, r.coins]);

describe("resultRows", () => {
  it("gives each place what it is paid, and the rest their entry as a loss", () => {
    expect(said(home(game(2), "p2"), 1000)).toEqual([["p2", 1, 2000], ["p1", 2, -1000]]);
    expect(said(home(home(game(3), "p2"), "p3"), 1000)).toEqual([["p2", 1, 2000], ["p3", 2, 1000], ["p1", 3, -1000]]);
    expect(said(home(home(home(game(4), "p4"), "p1"), "p3"), 1000)).toEqual([["p4", 1, 2500], ["p1", 2, 1000], ["p3", 3, 500], ["p2", 4, -1000]]);
  });

  it.each([2, 3, 4])("pays out no more than the pot with %i players", (count) => {
    const paid = payoutSplit(1000, count);
    expect(paid.reduce((a, b) => a + b, 0)).toBe(1000 * count);
  });

  it("says nothing about coins in a friendly game", () => {
    const rows = resultRows(home(game(2), "p1"), 0);
    expect(rows.map((r) => r.coins)).toEqual([null, null]);
    expect(rows[0]).toMatchObject({ home: 4, goal: 4 });
    expect(rows[1]).toMatchObject({ home: 0, goal: 4 });
  });

  it("gives nobody who is still racing a place, or coins", () => {
    const live = home(home(game(4), "p3"), "p1");
    expect(live.status).toBe("active");
    expect(said(live, 1000)).toEqual([["p3", 1, 2500], ["p1", 2, 1000], ["p2", null, null], ["p4", null, null]]);
  });

  it("keeps the place of a player who finished and then left", () => {
    let s = home(home(game(4), "p3"), "p1");
    s = home(leaveGame(s, "p1"), "p2");
    expect(said(s, 1000)).toEqual([["p3", 1, 2500], ["p1", 2, 1000], ["p2", 3, 500], ["p4", 4, -1000]]);
    expect(resultRows(s, 1000).some((r) => r.left)).toBe(false);
  });

  it("has a player who left before finishing last, and says so", () => {
    const s = home(home(leaveGame(game(4), "p1"), "p2"), "p3");
    const last = resultRows(s, 1000)[3]!;
    expect(last).toMatchObject({ playerId: "p1", left: true, place: null, coins: null });
  });

  it("asks for one pawn in Blitz", () => {
    const blitz = createGame([{ id: "p1", userId: "u1", color: "red" }, { id: "p2", userId: "u2", color: "yellow" }], { rules: { tokensToWin: 1 } });
    expect(resultRows(blitz, 0)[0]!.goal).toBe(1);
  });
});

describe("resultKeys", () => {
  const over = { live: false, rematch: true, asked: false, answer: undefined, challenge: false, friends: true };

  it("is watching or leaving while others race, whatever else there is", () => {
    expect(resultKeys({ ...over, live: true, challenge: true })).toEqual({ main: "watch", more: ["leave"] });
  });

  it("offers a rematch first, then a challenge to the winner and friends to everybody else", () => {
    expect(resultKeys(over)).toEqual({ main: "rematch", more: ["friends", "home"] });
    expect(resultKeys({ ...over, challenge: true })).toEqual({ main: "rematch", more: ["challenge", "home"] });
    expect(resultKeys({ ...over, friends: false })).toEqual({ main: "rematch", more: ["home"] });
  });

  it("asks for an answer once, and then shows it", () => {
    expect(resultKeys({ ...over, asked: true }).main).toBe("vote");
    expect(resultKeys({ ...over, asked: true, answer: "yes" }).main).toBe("in");
    expect(resultKeys({ ...over, asked: true, answer: "no" }).main).toBe("out");
  });

  it("always has a white key", () => {
    const none = { ...over, rematch: false };
    expect(resultKeys({ ...none, challenge: true })).toEqual({ main: "challenge", more: ["home"] });
    expect(resultKeys(none)).toEqual({ main: "friends", more: ["home"] });
    expect(resultKeys({ ...none, friends: false })).toEqual({ main: "home", more: [] });
  });
});

describe("answers", () => {
  const asked: Proposal = { byUserId: "u2", endsAt: REMATCH_SECONDS * 1000, votes: { u2: "yes", u3: "no" } };

  it("are on every face that still has a say", () => {
    const s = home(home(leaveGame(game(4), "p4"), "p1"), "p2");
    expect(answers(s, asked)).toEqual({ p1: "open", p2: "yes", p3: "no" });
  });

  it("are on nobody's when nobody asked", () => {
    expect(answers(home(game(2), "p1"), null)).toEqual({});
  });
});

describe("collectNow", () => {
  const nothing = { firstSpinOwed: false, bonusClaimable: false, spinReady: false };
  it("puts the first game's spin before the chest, and the chest before any other spin", () => {
    expect(collectNow({ firstSpinOwed: true, bonusClaimable: true, spinReady: true })).toBe("spin");
    expect(collectNow({ ...nothing, bonusClaimable: true, spinReady: true })).toBe("bonus");
    expect(collectNow({ ...nothing, spinReady: true })).toBe("spin");
    expect(collectNow(nothing)).toBeNull();
  });
});
