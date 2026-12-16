/**
 * The first-game claim is sent when the first game finishes (lib/feedback.ts),
 * not only on Home, and Home and the results screen share one claimer.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { createFirstGameClaim, type ClaimSend } from "../src/lib/firstGameClaim";
import { useProfile } from "../src/store/profileStore";
import { useStats } from "../src/store/statsStore";

const PAID = { granted: true, coins: 200, gems: 1 };

function finishGame(): void {
  useStats.getState().record({
    id: `g-${Math.random()}`,
    mode: "online",
    finishedAt: Date.now(),
    players: 4,
    winnerLabel: "guest123456",
    winnerColor: "red",
    didWin: false,
  });
}

function counting(answer: ClaimSend): { send: ClaimSend; calls: () => number } {
  let n = 0;
  return {
    send: () => {
      n += 1;
      return answer();
    },
    calls: () => n,
  };
}

beforeEach(() => {
  useStats.getState().reset();
  useProfile.setState({ firstGameStage: "playing", firstGamePayout: null });
});

describe("first-game claim", () => {
  it("is sent as soon as the first game is finished, and keeps what was paid", async () => {
    const c = counting(async () => PAID);
    const claim = createFirstGameClaim(c.send);
    finishGame();
    expect(await claim()).toBe("granted");
    expect(c.calls()).toBe(1);
    expect(useProfile.getState().firstGameStage).toBe("reward");
    expect(useProfile.getState().firstGamePayout).toEqual({ coins: 200, gems: 1 });
  });

  it("sends nothing before a game is finished", async () => {
    const c = counting(async () => PAID);
    expect(await createFirstGameClaim(c.send)()).toBe("skipped");
    expect(c.calls()).toBe(0);
    expect(useProfile.getState().firstGameStage).toBe("playing");
  });

  it("sends once when the results screen and Home ask together", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const c = counting(async () => {
      await gate;
      return PAID;
    });
    const claim = createFirstGameClaim(c.send);
    finishGame();
    const a = claim();
    const b = claim();
    release();
    expect(await Promise.all([a, b])).toEqual(["granted", "granted"]);
    expect(c.calls()).toBe(1);
  });

  it("does not ask again once the answer is on the phone", async () => {
    const c = counting(async () => PAID);
    const claim = createFirstGameClaim(c.send);
    finishGame();
    await claim();
    expect(await claim()).toBe("skipped");
    expect(c.calls()).toBe(1);
  });

  it("settles a refusal for good", async () => {
    const claim = createFirstGameClaim(async () => ({ granted: false, coins: 0, gems: 0 }));
    finishGame();
    expect(await claim()).toBe("refused");
    expect(useProfile.getState().firstGameStage).toBe("done");
    expect(useProfile.getState().firstGamePayout).toBeNull();
  });

  it("changes nothing when the call fails, so it can be tried again", async () => {
    let offline = true;
    const claim = createFirstGameClaim(async () => {
      if (offline) throw new Error("offline");
      return PAID;
    });
    finishGame();
    expect(await claim()).toBe("failed");
    expect(useProfile.getState().firstGameStage).toBe("playing");
    expect(useProfile.getState().firstGamePayout).toBeNull();
    offline = false;
    expect(await claim()).toBe("granted");
  });

  it("claims a reward Home found owed when no answer was kept", async () => {
    useProfile.setState({ firstGameStage: "reward" });
    const c = counting(async () => PAID);
    expect(await createFirstGameClaim(c.send)()).toBe("granted");
    expect(c.calls()).toBe(1);
  });

  it("tells the wallet only when something was paid", async () => {
    let told = 0;
    finishGame();
    await createFirstGameClaim(async () => ({ granted: false, coins: 0, gems: 0 }), () => (told += 1))();
    expect(told).toBe(0);
    useProfile.setState({ firstGameStage: "playing", firstGamePayout: null });
    await createFirstGameClaim(async () => PAID, () => (told += 1))();
    expect(told).toBe(1);
  });
});
