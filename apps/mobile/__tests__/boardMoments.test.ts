/**
 * Which board effect plays, where, and when (render/boardMoments.ts).
 *
 * The states here come out of the real engine, so the payload the effects read
 * is the one the game produces. What matters most is the timing: a ring that
 * shows before the pawn lands, or an old move that replays after a reconnect,
 * looks like a bug in the game itself.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyMove,
  createGame,
  frenzyRoll,
  fromRelativeIndex,
  rollDice,
  type Color,
  type GameState,
  type TokenPosition,
} from "@ludo/engine";
import { moveTouchdownMs } from "../src/lib/moveTiming";
import {
  MOMENT_MS,
  advanceTrail,
  homeArrival,
  startTrail,
  momentsBetween,
  nudgeDelay,
  sparksFor,
  type MomentKind,
} from "../src/render/boardMoments";

const PLAYERS = [
  { id: "p1", userId: "u1" },
  { id: "p2", userId: "u2" },
];

/** Two seats, with the first one to move and holding `dice`. */
function table(dice: number, place: (color: Color, nth: number) => TokenPosition | undefined): GameState {
  const s = createGame(PLAYERS, { gameId: "g1" });
  const seen = new Map<Color, number>();
  return {
    ...s,
    phase: "awaiting-move",
    diceValue: dice,
    tokens: s.tokens.map((t) => {
      const nth = seen.get(t.color) ?? 0;
      seen.set(t.color, nth + 1);
      return { ...t, position: place(t.color, nth) ?? t.position };
    }),
  };
}

const probe = createGame(PLAYERS, { gameId: "g1" });
const mover = probe.players.find((p) => p.id === probe.currentTurnPlayerId)!;
const other = probe.players.find((p) => p.id !== probe.currentTurnPlayerId)!;
const firstTokenOf = (s: GameState, color: Color) => s.tokens.find((t) => t.color === color)!;
const move = (s: GameState) => applyMove(s, { tokenId: firstTokenOf(s, mover.color).id });
const kinds = (list: { kind: MomentKind }[]) => list.map((m) => m.kind);

/** The mover is three cells behind an opponent's pawn on a plain cell. */
function captureTable(): GameState {
  const hit = fromRelativeIndex(mover.color, 5);
  return table(3, (color, nth) =>
    nth !== 0 ? undefined : color === mover.color ? fromRelativeIndex(mover.color, 2) : color === other.color ? hit : undefined,
  );
}

describe("a capture", () => {
  const prev = captureTable();
  const next = move(prev);

  it("is marked on the square, in the captured pawn's colour, as the mover lands", () => {
    const hit = momentsBetween(prev, next, mover.color).find((m) => m.kind === "capture")!;
    expect(hit.color).toBe(other.color);
    expect(hit.position).toEqual(fromRelativeIndex(mover.color, 5));
    expect(hit.delayMs).toBe(moveTouchdownMs(mover.color, fromRelativeIndex(mover.color, 2), fromRelativeIndex(mover.color, 5)));
    expect(hit.delayMs).toBeGreaterThan(0);
  });

  it("counts as mine for the player who captured and the player who was captured", () => {
    const mine = (me?: Color) => momentsBetween(prev, next, me).find((m) => m.kind === "capture")!.mine;
    expect(mine(mover.color)).toBe(true);
    expect(mine(other.color)).toBe(true);
    const third = (["red", "green", "yellow", "blue"] as Color[]).find((c) => c !== mover.color && c !== other.color)!;
    expect(mine(third)).toBe(false);
  });

  it("counts as mine for everyone on a shared phone", () => {
    expect(momentsBetween(prev, next, undefined).find((m) => m.kind === "capture")!.mine).toBe(true);
  });

  it("nudges the board on a strong phone, only for a capture that involves me", () => {
    const list = momentsBetween(prev, next, mover.color);
    const third = (["red", "green", "yellow", "blue"] as Color[]).find((c) => c !== mover.color && c !== other.color)!;
    expect(nudgeDelay(list, "full")).toBe(list.find((m) => m.kind === "capture")!.delayMs);
    expect(nudgeDelay(list, "light")).toBeNull();
    expect(nudgeDelay(list, "still")).toBeNull();
    expect(nudgeDelay(momentsBetween(prev, next, third), "full")).toBeNull();
  });
});

