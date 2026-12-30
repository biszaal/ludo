/** The reward wheel's colours and labels, for every wheel the server deals. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

// 0106's: with a mystery box, an avatar and a dice design.
const sql = readFileSync(join(__dirname, "..", "..", "..", "supabase", "migrations", "0106_spin_item_prizes.sql"), "utf8");
const ITEM_WHEELS = JSON.parse(/'\{spin\}', '(\{[\s\S]*?\})'::jsonb \|\|/.exec(sql)![1]!).itemTables as Record<string, Segment[]>;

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

describe("special prizes", () => {
  const wheels = Object.values(ITEM_WHEELS).flatMap((w) => [w, w.filter((s) => !s.jackpot)]); // jackpots on and off

  it("are pictures without words, inside their wedge", () => {
    expect(wheels).toHaveLength(6);
    for (const w of wheels) {
      expect(w.length).toBeLessThanOrEqual(MAX_WEDGES);
      const items = wedgeLabels(w).filter((l) => l.icon !== "coin" && l.icon !== "gem");
      expect(items.map((l) => l.icon).sort()).toEqual(["avatar", "box", "dice"]);
      for (const l of items) {
        expect(l.text).toBe("");
        expect(l.iconSize).toBeGreaterThan(0.13); // large enough to know at a glance
        expect(l.iconSize).toBeLessThan(l.iconR * Math.sin(Math.PI / w.length));
        expect(l.iconR + l.iconSize).toBeLessThan(0.93); // short of the pegs
      }
    }
  });

  it("leave gold to the top coin prize, and never sit on their neighbour's colour", () => {
    for (const w of wheels) {
      const colors = wedgeColors(w);
      expect(colors.filter((x) => x === TOP_COLOR)).toHaveLength(1);
      expect("item" in w[topWedge(w)]!).toBe(false);
      colors.forEach((x, i) => expect(x).not.toBe(colors[(i + 1) % w.length]));
    }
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
