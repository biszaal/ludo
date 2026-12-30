/**
 * Reward spin, app side: what the Home tile shows, the
 * countdown, and where the wheel stops. The server decides every prize; these
 * only present what it said.
 */
import { describe, it, expect } from "vitest";
import { firstSpinDue, formatCountdown, msUntilReset, rimMetal, streakFor, tileTickMs, tileView, wheelTarget, type Segment, type SpinState } from "../src/lib/spin";

const NOW = Date.parse("2026-11-22T12:00:00Z");
const RESET = "2026-11-23T00:00:00Z";
const BRONZE: Segment[] = [
  { coins: 25, w: 280 }, { coins: 50, w: 300 }, { coins: 75, w: 150 },
  { coins: 100, w: 120 }, { coins: 150, w: 70 }, { gems: 2, w: 50 },
  { coins: 250, w: 25 }, { coins: 500, w: 4 }, { coins: 1000, w: 1 },
];
const state = (owed: NonNullable<SpinState["owed"]>, resetsAt = RESET): SpinState => ({
  enabled: true,
  owed,
  matchMax: 3,
  tier: "bronze",
  next: null,
  resetsAt,
});

describe("tileView", () => {
  it("is hidden when there is no state or the feature is off", () => {
    expect(tileView(null, NOW)).toEqual({ kind: "hidden" });
    expect(tileView({ enabled: false }, NOW)).toEqual({ kind: "hidden" });
  });

  it("counts every spin owed: first + daily + match", () => {
    expect(tileView(state({ first: "owed", daily: true, match: 2 }), NOW)).toEqual({ kind: "ready", count: 4 });
    expect(tileView(state({ first: "used", daily: false, match: 1 }), NOW)).toEqual({ kind: "ready", count: 1 });
  });

  it("is locked when nothing is owed and the first-game spin is still locked", () => {
    expect(tileView(state({ first: "locked", daily: false, match: 0 }), NOW)).toEqual({ kind: "locked" });
  });

  it("counts down to the reset otherwise", () => {
    expect(tileView(state({ first: "used", daily: false, match: 0 }), NOW)).toEqual({
      kind: "countdown",
      ms: 12 * 60 * 60 * 1000,
    });
  });

  it("never gives a negative countdown once the reset has passed", () => {
    const later = Date.parse("2026-11-23T00:05:00Z");
    expect(tileView(state({ first: "used", daily: false, match: 0 }), later)).toEqual({ kind: "countdown", ms: 0 });
  });
});

describe("formatCountdown", () => {
  it("rounds minutes up, never below one", () => {
    expect(formatCountdown((4 * 60 + 11) * 60_000 + 30_000)).toEqual({ h: 4, m: 12 });
    expect(formatCountdown(20_000)).toEqual({ h: 0, m: 1 });
    expect(formatCountdown(0)).toEqual({ h: 0, m: 1 });
  });
});

describe("wheelTarget", () => {
  it("puts the segment's centre under the top pointer, whole turns ahead", () => {
    const t = wheelTarget(2, 8, 0, 5);
    expect((t + 2 * 45) % 360).toBe(0);
    expect(t).toBeGreaterThanOrEqual(5 * 360);
    expect(t).toBeLessThan(6 * 360);
  });

  it("works from where the last spin stopped", () => {
    const t = wheelTarget(3, 9, 1890, 5);
    expect((t + 3 * 40) % 360).toBe(0);
    expect(t).toBeGreaterThanOrEqual(1890 + 5 * 360);
    expect(t).toBeLessThan(1890 + 6 * 360);
  });

  it("turns the other way too", () => {
    const t = wheelTarget(2, 9, 130, 3, -1);
    expect((((t + 2 * 40) % 360) + 360) % 360).toBeCloseTo(0);
    expect(t).toBeLessThanOrEqual(130 - 3 * 360);
    expect(t).toBeGreaterThan(130 - 4 * 360);
  });

  it("lands segment 0 on a whole turn", () => {
    expect(wheelTarget(0, 5, 0, 3) % 360).toBe(0);
  });
});

