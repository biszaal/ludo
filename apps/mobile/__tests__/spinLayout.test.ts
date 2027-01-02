/** The spin window has to fit everything on every screen the game runs on. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LAMPS, spinLayout, WHEEL_AIR } from "../src/lib/spinLayout";
import { HALF } from "../src/render/wheelView";

const SCREENS: [string, number, number, number, number][] = [
  ["small Android", 360, 640, 24, 0],
  ["small Android with buttons", 360, 640, 24, 48],
  ["iPhone SE", 375, 667, 20, 0],
  ["ordinary Android", 412, 915, 32, 24],
  ["iPhone 17", 402, 874, 62, 34],
  ["iPhone Pro Max", 440, 956, 62, 34],
  ["iPad", 820, 1180, 24, 20],
  ["iPad on its side", 1180, 820, 24, 20],
  ["Android tablet on its side", 960, 600, 24, 0],
];

describe("the spin window", () => {
  it.each(SCREENS)("fits on %s", (_name, width, height, top, bottom) => {
    const l = spinLayout(width, height, top, bottom);
    // The rim itself, without the light round it, stays on the screen.
    expect(l.wheel / HALF).toBeLessThanOrEqual(width + 0.01);
    expect(l.wheel).toBeGreaterThanOrEqual(230);
    // Top to bottom, nothing on top of anything else.
    const wheelFrom = l.wheelTop + l.wheel * WHEEL_AIR.top;
    const wheelTo = l.wheelTop + l.wheel * (1 - WHEEL_AIR.bottom);
    expect(l.barTop).toBeGreaterThanOrEqual(top);
    expect(l.titleTop).toBeGreaterThanOrEqual(l.barTop + 44);
    expect(wheelFrom).toBeGreaterThanOrEqual(l.titleTop + (l.tight ? 65 : 79));
    expect(l.lampsTop).toBeGreaterThanOrEqual(wheelTo + 7.9);
    // The lamps, 3 between, and a line of text with room for the tallest letters.
    expect(l.noteTop).toBeGreaterThanOrEqual(l.lampsTop + LAMPS.height * l.lampScale + 3 + l.streakText * 1.5);
    expect(l.streakText).toBeGreaterThanOrEqual(18);
    // The canvas has 28 of empty room at each end; the lamps themselves stay on the screen.
    expect((LAMPS.width - 2 * 12) * l.lampScale).toBeLessThanOrEqual(width);
    expect(l.buttonTop).toBeGreaterThanOrEqual(l.noteTop + l.noteHeight);
    expect(l.buttonTop + l.button + 5).toBeLessThanOrEqual(height - bottom);
    expect(l.buttonSide).toBeGreaterThanOrEqual(0);
  });

  // With one set, an Android 17 emulator showed the Hindi, Nepali and Bengali
  // hints without their last word (the roll line did the same: rollCue.test.ts).
  it("sets no line height, so no language is cut", () => {
    const source = readFileSync(join(__dirname, "../src/components/SpinWindow.tsx"), "utf8");
    expect(source).toContain("minimumFontScale");
    expect(source).not.toMatch(/lineHeight:/);
  });
});
