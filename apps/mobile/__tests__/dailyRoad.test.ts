import { describe, expect, it } from "vitest";

import { CHEST, SQUARE_EDGE, dailyRoad, roadFit } from "../src/lib/dailyRoad";
import { nextDailyBonus, tomorrowsBonus } from "../src/lib/economy";
import { SCREENS, type Screen } from "./mocks/screens";

const economy = { dailyBonusBase: 50, streakStep: 25, streakMaxDay: 7, gemDay: 7, gemAmount: 5 };
const road = (streakDay: number, bonusClaimable: boolean, gems = true, over = {}) =>
  dailyRoad({ streakDay, bonusClaimable }, { ...economy, ...over }, gems);
const states = (r: ReturnType<typeof road>) => r.days.map((d) => d.state[0]).join("");

describe("dailyRoad", () => {
  it("starts in the yard, before day 1 and after a missed day", () => {
    const r = road(0, true);
    expect(r.pawn).toBe(0);
    expect(states(r)).toBe("tllllll");
    expect(r.claim).toEqual({ coins: 50, gems: 0 });
    expect(r.tomorrow).toBeNull();
  });

  it.each([1, 2, 3, 4, 5, 6])("with %i days taken and today waiting, the pawn stands on the last one", (n) => {
    const r = road(n, true);
    expect(r.pawn).toBe(n);
    expect(states(r)).toBe("d".repeat(n) + "t" + "l".repeat(6 - n));
    expect(r.claim!.coins).toBe(nextDailyBonus(n, economy));
    expect(r.home).toBe(false);
  });

  it.each([1, 2, 3, 4, 5, 6])("with day %i taken today, nothing is waiting and tomorrow is the next square", (n) => {
    const r = road(n, false);
    expect(r.pawn).toBe(n);
    expect(states(r)).toBe("d".repeat(n) + "l".repeat(7 - n));
    expect(r.claim).toBeNull();
    expect(r.tomorrow!.coins).toBe(nextDailyBonus(n, economy));
  });

  it("promises the gems of day 7 only to a pawn that is not home yet", () => {
    expect(road(3, true).days[6]).toMatchObject({ coins: 200, gems: 5, state: "later" });
    expect(road(6, true).claim).toEqual({ coins: 200, gems: 5 });
    expect(road(6, false).tomorrow).toEqual({ coins: 200, gems: 5 });
    for (const ready of [true, false]) {
      const r = road(7, ready);
      expect(r.home).toBe(true);
      expect(r.pawn).toBe(7);
      expect(r.days[6]!.gems).toBe(0);
      expect(r.claim ?? r.tomorrow).toEqual({ coins: 200, gems: 0 });
    }
    expect(states(road(7, true))).toBe("ddddddt");
    expect(states(road(7, false))).toBe("ddddddd");
  });

  it("never mentions gems while they are switched off", () => {
    for (let n = 0; n <= 7; n++)
      for (const ready of [true, false]) {
        const r = road(n, ready, false);
        expect([...r.days, r.claim, r.tomorrow].every((d) => !d || d.gems === 0)).toBe(true);
      }
  });

  it("says the same about tomorrow as the results screen", () => {
    for (let n = 1; n <= 7; n++) {
      const other = tomorrowsBonus({ streakDay: n, bonusClaimable: false }, economy, true);
      expect(other).toMatchObject({ kind: "tomorrow", ...road(n, false).tomorrow });
    }
  });

  it("follows the server when it changes the number of days or the gem day", () => {
    const short = road(2, true, true, { streakMaxDay: 5, gemDay: 3 });
    expect(states(short)).toBe("ddtll");
    expect(short.claim).toEqual({ coins: 100, gems: 5 });
    expect(road(3, true, true, { streakMaxDay: 5, gemDay: 3 }).days.every((d) => d.gems === 0)).toBe(true);
    expect(road(9, true, true, { streakMaxDay: 5 })).toMatchObject({ pawn: 5, home: true });
  });
});