describe("a pawn leaving the yard", () => {
  const prev = table(6, () => undefined);
  const next = move(prev);

  it("gets a ring on its start square in its own colour, once it has landed", () => {
    const list = momentsBetween(prev, next, mover.color);
    expect(kinds(list)).toEqual(["exit"]);
    expect(list[0]!.color).toBe(mover.color);
    expect(list[0]!.position).toEqual(fromRelativeIndex(mover.color, 0));
    expect(list[0]!.delayMs).toBe(moveTouchdownMs(mover.color, "home", fromRelativeIndex(mover.color, 0)));
  });
});

describe("a pawn reaching home", () => {
  const from = fromRelativeIndex(mover.color, 54);
  const prev = table(2, (color, nth) => (color === mover.color && nth === 0 ? from : undefined));
  const next = move(prev);

  it("lights the centre in its colour as it lands", () => {
    expect(firstTokenOf(next, mover.color).position).toBe("finished");
    const home = momentsBetween(prev, next, mover.color).find((m) => m.kind === "home")!;
    expect(home.color).toBe(mover.color);
    expect(home.delayMs).toBe(moveTouchdownMs(mover.color, from, "finished"));
  });

  it("tells the counter which seat to wait for and how long", () => {
    expect(homeArrival(next)).toEqual({ color: mover.color, ms: moveTouchdownMs(mover.color, from, "finished") });
    expect(homeArrival(prev)).toBeNull();
    expect(homeArrival(move(captureTable()))).toBeNull();
  });
});

describe("my turn", () => {
  const prev = table(3, (color, nth) => (color === mover.color && nth === 0 ? fromRelativeIndex(mover.color, 2) : undefined));
  const next = move(prev);

  it("brightens my yard once the pawn before me has landed", () => {
    expect(next.currentTurnPlayerId).toBe(other.id);
    const list = momentsBetween(prev, next, other.color);
    expect(kinds(list)).toEqual(["turn"]);
    expect(list[0]!.color).toBe(other.color);
    expect(list[0]!.delayMs).toBe(
      moveTouchdownMs(mover.color, fromRelativeIndex(mover.color, 2), fromRelativeIndex(mover.color, 5)),
    );
  });

  it("does nothing when the turn goes to somebody else", () => {
    expect(momentsBetween(prev, next, mover.color)).toEqual([]);
  });

  it("follows every seat on a shared phone, where each turn is somebody's", () => {
    expect(kinds(momentsBetween(prev, next, undefined))).toEqual(["turn"]);
  });

  it("does not repeat when I keep the turn", () => {
    const six = table(6, (color, nth) => (color === mover.color && nth === 0 ? fromRelativeIndex(mover.color, 2) : undefined));
    const kept = move(six);
    expect(kept.currentTurnPlayerId).toBe(mover.id);
    expect(momentsBetween(six, kept, mover.color)).toEqual([]);
  });
});

describe("nothing plays", () => {
  const prev = captureTable();
  const next = move(prev);

  it("when the board first appears, or for another game, or after the end", () => {
    expect(momentsBetween(null, next, mover.color)).toEqual([]);
    expect(momentsBetween({ ...prev, gameId: "g0" }, next, mover.color)).toEqual([]);
    expect(momentsBetween({ ...prev, status: "finished" }, next, mover.color)).toEqual([]);
  });

  it("when a reconnect hands over the same position again", () => {
    expect(momentsBetween(next, structuredClone(next), mover.color)).toEqual([]);
  });

  it("for a roll", () => {
    const waiting: GameState = { ...table(1, () => undefined), phase: "awaiting-roll", diceValue: null };
    const rolled = rollDice(waiting, () => 0.99).newState;
    expect(rolled.currentTurnPlayerId).toBe(waiting.currentTurnPlayerId);
    expect(momentsBetween(waiting, rolled, mover.color)).toEqual([]);
  });
});

