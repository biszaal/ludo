import { describe, expect, it } from "vitest";
import { firstGameHint, introAction, nameWaitsForFirstGame, stageOnHome } from "../src/lib/firstGameFlow";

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
  it("keeps the reward owed when the game was left unfinished", () => {
    // Skip sets "done" itself; reaching Home still "playing" means the game
    // was left another way (menu, or the app was closed and the game lost).
    expect(stageOnHome("playing", 0, false)).toBe("owed");
  });
  it("pays an owed reward after the next finished game", () => {
    expect(stageOnHome("owed", 1, false)).toBe("reward");
    expect(stageOnHome("owed", 0, false)).toBe("owed");
    expect(stageOnHome("owed", 1, true)).toBe("owed");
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
  it("does not hold the name back while a reward is merely owed", () => {
    expect(nameWaitsForFirstGame(true, true, "owed")).toBe(false);
  });
  it("waits before the intro decision while the switch is on", () => {
    expect(nameWaitsForFirstGame(true, false, "none")).toBe(true);
  });
  it("never waits for a player the intro retired, or with the switch off", () => {
    expect(nameWaitsForFirstGame(true, true, "none")).toBe(false);
    expect(nameWaitsForFirstGame(false, false, "none")).toBe(false);
  });
});

describe("firstGameHint", () => {
  const on = { enabled: true, coins: 200, gems: 1 };
  it("shows the amounts during the first game and while owed", () => {
    expect(firstGameHint("playing", on, true)).toEqual({ coins: 200, gems: 1 });
    expect(firstGameHint("owed", on, true)).toEqual({ coins: 200, gems: 1 });
  });
  it("hides once the game is over or the reward is settled", () => {
    expect(firstGameHint("playing", on, false)).toBeNull();
    for (const s of ["none", "reward", "done"] as const) expect(firstGameHint(s, on, true)).toBeNull();
  });
  it("hides when the switch is off or nothing would be paid", () => {
    expect(firstGameHint("playing", { ...on, enabled: false }, true)).toBeNull();
    expect(firstGameHint("playing", { enabled: true, coins: 0, gems: 0 }, true)).toBeNull();
  });
});
