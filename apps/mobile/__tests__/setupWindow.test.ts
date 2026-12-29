import { describe, expect, it } from "vitest";

import { contentMaxWidth } from "../src/lib/layout";
import { codeRow, setupFit, tileWidth, type SetupInput, type SetupWindow } from "../src/lib/setupWindow";

/** Window size, the status bar and the bottom bar, and the tablet scale. */
const SCREENS = {
  "iPhone SE (1st gen)": { width: 320, height: 568, top: 20, bottom: 0, scale: 1 },
  "iPhone SE (3rd gen)": { width: 375, height: 667, top: 20, bottom: 0, scale: 1 },
  "small Android": { width: 360, height: 640, top: 24, bottom: 0, scale: 1 },
  "iPhone 13 mini": { width: 375, height: 812, top: 50, bottom: 34, scale: 1 },
  "iPhone 15 Pro": { width: 393, height: 852, top: 59, bottom: 34, scale: 1 },
  "iPhone 15 Pro Max": { width: 430, height: 932, top: 62, bottom: 34, scale: 1 },
  "iPad 10.9": { width: 820, height: 1180, top: 24, bottom: 20, scale: 1.3 },
};
type Screen = keyof typeof SCREENS;
const ALL = Object.keys(SCREENS) as Screen[];
const WINDOWS: SetupWindow[] = ["quick", "room", "ai", "pass"];
const fit = (screen: Screen, window: SetupWindow, over: Partial<SetupInput> = {}) =>
  setupFit({ window, modes: window === "ai" ? 3 : 2, broke: false, ...SCREENS[screen], ...over });

describe("setupFit", () => {
  const roomy = ALL.filter((s) => s !== "iPhone SE (1st gen)");

  it.each(roomy.flatMap((s) => WINDOWS.map((w) => [s, w] as const)))("shows all of it on %s: %s", (s, w) => {
    for (const broke of [false, true]) {
      const f = fit(s, w, { broke });
      expect(f.estimate).toBeLessThanOrEqual(f.room);
    }
  });

  it("scrolls on the smallest screen only where it must, and never shrinks the picture past 0.6", () => {
    for (const w of WINDOWS) expect(fit("iPhone SE (1st gen)", w).art).toBeGreaterThanOrEqual(0.6);
    for (const w of ["quick", "ai", "pass"] as const) {
      const f = fit("iPhone SE (1st gen)", w);
      expect(f.estimate).toBeLessThanOrEqual(f.room);
    }
  });

  it("is full size on an ordinary phone and slim on a small one", () => {
    for (const s of ["iPhone 15 Pro", "iPhone 15 Pro Max", "iPad 10.9"] as const)
      for (const w of WINDOWS) expect(fit(s, w)).toMatchObject({ slim: false, art: 1 });
    expect(fit("iPhone SE (3rd gen)", "quick").slim).toBe(true);
  });

  it("makes room for the ad row with a smaller picture, not by scrolling", () => {
    expect(fit("iPhone 15 Pro", "quick", { broke: true })).toMatchObject({ slim: false, art: 0.8 });
    expect(fit("iPhone 15 Pro", "room", { broke: true })).toEqual(fit("iPhone 15 Pro", "room"));
  });

  it("takes no height for the mode row when there is one mode", () => {
    expect(fit("iPhone 15 Pro", "quick", { modes: 1 }).estimate).toBeLessThan(fit("iPhone 15 Pro", "quick").estimate);
  });

  it("grows the tiles on a tablet", () => {
    expect(fit("iPad 10.9", "quick").tile.table).toBeGreaterThan(fit("iPhone 15 Pro", "quick").tile.table);
  });
});

describe("widths", () => {
  it("is the card's width less its padding: the screen less its margins, or the tablet column", () => {
    expect(fit("iPhone 15 Pro", "room").inner).toBe(393 - 2 * 18 - 2 * 16);
    expect(fit("iPad 10.9", "room").inner).toBe(contentMaxWidth("tablet")! - 2 * 16);
  });

  it("keeps the code row inside the narrowest phone, with a Join you can hit", () => {
    for (const s of ALL) {
      const { inner, scale } = { inner: fit(s, "room").inner, scale: SCREENS[s].scale };
      const row = codeRow(inner, scale);
      expect(row.box).toBeGreaterThanOrEqual(34);
      expect(row.join).toBeGreaterThanOrEqual(84);
      expect(row.box * 4 + row.gap * 3 + row.space + row.join).toBeLessThanOrEqual(inner);
    }
  });

  it("splits a row evenly, whatever number of tiles the server sends", () => {
    for (const n of [1, 2, 3, 4, 5]) expect(tileWidth(300, n, 9) * n + 9 * (n - 1)).toBeCloseTo(300);
  });
});
