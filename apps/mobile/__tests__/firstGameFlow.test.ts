import { describe, expect, it } from "vitest";
import {
  afterClaim,
  claimDue,
  firstGameHint,
  headedForGame,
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

describe("headedForGame", () => {
  const home = { atHome: true, connecting: false, enteringCode: false };
  it("is false for a player who is simply on Home", () => {
    expect(headedForGame(home)).toBe(false);
  });
  it("is true in a game or its lobby, and while an online game is being found", () => {
    expect(headedForGame({ ...home, atHome: false })).toBe(true);
    expect(headedForGame({ ...home, connecting: true })).toBe(true);
  });
  it("is true while a friend's room code is being typed in", () => {
    // The name screen used to open over the code box, and a code typed into it
    // became the player's name.
    expect(headedForGame({ ...home, enteringCode: true })).toBe(true);
  });
  it("keeps the name question back until the code box is closed", () => {
    const typing = stageOnHome("playing", 0, headedForGame({ ...home, enteringCode: true }));
    expect(nameWaitsForFirstGame(true, true, typing, true)).toBe(true);
    const closed = stageOnHome(typing, 0, headedForGame(home));
    expect(nameWaitsForFirstGame(true, true, closed, true)).toBe(false);
  });
});

describe("nameWaitsForFirstGame", () => {
  it("waits during and after the game until the reward step is over", () => {
    expect(nameWaitsForFirstGame(true, true, "playing", true)).toBe(true);
    expect(nameWaitsForFirstGame(true, true, "reward", true)).toBe(true);
    expect(nameWaitsForFirstGame(true, true, "done", true)).toBe(false);
  });
  it("does not hold the name back while a reward is merely owed", () => {
    expect(nameWaitsForFirstGame(true, true, "owed", true)).toBe(false);
  });
  it("waits before the intro decision while the switch is on", () => {
    expect(nameWaitsForFirstGame(true, false, "none", true)).toBe(true);
  });
  it("never waits for a player the intro retired, or with the switch off", () => {
    expect(nameWaitsForFirstGame(true, true, "none", true)).toBe(false);
    expect(nameWaitsForFirstGame(false, false, "none", true)).toBe(false);
  });
  it("waits for the switch to be read before asking a new player", () => {
    // On a slow connection the switch still read "off" from the defaults, so
    // the name screen opened and was pulled away when the real answer came.
    expect(nameWaitsForFirstGame(false, false, "none", false)).toBe(true);
  });
  it("does not wait for the switch when it could not change the answer", () => {
    expect(nameWaitsForFirstGame(false, true, "none", false)).toBe(false);
    expect(nameWaitsForFirstGame(false, true, "owed", false)).toBe(false);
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
