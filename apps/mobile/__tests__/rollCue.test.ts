import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { firstRollDoneOnUpdate, rollCueFor } from "../src/lib/rollCue";

const SRC = join(__dirname, "..", "src");

describe("firstRollDoneOnUpdate", () => {
  it("retires the cue for an existing player who is past the intro", () => {
    expect(firstRollDoneOnUpdate({ introSeen: true, firstGameStage: "none" })).toBe(true);
    expect(firstRollDoneOnUpdate({ introSeen: true, firstGameStage: "done" })).toBe(true);
    expect(firstRollDoneOnUpdate({ introSeen: true, firstGameStage: "reward" })).toBe(true);
  });

  it("keeps the cue for a new player the update reaches mid-intro", () => {
    // A store install reloads into the newest OTA during the intro, before
    // introSeen is set: that player has never played a game.
    expect(firstRollDoneOnUpdate({ introSeen: false, firstGameStage: "none" })).toBe(false);
  });

  it("keeps the cue while the first game is still to be finished", () => {
    // "playing" or "owed": the intro is behind them but no game is finished,
    // which is where the players who never rolled sit.
    expect(firstRollDoneOnUpdate({ introSeen: true, firstGameStage: "playing" })).toBe(false);
    expect(firstRollDoneOnUpdate({ introSeen: true, firstGameStage: "owed" })).toBe(false);
  });

  it("reads a stored profile missing either field as new", () => {
    expect(firstRollDoneOnUpdate({})).toBe(false);
    expect(firstRollDoneOnUpdate({ firstGameStage: "done" })).toBe(false);
  });
});

describe("rollCueFor", () => {
  it("cues a player who has never rolled, while their die waits for a roll", () => {
    expect(rollCueFor(false, true)).toBe(true);
  });

  it("never cues once the first roll is done", () => {
    expect(rollCueFor(true, true)).toBe(false);
  });

  it("never cues a die that cannot be rolled right now", () => {
    // Someone else's turn, autopilot, a held die, or the pause menu open.
    expect(rollCueFor(false, false)).toBe(false);
  });
});

describe("the first roll is remembered", () => {
  // The cue is for someone who has never rolled, so a roll in any mode has to
  // retire it. Frenzy was missed at first: a Frenzy regular got the cue at
  // their next online table.
  const screens = readdirSync(join(SRC, "screens"))
    .filter((f) => f.endsWith(".tsx"))
    .map((file) => ({ file, source: readFileSync(join(SRC, "screens", file), "utf8") }))
    .filter(({ source }) => source.includes("<GameView\n"));

  it("finds the game screens", () => {
    expect(screens.length).toBeGreaterThanOrEqual(3);
  });

  it.each(screens)("$file marks it when the player rolls", ({ source }) => {
    const onRoll = source.slice(source.indexOf("onRoll={")).split("onSelectToken=")[0];
    expect(onRoll).toMatch(/markFirstRollDone\(\);/);
  });
});

describe("the pulsing ring", () => {
  // Reanimated follows the phone's Reduce Motion unless told otherwise, and a
  // reduced animation jumps to its end, where this ring is fully faded. The
  // component picks the still ring itself, so by the time it animates the
  // player has asked for motion (lib/motionTier.ts: their choice in the app
  // wins over the phone's).
  it("runs whatever the phone's own setting, on both the pulse and its repeat", () => {
    const source = readFileSync(join(SRC, "components", "RollCue.tsx"), "utf8");
    const pulse = source.slice(source.indexOf("pulse.value = withRepeat("), source.indexOf("return () => cancelAnimation"));
    expect(pulse.match(/ReduceMotion\.Never/g)).toHaveLength(2);
  });
});

describe("the roll line", () => {
  // With one set (20 or 25), an Android 17 emulator showed the Hindi, Nepali
  // and Bengali lines without their last word: "tap the die" came out as
  // "die". At 20, iOS cut the tops off the letters.
  it("sets no line height, so no language is cut", () => {
    const source = readFileSync(join(SRC, "components", "GameView.tsx"), "utf8");
    const block = source.slice(source.indexOf("const messageBlock = ("), source.indexOf("const unread = "));
    expect(block).toContain('t("game.tapDieToRoll")');
    expect(block).not.toMatch(/lineHeight:/);
  });
});