describe("msUntilReset", () => {
  it("is the time left to the reset, never negative, and null when there is nothing to count", () => {
    expect(msUntilReset(state({ first: "locked", daily: false, match: 0 }), NOW)).toBe(12 * 60 * 60 * 1000);
    expect(msUntilReset(state({ first: "locked", daily: false, match: 0 }), Date.parse("2026-11-23T00:01:00Z"))).toBe(0);
    expect(msUntilReset(null, NOW)).toBeNull();
    expect(msUntilReset({ enabled: false }, NOW)).toBeNull();
  });
});

describe("tileTickMs", () => {
  it("ticks once a minute, wakes just after a reset that is near, and backs off to a minute once it has passed", () => {
    expect(tileTickMs(5 * 60 * 60 * 1000)).toBe(60_000);
    expect(tileTickMs(30_000)).toBe(31_000);
    expect(tileTickMs(0)).toBe(60_000);
  });
});

describe("rimMetal", () => {
  it("matches the wheel's tier, with the first-game wheel in gold and anything unknown in silver", () => {
    expect(rimMetal("bronze")).toBe("bronze");
    expect(rimMetal("silver")).toBe("silver");
    expect(rimMetal("gold")).toBe("gold");
    expect(rimMetal("firstGame")).toBe("gold");
    expect(rimMetal("weekly")).toBe("silver");
  });
});

describe("streakFor", () => {
  const on = (tier: "bronze" | "silver" | "gold", source: "first" | "daily" | "match" | null = "daily"): SpinState => ({
    enabled: true,
    tier,
    next: source && { source, wheel: tier, segments: BRONZE },
  });

  it("counts today's bonus whether or not it has been collected, up to seven", () => {
    expect(streakFor(on("bronze"), 1, true)?.day).toBe(2);
    expect(streakFor(on("bronze"), 2, false)?.day).toBe(2);
    expect(streakFor(on("bronze"), 0, true)?.day).toBe(1);
    expect(streakFor(on("bronze"), 0, false)?.day).toBe(1);
    expect(streakFor(on("gold"), 7, true)?.day).toBe(7);
  });

  it("says which wheel comes next and how far off it is", () => {
    expect(streakFor(on("bronze"), 1, false)?.next).toEqual({ wheel: "silver", days: 2 });
    expect(streakFor(on("bronze"), 2, false)?.next).toEqual({ wheel: "silver", days: 1 });
    expect(streakFor(on("silver"), 3, false)?.next).toEqual({ wheel: "gold", days: 4 });
    expect(streakFor(on("silver"), 6, false)?.next).toEqual({ wheel: "gold", days: 1 });
    expect(streakFor(on("gold"), 7, false)?.next).toBeNull();
  });

  it("stays away from wheels the streak does not pick, and when the server disagrees", () => {
    expect(streakFor(on("bronze", "match"), 2, false)).toBeNull();
    expect(streakFor(on("bronze", "first"), 2, false)).toBeNull();
    expect(streakFor(on("silver"), 2, false)).toBeNull();
    expect(streakFor(null, 2, false)).toBeNull();
    expect(streakFor({ enabled: false }, 2, false)).toBeNull();
    expect(streakFor(on("bronze", null), 2, false)?.day).toBe(2); // nothing owed: the wheel to come
  });
});

describe("firstSpinDue", () => {
  const owed = (first: "owed" | "used" | "locked"): SpinState => ({
    enabled: true,
    owed: { first, daily: false, match: 0 },
  });

  it("opens once, while the first-game spin is owed", () => {
    expect(firstSpinDue(owed("owed"), false)).toBe(true);
    expect(firstSpinDue(owed("owed"), true)).toBe(false);
  });

  it("stays shut before the first game, after the spin, or with spin off or unread", () => {
    expect(firstSpinDue(owed("locked"), false)).toBe(false);
    expect(firstSpinDue(owed("used"), false)).toBe(false);
    expect(firstSpinDue({ enabled: false }, false)).toBe(false);
    expect(firstSpinDue(null, false)).toBe(false);
  });
});
