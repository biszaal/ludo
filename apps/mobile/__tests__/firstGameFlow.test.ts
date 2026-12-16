import { describe, expect, it } from "vitest";
import {
  afterClaim,
  claimDue,
  firstGameHint,
  nameWaitsForFirstGame,
  stageAfterIntro,
  stageOnHome,
} from "../src/lib/firstGameFlow";

describe("stageAfterIntro", () => {
  it("puts the gift on offer however the intro is left, with the switch on", () => {
    expect(stageAfterIntro("none", true)).toBe("playing");
  });
  it("offers nothing with the switch off", () => {
    expect(stageAfterIntro("none", false)).toBe("none");
  });
  it("never reopens a gift that is already under way or settled", () => {
    for (const stage of ["playing", "owed", "reward", "done"] as const) {
      expect(stageAfterIntro(stage, true)).toBe(stage);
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

describe("claimDue", () => {
  it("claims the moment a game is finished while the gift is on offer", () => {
    // The results screen, not Home: a new player who closes the app there
    // must still be paid (16 Dec: the only new account did exactly that).
    expect(claimDue("playing", 1, false)).toBe(true);
    expect(claimDue("owed", 1, false)).toBe(true);
  });
  it("waits while nothing has been finished", () => {
    expect(claimDue("playing", 0, false)).toBe(false);
    expect(claimDue("owed", 0, false)).toBe(false);
  });
  it("claims an owed reward only while its answer is not on the phone yet", () => {
    expect(claimDue("reward", 1, false)).toBe(true);
    expect(claimDue("reward", 1, true)).toBe(false);
  });
  it("never claims before the offer or after it is settled", () => {
    for (const s of ["none", "done"] as const) expect(claimDue(s, 3, false)).toBe(false);
  });
});

describe("afterClaim", () => {
  it("keeps what was paid for the reward screen on Home", () => {
    expect(afterClaim({ granted: true, coins: 200, gems: 1 })).toEqual({
      stage: "reward",
      payout: { coins: 200, gems: 1 },
    });
  });
  it("settles a refusal, or a phone with no ID, for good", () => {
    expect(afterClaim({ granted: false, coins: 0, gems: 0 })).toEqual({ stage: "done", payout: null });
    expect(afterClaim(null)).toEqual({ stage: "done", payout: null });
  });
});
