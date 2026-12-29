/** The reward wheel's colours and labels, for every wheel the server deals. */
import { describe, expect, it } from "vitest";
import type { Segment } from "../src/lib/spin";
import { DIGITS } from "../src/render/wheelDigits";
import { TOP_COLOR, topWedge, wedgeColors, wedgeLabels, wedgePaint } from "../src/render/wheelPaint";
import { MAX_WEDGES } from "../src/render/wheelShader";

const c = (coins: number, jackpot = false): Segment => ({ coins, w: 1, ...(jackpot && { jackpot }) });
const g = (gems: number, jackpot = false): Segment => ({ gems, w: 1, ...(jackpot && { jackpot }) });
// 0093's tables.
const WHEELS = {
  bronze: [c(25), c(50), c(75), c(100), c(150), g(2), c(250), c(500), c(1000), c(10000, true)],
  silver: [c(50), c(75), c(100), c(150), g(2), c(250), c(500), c(1000), c(10000, true), g(100, true)],
  gold: [c(100), c(150), c(200), g(5), c(300), c(500), c(1000), c(10000, true), g(100, true)],
  firstGame: [c(100), c(150), c(200), g(5), c(500)],
};

describe("wedge colours", () => {
  it("give gold to the top coin prize alone, the first of two that tie", () => {
    expect(topWedge(WHEELS.gold)).toBe(7);
    expect(topWedge([c(500), c(100), c(500)])).toBe(0);
    expect(topWedge([g(2), g(100)])).toBe(-1);
    for (const w of Object.values(WHEELS)) expect(wedgeColors(w).filter((x) => x === TOP_COLOR)).toHaveLength(1);
  });

  it("never put one colour on two neighbours, whatever the number of wedges", () => {
    for (let n = 2; n <= MAX_WEDGES; n++)
      for (const w of [Array.from({ length: n }, () => g(1)), Array.from({ length: n }, (_, i) => c(i + 1)), Array.from({ length: n }, (_, i) => c(n - i))]) {
        const colors = wedgeColors(w);
        colors.forEach((x, i) => expect(x).not.toBe(colors[(i + 1) % n]));
      }
  });

  it("reach the shader as three numbers for every wedge it can draw", () => {
    for (const w of Object.values(WHEELS)) expect(wedgePaint(w)).toHaveLength(MAX_WEDGES * 3);
  });
});

describe("wedge labels", () => {
  it("write every amount in full, with digits the wheel has", () => {
    expect(wedgeLabels(WHEELS.gold).map((l) => l.text)).toEqual(["100", "150", "200", "5", "300", "500", "1,000", "10,000", "100"]);
    for (const l of Object.values(WHEELS).flatMap(wedgeLabels)) for (const ch of l.text) expect(DIGITS[ch]).toBeDefined();
  });

  it("fit between the wedge's ribs", () => {
    for (const w of Object.values(WHEELS))
      for (const l of wedgeLabels(w)) {
        const width = ([...l.text].reduce((s, ch) => s + DIGITS[ch]!.advance, 0) / 1000) * l.size;
        expect(width).toBeLessThanOrEqual(2 * l.textR * Math.tan(Math.PI / w.length) * 0.85);
        expect(l.size).toBeGreaterThan(0.09); // still readable
      }
  });

  it("tag the jackpots, and only them", () => {
    expect(wedgeLabels(WHEELS.gold).map((l) => l.tag !== null)).toEqual(WHEELS.gold.map((s) => !!s.jackpot));
    expect(wedgeLabels(WHEELS.gold).map((l) => l.icon)).toEqual(["coin", "coin", "coin", "gem", "coin", "coin", "coin", "coin", "gem"]);
  });
});