describe("roadFit", () => {
  const all = Object.keys(SCREENS) as Screen[];
  const fit = (s: Screen, days = 7) => roadFit({ ...SCREENS[s], days });

  it.each(all)("shows all of it on %s", (s) => {
    const f = fit(s);
    expect(f.estimate).toBeLessThanOrEqual(f.room);
  });

  it("is full size on an ordinary phone", () => {
    expect(fit("iPhone 15 Pro")).toMatchObject({ slim: false, square: { w: 88, h: 84 }, roadHeight: 324 });
    expect(fit("iPhone SE (1st gen)").slim).toBe(true);
    expect(fit("iPad 10.9").square.w).toBeGreaterThan(88);
  });

  it.each(all.flatMap((s) => [5, 7, 10].map((n) => [s, n] as const)))("keeps the squares on the card and apart on %s with %i days", (s, n) => {
    const { spots, square, inner, roadHeight } = fit(s, n);
    expect(spots).toHaveLength(n);
    const squares = spots.slice(0, -1);
    for (const [i, a] of squares.entries()) {
      expect(a.x - square.w / 2).toBeGreaterThanOrEqual(-0.01);
      expect(a.x + square.w / 2).toBeLessThanOrEqual(inner + 0.01);
      for (const b of squares.slice(i + 1)) expect(Math.abs(a.x - b.x) >= square.w + 10 || Math.abs(a.y - b.y) >= square.h + 10).toBe(true);
    }
    const home = spots[n - 1]!;
    expect(home.x).toBeCloseTo(inner / 2);
    expect(home.y + square.h / 2).toBeLessThanOrEqual(roadHeight);
  });

  it("runs the pipe from each day to the next, never across the card", () => {
    for (const n of [5, 7, 10]) {
      const { legs, spots } = fit("iPhone 15 Pro", n);
      expect(legs).toHaveLength(n - 1);
      legs.forEach(({ from, to }, i) => {
        expect(from).toEqual(spots[i]);
        expect(from.x === to.x || from.y === to.y).toBe(true);
        // Home is as wide as the road, so the pipe reaches it straight below the day before.
        expect(to.y).toBe(spots[i + 1]!.y);
        if (i < n - 2) expect(to.x).toBe(spots[i + 1]!.x);
      });
    }
  });

  it("points along the way the pawn goes: right, down, left, down", () => {
    expect(fit("iPhone 15 Pro").legs.map((l) => l.turn)).toEqual([0, 0, 90, 180, 180, 90]);
  });

  it.each(all.flatMap((s) => [5, 7, 10].map((n) => [s, n] as const)))("shows at least one whole arrow between any two days on %s with %i days", (s, n) => {
    const { legs, spots, square, inner, arrow, slim, scale } = fit(s, n);
    const chest = CHEST[slim ? "slim" : "full"];
    legs.forEach(({ arrows, turn }) => {
      expect(arrows.length).toBeGreaterThan(0);
      for (const at of arrows) {
        const [halfW, halfH] = turn === 90 ? [arrow, arrow / 2] : [arrow / 2, arrow];
        spots.forEach((spot, i) => {
          const w = i === n - 1 ? inner : square.w;
          const clear = Math.abs(at.x - spot.x) >= w / 2 + halfW - 0.01 || at.y + halfH <= spot.y - square.h / 2 + 0.01 || at.y - halfH >= spot.y + square.h / 2 + SQUARE_EDGE - 0.01;
          expect(clear, `day ${i + 1}`).toBe(true);
        });
        // The chest stands taller than its square.
        const lid = spots[n - 1]!.y - square.h / 2 - (chest.up - (square.h / scale - chest.tall + chest.up) / 2) * scale;
        expect(at.y + halfH).toBeLessThanOrEqual(lid + 1);
      }
    });
  });
});
