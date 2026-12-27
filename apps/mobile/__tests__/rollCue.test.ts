import { describe, expect, it } from "vitest";
import { firstRollDoneOnUpdate, rollCueFor } from "../src/lib/rollCue";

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
