import { describe, expect, it } from "vitest";

import { inRows, panelFit, panelHeight, PANEL_HEAD, PANEL_TOP } from "../src/lib/panel";

/** Window height, safe areas, and the tablet scale. */
const SCREENS: Array<[string, number, number, number, number]> = [
  ["iPhone 13 mini", 812, 50, 34, 1],
  ["iPhone 15 Pro", 852, 59, 34, 1],
  ["iPhone 15 Pro Max", 932, 62, 34, 1],
  ["a usual Android", 800, 32, 24, 1],
  ["iPad 10.9", 1180, 24, 20, 1.3],
];

describe("inRows", () => {
  it("fills rows of three and never leaves one alone", () => {
    expect(inRows(6)).toEqual([3, 3]);
    expect(inRows(5)).toEqual([3, 2]);
    expect(inRows(4)).toEqual([2, 2]);
    expect(inRows(3)).toEqual([3]);
  });
});

describe("panelFit", () => {
  it("has the approved sizes on a normal phone", () => {
    const f = panelFit({ height: 852, scale: 1 });
    expect([f.volume, f.key, f.dice, f.remove]).toEqual([144, 103, 110, 46]);
    expect([f.volumeArt, f.keyArt, f.die]).toEqual([64, 52, 42]);
  });

  it("is slimmer on a short one", () => {
    const f = panelFit({ height: 667, scale: 1 });
    expect([f.volume, f.key, f.dice, f.remove]).toEqual([136, 98, 108, 44]);
    expect([f.volumeArt, f.keyArt]).toEqual([56, 44]);
  });

  it("grows on a tablet", () => {
    const phone = panelFit({ height: 1180, scale: 1 });
    const tablet = panelFit({ height: 1180, scale: 1.3 });
    expect(tablet.key).toBe(Math.round(phone.key * 1.3));
    expect(tablet.keyArt).toBe(Math.round(phone.keyArt * 1.3));
  });

  it.each(SCREENS)("shows everything without scrolling on %s", (_name, height, top, bottom, scale) => {
    const f = panelFit({ height, scale });
    const room = height - top - bottom - PANEL_TOP - PANEL_HEAD * scale;
    expect(panelHeight(f, { keys: 6, doors: 3 })).toBeLessThanOrEqual(room);
  });

  it("counts one more row for a fourth door", () => {
    const f = panelFit({ height: 852, scale: 1 });
    expect(panelHeight(f, { keys: 6, doors: 4 }) - panelHeight(f, { keys: 6, doors: 3 })).toBe(f.key + f.gap);
  });
});
