import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { chestPicture, dayPicture, friendsBadge, gemPicture, heroLayout, PICTURE_SIZE, stakePicture, whoPicture, type HomePicture } from "../src/lib/homeArt";
import { homeMetrics, HOME_EVENT_STRIP, HOME_GUEST_STRIP } from "../src/lib/layout";

/** The hub's column on each screen (window minus safe areas and the ad strip), its width, and the tablet scale. */
const SCREENS: Array<[string, number, number, number]> = [
  ["iPhone SE (1st gen)", 568 - 20 - 50, 320, 1],
  ["iPhone SE (3rd gen)", 667 - 20 - 50, 375, 1],
  ["small Android", 640 - 24 - 50, 360, 1],
  ["iPhone 13 mini", 812 - 50 - 34 - 50, 375, 1],
  ["iPhone 15 Pro", 852 - 59 - 34 - 50, 393, 1],
  ["iPhone 15 Pro Max", 932 - 62 - 34 - 50, 430, 1],
  ["iPad 10.9", 1180 - 24 - 20 - 50, 600, 1.3],
  ["iPad Pro 12.9", 1366 - 24 - 20 - 50, 600, 1.3],
];
/** The column's side padding, both sides. */
const PAD = 32;

describe("heroLayout", () => {
  const cases = SCREENS.flatMap(([name, column, width, scale]) => [
    [name, column, width, scale] as const,
    [`${name} with the guest strip and event banner`, column - (HOME_GUEST_STRIP + HOME_EVENT_STRIP) * scale, width, scale] as const,
  ]);

  it.each(cases)("keeps every piece inside its box on %s", (_name, column, width, scale) => {
    const w = width - PAD;
    const h = homeMetrics(column, scale).hero;
    const { board, cx, cy, pawns, die } = heroLayout(w, h, scale > 1);
    expect(cx).toBe(w / 2);
    // The tilt lifts the corners about a twentieth of the board.
    expect(cy - board * 0.525).toBeGreaterThanOrEqual(0);
    expect(cy + board * 0.525).toBeLessThanOrEqual(h);
    for (const p of pawns) {
      expect(p.x - p.r).toBeGreaterThanOrEqual(0);
      expect(p.x + p.r).toBeLessThanOrEqual(w);
      expect(p.y - p.r * 2).toBeGreaterThanOrEqual(0);
      expect(p.y + p.r * 1.2).toBeLessThanOrEqual(h);
    }
    expect(die.x + die.size * 0.75).toBeLessThanOrEqual(w);
    expect(die.y + die.size * 0.85).toBeLessThanOrEqual(h);
  });

  // What Home drew before the 3D pieces, from the furniture it had then.
  const BEFORE: Record<string, number> = {
    "iPhone SE (1st gen)": 124,
    "iPhone SE (3rd gen)": 160,
    "iPhone 13 mini": 213,
    "iPhone 15 Pro": 224,
    "iPhone 15 Pro Max": 247,
    "iPad 10.9": 409,
    "iPad Pro 12.9": 409,
  };
  it.each(Object.entries(BEFORE))("draws the board no smaller than it was on %s", (name, was) => {
    const [, column, width, scale] = SCREENS.find((s) => s[0] === name)!;
    const { board } = heroLayout(width - PAD, homeMetrics(column, scale).hero, scale > 1);
    expect(Math.round(board)).toBeGreaterThanOrEqual(was);
  });

  it("puts your pawn in front and nearest: the red one is the biggest", () => {
    const { pawns } = heroLayout(361, 308, false);
    expect(pawns.map((p) => p.team)).toEqual(["green", "blue", "red"]);
    expect(pawns[2]!.r).toBeGreaterThan(pawns[1]!.r);
    expect(pawns[1]!.r).toBeGreaterThan(pawns[0]!.r);
  });
});

describe("friendsBadge", () => {
  it("shows how many friends are online", () => {
    expect(friendsBadge(0, 3)).toEqual({ kind: "online", text: "3" });
  });

  it("lets a waiting request win: it needs an answer", () => {
    expect(friendsBadge(2, 3)).toEqual({ kind: "requests", text: "2" });
  });

  it("stays small past nine", () => {
    expect(friendsBadge(0, 12)).toEqual({ kind: "online", text: "9+" });
    expect(friendsBadge(10, 0)).toEqual({ kind: "requests", text: "9+" });
  });

  it("is not there when there is nothing to say", () => {
    expect(friendsBadge(0, 0)).toBeNull();
  });
});

describe("chestPicture", () => {
  it("opens only for a bonus that is known to be waiting", () => {
    expect(chestPicture(true, false)).toBe("chestOpen");
    expect(chestPicture(false, false)).toBe("chestShut");
    expect(chestPicture(true, true)).toBe("chestShut");
  });
});

describe("Home's pictures", () => {
  const file = (name: string) => join(__dirname, "..", "assets", "images", "home", `${name}.webp`);
  /** Width and height out of an extended (VP8X) WebP header, the kind with alpha. */
  const webpSize = (name: string): [number, number] => {
    const b = readFileSync(file(name));
    expect(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 16), name).toBe("RIFFWEBPVP8X");
    return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  };

  it.each(Object.keys(PICTURE_SIZE) as HomePicture[])("%s is the size the app lays it out at", (name) => {
    expect(existsSync(file(name))).toBe(true);
    expect(webpSize(name)).toEqual(PICTURE_SIZE[name]);
  });
});

describe("the choices' pictures", () => {
  it("piles the coins higher as the entry goes up", () => {
    expect([0, 1, 2].map((i) => stakePicture(i, 3))).toEqual(["coins1", "coins2", "coins3"]);
    expect([0, 1, 2, 3].map((i) => stakePicture(i, 4))).toEqual(["coins1", "coins2", "coins2", "coins3"]);
    expect(stakePicture(0, 1)).toBe("coins1");
  });

  it("draws one coin the same size in every pile", () => {
    // Widths are three quarters of the drawing, so the heights must grow with the pile.
    expect(PICTURE_SIZE.coins1[1]).toBeLessThan(PICTURE_SIZE.coins2[1]);
    expect(PICTURE_SIZE.coins2[1]).toBeLessThan(PICTURE_SIZE.coins3[1]);
  });

  it("adds coins every day of the week, up to the chest", () => {
    expect([1, 2, 5, 6, 9].map(dayPicture)).toEqual(["day1", "day2", "day5", "day6", "day6"]);
    for (let d = 2; d <= 6; d++) expect(PICTURE_SIZE[dayPicture(d)][1]).toBeGreaterThan(PICTURE_SIZE[dayPicture(d - 1)][1]);
  });

  it("sells a few gems, a heap, and a chest full", () => {
    expect([0, 1, 2].map((i) => gemPicture(i, 3))).toEqual(["gems1", "gems2", "gems3"]);
    expect([0, 1, 2, 3].map((i) => gemPicture(i, 4))).toEqual(["gems1", "gems2", "gems2", "gems3"]);
    // A lone pack is the best on offer.
    expect(gemPicture(0, 1)).toBe("gems3");
  });

  it("seats robots against the computer and people on a shared phone", () => {
    expect(([2, 3, 4] as const).map((n) => whoPicture("ai", n))).toEqual(["bots2", "bots3", "bots4"]);
    expect(whoPicture("pass", 3)).toBe("people3");
  });
});