describe("Frenzy, where every seat moves at once", () => {
  const deal = createGame(PLAYERS, { gameId: "g1", frenzy: true });
  const prev = frenzyRoll(deal, mover.id, () => 0.99).newState;
  const next = applyMove(prev, { tokenId: firstTokenOf(prev, mover.color).id });

  it("plays only what happens to me, so four seats do not bury the board in rings", () => {
    expect(kinds(momentsBetween(prev, next, mover.color))).toEqual(["exit"]);
    expect(momentsBetween(prev, next, other.color)).toEqual([]);
  });

  it("has no turn to announce", () => {
    const passed: GameState = { ...next, currentTurnPlayerId: other.id };
    expect(kinds(momentsBetween({ ...prev, currentTurnPlayerId: mover.id }, passed, other.color))).toEqual([]);
  });
});

describe("the sparks", () => {
  it("fly on strong phones, a few on weak ones for a capture, none when motion is off", () => {
    expect(sparksFor("capture", "full").length).toBeGreaterThan(sparksFor("capture", "light").length);
    expect(sparksFor("capture", "light").length).toBeGreaterThan(0);
    expect(sparksFor("home", "full").length).toBeGreaterThan(0);
    expect(sparksFor("home", "light")).toEqual([]);
    for (const kind of ["capture", "exit", "home", "turn"] as MomentKind[]) expect(sparksFor(kind, "still")).toEqual([]);
    for (const tier of ["full", "light"] as const) {
      expect(sparksFor("exit", tier)).toEqual([]);
      expect(sparksFor("turn", tier)).toEqual([]);
    }
  });

  it("are the same every time, and the same object, so a re-render redraws nothing", () => {
    expect(sparksFor("capture", "full")).toBe(sparksFor("capture", "full"));
  });

  it("stay inside their reach", () => {
    for (const s of [...sparksFor("capture", "full"), ...sparksFor("home", "full"), ...sparksFor("capture", "light")]) {
      expect(Math.hypot(s.x, s.y)).toBeLessThanOrEqual(1);
      expect(s.r).toBeGreaterThan(0);
      expect(s.r).toBeLessThan(0.25);
    }
  });
});

describe("the length of an effect", () => {
  it("is over inside a second, so it never holds up the next roll", () => {
    for (const ms of Object.values(MOMENT_MS)) {
      expect(ms).toBeGreaterThanOrEqual(300);
      expect(ms).toBeLessThanOrEqual(900);
    }
  });
});

describe("the list the board keeps on screen", () => {
  const prev = captureTable();
  const next = move(prev);

  it("starts empty, and picks up what a new state brings", () => {
    const first = startTrail(prev);
    expect(first.live).toEqual([]);
    const after = advanceTrail(first, next, mover.color, 1_000);
    expect(after.fresh.map((m) => m.kind)).toContain("capture");
    expect(after.live).toEqual(after.fresh);
  });

  it("lets an effect finish when the next state lands in the middle of it", () => {
    const after = advanceTrail(startTrail(prev), next, mover.color, 1_000);
    const again = advanceTrail(after, structuredClone(next), mover.color, 1_100);
    expect(again.fresh).toEqual([]);
    expect(again.live).toBe(after.live);
  });

  it("drops the ones that are over", () => {
    const after = advanceTrail(startTrail(prev), next, mover.color, 1_000);
    expect(advanceTrail(after, structuredClone(next), mover.color, 60_000).live).toEqual([]);
  });

  it("gives two effects of the same kind their own identity, so the second one plays", () => {
    const one = advanceTrail(startTrail(prev), next, mover.color, 1_000);
    const two = advanceTrail({ ...one, state: prev }, structuredClone(next), mover.color, 1_010);
    const ids = two.live.map((m) => m.id);
    expect(ids.length).toBe(one.live.length * 2);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is wiped by a new game", () => {
    const after = advanceTrail(startTrail(prev), next, mover.color, 1_000);
    expect(advanceTrail(after, { ...prev, gameId: "g2" }, mover.color, 1_010).live).toEqual([]);
  });
});

describe("the cost of an effect", () => {
  const src = (file: string) => readFileSync(join(__dirname, "..", "src", "components", file), "utf8");

  // A new Skia surface in the middle of a game is a visible hitch on a weak
  // phone. The effects are drawn in the pawns' own canvas, which is already
  // repainting while a pawn walks.
  it("is no new canvas: the board still has its two, and the effects have none", () => {
    expect(src("Board.tsx").match(/<Canvas\b/g)).toHaveLength(2);
    expect(src("BoardMoments.tsx")).not.toMatch(/<Canvas\b/);
  });
});
