import { describe, expect, it } from "vitest";

import { coinRows, coinWays, coinsFit, type CoinsNow } from "../src/lib/getCoins";
import { dailyRoad } from "../src/lib/dailyRoad";
import { SCREENS, type Screen } from "./mocks/screens";

const economy = { dailyBonusBase: 50, streakStep: 25, streakMaxDay: 7, gemDay: 7, gemAmount: 5 };
const road = (streakDay: number, bonusClaimable: boolean) => dailyRoad({ streakDay, bonusClaimable }, economy, true);
const quota = (remaining: number) => ({ amount: 100, cap: 8, used: 8 - remaining, remaining, enabled: true });

/** His phone on the evening he asked: bonus taken, spin counting down, eight ads left. */
const NOW: CoinsNow = {
  known: true,
  rescue: null,
  road: road(3, false),
  spin: { kind: "countdown", ms: (8 * 60 + 17) * 60_000 },
  wheel: "silver",
  ad: { ready: true, quota: quota(8) },
  coinsPerGem: 10,
  invite: { coins: 200, games: 2 },
};
const ways = (over: Partial<CoinsNow> = {}) => coinWays({ ...NOW, ...over });
const way = (id: string, over: Partial<CoinsNow> = {}) => ways(over).find((w) => w.id === id);

describe("coinWays", () => {
  it("lists every way, in the same places every time", () => {
    expect(ways().map((w) => w.id)).toEqual(["bonus", "spin", "ad", "gems", "invite"]);
    expect(ways({ road: road(3, true), spin: { kind: "ready", count: 1 } }).map((w) => w.id)).toEqual(["bonus", "spin", "ad", "gems", "invite"]);
  });

  it("offers the rescue coins first, and only when the server does", () => {
    expect(ways({ rescue: 100 })[0]).toMatchObject({ id: "rescue", now: true, pays: 100 });
    expect(way("rescue")).toBeUndefined();
  });

  it("pays the bonus that is waiting, and promises tomorrow's once it is taken", () => {
    expect(way("bonus", { road: road(3, true) })).toMatchObject({ now: true, pays: 125, detail: "Day 4 is ready" });
    expect(way("bonus", { road: road(0, true) })).toMatchObject({ now: true, pays: 50, detail: "Day 1 is ready" });
    expect(way("bonus", { road: road(7, true) })).toMatchObject({ now: true, pays: 200, detail: "Day 7 is ready" });
    expect(way("bonus")).toMatchObject({ now: false, pays: null, detail: "Tomorrow: 125 coins" });
    expect(way("bonus", { road: road(7, false) })!.detail).toBe("Tomorrow: 200 coins");
  });

  it("promises nothing about the bonus before the wallet has been read", () => {
    expect(way("bonus", { known: false, road: road(0, false) })).toMatchObject({ now: false, pays: null, detail: "Loading…" });
  });

  it("says when the next spin is, and names the wheel that is waiting", () => {
    expect(way("spin")).toMatchObject({ now: false, free: false, detail: "Next spin in 8h 17m" });
    expect(way("spin", { spin: { kind: "ready", count: 2 } })).toMatchObject({ now: true, free: true, detail: "Silver wheel" });
    expect(way("spin", { spin: { kind: "ready", count: 1 }, wheel: "firstGame" })!.detail).toBe("First game bonus");
    expect(way("spin", { spin: { kind: "locked" } })).toMatchObject({ now: false, detail: "Finish an online game" });
  });

  it("leaves out what is switched off", () => {
    expect(ways({ spin: { kind: "hidden" }, ad: null, coinsPerGem: null, invite: null }).map((w) => w.id)).toEqual(["bonus"]);
    expect(way("ad", { ad: { ready: true, quota: { ...quota(8), enabled: false } } })).toBeUndefined();
  });

  it("keeps the ad's place when there is none to show, and says why", () => {
    expect(way("ad")).toMatchObject({ now: true, pays: 100, detail: "8 left today" });
    expect(way("ad", { ad: { ready: true, quota: quota(1) } })).toMatchObject({ now: true, detail: "1 left today" });
    expect(way("ad", { ad: { ready: true, quota: quota(0) } })).toMatchObject({ now: false, pays: null, detail: "None left today" });
    expect(way("ad", { ad: { ready: false, quota: quota(8) } })).toMatchObject({ now: false, pays: null, detail: "Not available right now" });
  });

  it("still offers the ad when the server hasn't said how many are left", () => {
    expect(way("ad", { ad: { ready: true, quota: null } })).toMatchObject({ now: true, pays: null, detail: "A short video for coins" });
  });

  it("shows what a friend is worth, though not as something to take now", () => {
    expect(way("invite")).toMatchObject({ now: false, pays: 200, detail: "When they finish 2 games" });
    expect(way("invite", { invite: { coins: 2000, games: 3 } })).toMatchObject({ pays: 2000, detail: "When they finish 3 games" });
  });
});

describe("coinRows", () => {
  const shape = (over: Partial<CoinsNow> = {}) => coinRows(ways(over)).map((r) => r.map((w) => w.id).join("+"));

  it("sets them two and two, with a wide one for whatever is left over", () => {
    expect(shape()).toEqual(["bonus+spin", "ad+gems", "invite"]);
    expect(shape({ spin: { kind: "hidden" } })).toEqual(["bonus+ad", "gems+invite"]);
    expect(shape({ invite: null })).toEqual(["bonus+spin", "ad+gems"]);
    expect(shape({ ad: null, invite: null })).toEqual(["bonus+spin", "gems"]);
  });

  it("gives the rescue coins a row of their own above the rest", () => {
    expect(shape({ rescue: 100 })).toEqual(["rescue", "bonus+spin", "ad+gems", "invite"]);
  });
});

describe("coinsFit", () => {
  const ALL = Object.keys(SCREENS) as Screen[];
  const fit = (s: Screen, over: Partial<CoinsNow> = {}) => coinsFit({ ...SCREENS[s], rows: coinRows(ways(over)) });

  it.each(ALL)("shows all of it on %s", (s) => {
    const f = fit(s);
    expect(f.estimate).toBeLessThanOrEqual(f.room);
  });

  it.each(ALL.filter((s) => s !== "iPhone SE (1st gen)"))("and the rescue coins too on %s", (s) => {
    const f = fit(s, { rescue: 100 });
    expect(f.estimate).toBeLessThanOrEqual(f.room);
  });

  it("is full size on an ordinary phone and a tablet, and slim on a small one", () => {
    for (const s of ["iPhone 15 Pro", "iPhone 15 Pro Max", "iPad 10.9"] as const) expect(fit(s)).toMatchObject({ slim: false, art: 1 });
    expect(fit("iPhone SE (3rd gen)").slim).toBe(true);
    expect(fit("iPad 10.9").tile).toBeGreaterThan(fit("iPhone 15 Pro").tile);
  });
});
