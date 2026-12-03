import { describe, expect, it } from "vitest";
import { introAction, nameWaitsForFirstGame, stageOnHome } from "../src/lib/firstGameFlow";

describe("introAction", () => {
  it("starts the game only when the switch is on", () => {
    expect(introAction("show", true)).toBe("autoStart");
    expect(introAction("show", false)).toBe("intro");
  });
  it("passes wait and never through, switch or not", () => {
    for (const on of [true, false]) {
      expect(introAction("wait", on)).toBe("wait");
      expect(introAction("never", on)).toBe("never");
    }
  });
});

describe("stageOnHome", () => {
  it("owes the reward once a game was finished", () => {
    expect(stageOnHome("playing", 1, false)).toBe("reward");
  });
  it("retires on a skip with nothing played", () => {
    expect(stageOnHome("playing", 0, false)).toBe("done");
  });
  it("stays while the game is on screen", () => {
    expect(stageOnHome("playing", 0, true)).toBe("playing");
  });
  it("never moves the other stages", () => {
    for (const s of ["none", "reward", "done"] as const) expect(stageOnHome(s, 5, false)).toBe(s);
  });
});

describe("nameWaitsForFirstGame", () => {
  it("waits during and after the game until the reward step is over", () => {
    expect(nameWaitsForFirstGame(true, true, "playing")).toBe(true);
    expect(nameWaitsForFirstGame(true, true, "reward")).toBe(true);
    expect(nameWaitsForFirstGame(true, true, "done")).toBe(false);
  });
  it("waits before the intro decision while the switch is on", () => {
    expect(nameWaitsForFirstGame(true, false, "none")).toBe(true);
  });
  it("never waits for a player the intro retired, or with the switch off", () => {
    expect(nameWaitsForFirstGame(true, true, "none")).toBe(false);
    expect(nameWaitsForFirstGame(false, false, "none")).toBe(false);
  });
});
