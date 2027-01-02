/** The one line under the board: what it says, and that it can never move the board. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createGame, rollDice } from "@ludo/engine";
import { LOCALES, translate, type StringKey } from "../src/i18n";
import { project } from "../src/lib/projection";
import { spokenStatus, statusLine, type StatusInput } from "../src/lib/statusLine";

const t = (key: StringKey) => translate("en", key);
const SRC = join(__dirname, "..", "src");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

/** Somebody else's turn, and nothing to tell. */
const QUIET: StatusInput = { finished: false, rollCue: false, hint: undefined, news: null, canAct: false, phase: "awaiting-roll", moves: 0, note: null };
const say = (over: Partial<StatusInput>) => statusLine(t, { ...QUIET, ...over });

describe("what the line says", () => {
  it("is empty on somebody else's turn: the ring and the die show whose it is", () => {
    expect(say({})).toBe("");
    expect(say({ phase: "awaiting-move", moves: 2 })).toBe("");
  });

  it("tells the player their own next step", () => {
    expect(say({ canAct: true })).toBe("Tap the die to roll");
    expect(say({ canAct: true, phase: "awaiting-move", moves: 2 })).toBe("Tap a glowing token to move");
    expect(say({ canAct: true, phase: "awaiting-move", moves: 0 })).toBe("No moves — passing…");
  });

  it("puts the first-roll cue before everything, then Frenzy's own words, then news", () => {
    const all = { rollCue: true, hint: "Recharging…", news: "Red wins!", canAct: true, phase: "awaiting-move", moves: 1, note: "note" } as const;
    expect(say(all)).toBe("Tap the die to roll");
    expect(say({ ...all, rollCue: false })).toBe("Recharging…");
    expect(say({ ...all, rollCue: false, hint: undefined })).toBe("Red wins!");
    expect(say({ ...all, rollCue: false, hint: undefined, news: null })).toBe("Tap a glowing token to move");
  });

  it("keeps the bot note up on every turn while the bot plays for the player", () => {
    expect(say({ note: "Bot is playing" })).toBe("Bot is playing");
  });

  it("says only who won once the game is over", () => {
    expect(say({ finished: true, news: "Red wins!", hint: "Tap the die to roll" })).toBe("Red wins!");
    expect(say({ finished: true, hint: "Tap the die to roll" })).toBe("");
  });
});

describe("what a screen reader says", () => {
  it("still names whose turn it is when the line is empty", () => {
    expect(spokenStatus("Waiting for Yellow…", "")).toBe("Waiting for Yellow…");
  });

  it("adds the line, and never says the same words twice", () => {
    expect(spokenStatus("Your turn — roll", "Tap the die to roll")).toBe("Your turn — roll. Tap the die to roll");
    expect(spokenStatus("Red wins!", "Red wins!")).toBe("Red wins!");
    for (const locale of LOCALES) {
      const busted = translate(locale, "status.busted");
      expect(spokenStatus(translate(locale, "status.bustedWaitingFor", { name: "X" }), busted)).not.toMatch(new RegExp(`${busted}.*${busted}`));
    }
  });
});

describe("news from an online game", () => {
  const PLAYERS = [
    { id: "p1", userId: "u1", color: "red" as const },
    { id: "p2", userId: "u2", color: "yellow" as const },
  ];
  const six = () => 0.99;

  it("has none on an ordinary turn", () => {
    const game = createGame(PLAYERS);
    expect(project(game, "p1").news).toBeNull();
    expect(project(game, "p2").news).toBeNull();
    expect(project(rollDice(game, six).newState, "p2").news).toBeNull();
  });

  it("tells both players about three sixes, each in their own way", () => {
    const { newState } = rollDice({ ...createGame(PLAYERS), consecutiveSixes: 2 }, six);
    expect(project(newState, "p1").news).toBe("Three 6s — turn forfeited");
    expect(project(newState, "p2").news).toMatch(/your turn/i);
  });

  it("tells a player who is done that they are watching, and everyone who won", () => {
    const game = createGame([...PLAYERS, { id: "p3", userId: "u3", color: "green" as const }]);
    expect(project({ ...game, currentTurnPlayerId: "p2", finishedOrder: ["p1"] }, "p1").news).toMatch(/watching/i);
    const over = { ...game, status: "finished" as const, winnerPlayerId: "p1", finishedOrder: ["p1", "p2", "p3"] };
    expect(project(over, "p2").news).toBe("Red wins!");
  });
});

describe("the board never moves for it", () => {
  it("draws the line in a box of fixed height", () => {
    const source = read("components/StatusLine.tsx");
    expect(source).toMatch(/height: Math\.round\(/);
    expect(source).not.toMatch(/minHeight|lineHeight:/);
  });

  it("is the only text between the board and the buttons", () => {
    const source = read("components/GameView.tsx");
    expect(source.match(/<StatusLine\b/g)).toHaveLength(1);
    expect(source).not.toContain("waitingLabel");
  });

  it("floats the connection note over the game", () => {
    const source = read("components/GameView.tsx");
    const around = source.slice(source.indexOf("{notice}") - 220, source.indexOf("{notice}"));
    expect(around).toContain('position: "absolute"');
  });
});
