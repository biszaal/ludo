/**
 * The die, drawn by the same graphics library the app ships.
 *
 * It is a program the phone compiles, so a mistake in it is not a type error:
 * it is a die with a hole in it, or no die. This draws one in many positions
 * and checks each pixel against a slow, simple version of the same cube.
 */

import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { cubeFaces, rotateVec, type Vec3 } from "../src/render/dieMath";
import { FACE_ROUND, restPose } from "../src/render/dieRoll";
import { DIE_PROGRAMS, DIE_REACH, DIE_SKSL, dieUniforms, SHEET_COLUMNS, SHEET_ROWS, sideTiles } from "../src/render/dieShader";

/* eslint-disable @typescript-eslint/no-explicit-any */
let CK: any;
let effect: any;
let sheet: any;
const require = createRequire(import.meta.url);
const TILE = 32;
/** One plain colour per tile, so a pixel says which side it belongs to. */
const TILE_RGB = [[250, 60, 60], [60, 250, 60], [60, 60, 250], [250, 250, 60], [250, 60, 250], [60, 250, 250], [130, 130, 130], [0, 0, 0]];

beforeAll(async () => {
  CK = await require("canvaskit-wasm/bin/canvaskit.js")({ locateFile: (f: string) => require.resolve(`canvaskit-wasm/bin/${f}`) });
  let problem = "";
  effect = CK.RuntimeEffect.Make(DIE_SKSL, (e: string) => (problem = e));
  expect(problem).toBe("");
  const surface = CK.MakeSurface(TILE * SHEET_COLUMNS, TILE * SHEET_ROWS);
  TILE_RGB.forEach(([r, g, b], i) => {
    const p = new CK.Paint();
    p.setColor(CK.Color(r, g, b, 1));
    surface.getCanvas().drawRect(CK.XYWHRect((i % SHEET_COLUMNS) * TILE, Math.floor(i / SHEET_COLUMNS) * TILE, TILE, TILE), p);
  });
  sheet = surface.makeImageSnapshot().makeShaderOptions(CK.TileMode.Clamp, CK.TileMode.Clamp, CK.FilterMode.Linear, CK.MipmapMode.None);
}, 30_000);

const HALF = 26;
const SIDE = Math.ceil(HALF * DIE_REACH * 2);

type Turn = [number, number, number];
/** The empty eighth tile, painted black. */
const BLACK = [7, 7, 7, 7, 7, 7];
function draw(turn: Turn, top: number | null = 5, polish = 0, tiles = sideTiles(top), look = { effect, sheet, own: [] as number[] }) {
  const surface = CK.MakeSurface(SIDE, SIDE);
  const canvas = surface.getCanvas();
  const paint = new CK.Paint();
  paint.setShader(look.effect.makeShaderWithChildren(dieUniforms(...turn, tiles, HALF, 1, TILE, polish, look.own), [look.sheet]));
  canvas.translate(SIDE / 2, SIDE / 2);
  canvas.drawPaint(paint);
  const data = surface.makeImageSnapshot().readPixels(0, 0, {
    width: SIDE, height: SIDE, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB,
  }) as Uint8Array;
  surface.delete();
  return (x: number, y: number) => [...data.slice((y * SIDE + x) * 4, (y * SIDE + x) * 4 + 4)] as [number, number, number, number];
}

/** What a straight line into the screen meets, found by walking along it. */
function walk(turn: Turn, px: number, py: number): { side: number; flat: boolean } | null {
  const axes = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }].map((v) => restPose(rotateVec(v, ...turn)));
  const p: Vec3 = { x: (px + 0.5 - SIDE / 2) / HALF, y: (py + 0.5 - SIDE / 2) / HALF, z: -3 };
  while (p.z < 3) {
    const at = axes.map((a) => a.x * p.x + a.y * p.y + a.z * p.z);
    const q = at.map((v) => Math.abs(v) - (1 - FACE_ROUND));
    const d = Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - FACE_ROUND;
    if (d < 0.0005) {
      const k = q.indexOf(Math.max(...q));
      const second = [...q].sort((m, n) => n - m)[1]!;
      // On a rounded edge two sides meet, and which one it is does not matter.
      return { side: q[k]! - second < 0.1 ? -1 : at[k]! > 0 ? k : k + 3, flat: second < -0.02 };
    }
    p.z += d;
  }
  return null;
}

const TURNS: Turn[] = [
  [0, 0, 0],
  // Straight at the eye, or as near as makes no difference: lines run along a
  // side here, which is where this kind of sum divides by nothing.
  [(37 * Math.PI) / 180, 0, 0],
  [Math.PI / 2, 0, 0],
  [0, Math.PI / 2, 0],
  ...Array.from({ length: 20 }, (_, i): Turn => [i * 0.71, -i * 0.43, 0.4 * Math.sin(i)]),
];

describe("the die, drawn", () => {
  it("is the cube it says it is, in every position: no holes, no strays, the right sides", () => {
    for (const turn of TURNS) {
      const at = draw(turn);
      const tiles = sideTiles(5);
      let wrong = 0;
      for (let y = 0; y < SIDE; y++) {
        for (let x = 0; x < SIDE; x++) {
          const [r, g, b, alpha] = at(x, y);
          const hit = walk(turn, x, y);
          const inside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([i, j]) => walk(turn, x + i!, y + j!)).length;
          if (!hit && inside === 0 && alpha > 0) wrong++;
          if (!hit || inside < 4) continue;
          if (alpha !== 255) wrong++;
          if (hit.side < 0) continue;
          // Shade dims a tile's colour but keeps which channels are strong.
          const want = TILE_RGB[tiles[hit.side]!]!;
          const strongest = Math.max(r, g, b);
          [r, g, b].forEach((v, i) => {
            if (v > strongest * 0.7 !== want[i]! > 200) wrong++;
          });
        }
      }
      expect(wrong, `turned by ${turn.map((v) => v.toFixed(2)).join(", ")}`).toBe(0);
    }
  }, 60_000);

  it("shows the rolled number on top once it lies still", () => {
    const top = restPose({ x: 0, y: 0, z: -1 });
    for (let value = 1; value <= 6; value++) {
      const [r, g, b] = draw([0, 0, 0], value)(Math.round(SIDE / 2 + top.x * HALF), Math.round(SIDE / 2 + top.y * HALF));
      expect([r, g, b]).toEqual(TILE_RGB[value - 1]);
    }
  });

  it("wears the same sides as the rest of the game's dice", () => {
    for (let value = 1; value <= 6; value++) for (const turn of [0, 1, 2, 3]) {
      const order = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
      const faces = cubeFaces(value, turn);
      expect(sideTiles(value, turn)).toEqual(order.map(([x, y, z]) => faces.find((f) => f.n.x === x && f.n.y === y && f.n.z === z)!.value - 1));
    }
  });

  it("never shows a number it has not been given", () => {
    const at = draw([1.1, 0.7, 0.2], null);
    const colours = new Set<string>();
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const [r, g, b, alpha] = at(x, y);
      if (alpha === 255) colours.add(Math.max(r, g, b) - Math.min(r, g, b) < 20 ? "grey" : "ink");
    }
    expect([...colours]).toEqual(["grey"]);
  });

  it("never washes out a dot: the shine keeps to the rounded edges", () => {
    for (const turn of TURNS) {
      const at = draw(turn, null, 0.95, BLACK);
      let brightest = 0;
      for (let y = 0; y < SIDE; y += 2) for (let x = 0; x < SIDE; x += 2) {
        if (walk(turn, x, y)?.flat) brightest = Math.max(brightest, at(x, y)[0]);
      }
      expect(brightest, `turned by ${turn.map((v) => v.toFixed(2)).join(", ")}`).toBeLessThan(70);
    }
  }, 60_000);

  it("is lit from above on the left, wherever its sides have got to", () => {
    // The light stays with the table. A white die has to be brighter on its
    // upper left than on its lower right in every position of a roll.
    for (const turn of TURNS.slice(4)) {
      const at = draw(turn, null, 0.8);
      const sum = (part: (x: number, y: number) => boolean) => {
        let total = 0;
        let n = 0;
        for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
          const [r, , , alpha] = at(x, y);
          if (alpha === 255 && part(x - SIDE / 2, y - SIDE / 2)) { total += r; n++; }
        }
        return total / n;
      };
      expect(sum((x, y) => x + y < -14)).toBeGreaterThan(sum((x, y) => x + y > 14) * 1.12);
    }
  });
});

/** A program with a sheet that is `body` all over but for the last tile, which
 *  is `ink`: what a side looks like, and what a mark on it looks like. */
function made(material: "glass" | "metal", body: number[], ink: number[], own: number[] = []) {
  let problem = "";
  const program = CK.RuntimeEffect.Make(DIE_PROGRAMS[material], (e: string) => (problem = e));
  expect(problem).toBe("");
  const surface = CK.MakeSurface(TILE * SHEET_COLUMNS, TILE * SHEET_ROWS);
  const canvas = surface.getCanvas();
  canvas.clear(CK.Color(...body));
  const p = new CK.Paint();
  p.setColor(CK.Color(...ink));
  canvas.drawRect(CK.XYWHRect(3 * TILE, TILE, TILE, TILE), p);
  const picture = surface.makeImageSnapshot().makeShaderOptions(CK.TileMode.Clamp, CK.TileMode.Clamp, CK.FilterMode.Linear, CK.MipmapMode.None);
  return { effect: program, sheet: picture, own };
}
const PLAIN = [0, 0, 0, 0, 0, 0];

/** Where a die in this position is, well inside its outline, and which of those
 *  spots are on a flat side. Worked out once: walking is slow. */
const inside = new Map<Turn, { x: number; y: number; flat: boolean }[]>();
function spots(turn: Turn, at: ReturnType<typeof draw>, flat = false) {
  let found = inside.get(turn);
  if (!found) {
    const grid = new Map<string, ReturnType<typeof walk>>();
    for (let y = 0; y < SIDE; y += 3) for (let x = 0; x < SIDE; x += 3) grid.set(`${x},${y}`, walk(turn, x, y));
    found = [];
    for (let y = 3; y < SIDE - 3; y += 3) for (let x = 3; x < SIDE - 3; x += 3) {
      const hit = grid.get(`${x},${y}`);
      if (hit && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([i, j]) => grid.get(`${x + i!},${y + j!}`))) found.push({ x, y, flat: hit.flat });
    }
    inside.set(turn, found);
  }
  return found.filter((s) => !flat || s.flat).map((s) => at(s.x, s.y));
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe("a glass die", () => {
  const ice = () => made("glass", [0, 0, 0, 0], [255, 255, 255, 1], [42, 134, 234, 210, 238, 255].map((v) => v / 255));

  it("lets the table through everywhere, and has no holes", () => {
    const look = ice();
    for (const turn of TURNS) {
      const alphas = spots(turn, draw(turn, null, 0.95, PLAIN, look)).map(([, , , a]) => a / 255);
      expect(Math.min(...alphas)).toBeGreaterThan(0.25);
      expect(mean(alphas)).toBeLessThan(0.86);
    }
  }, 60_000);

  it("is ice on any table, never grey", () => {
    // It once was one half-clear side shaded towards black, and on the shop's
    // dark plate that is a grey block.
    const look = ice();
    for (const [name, under] of [["shop", [30, 33, 39]], ["wood", [74, 53, 32]]] as const) {
      for (const turn of TURNS) {
        const seen = spots(turn, draw(turn, null, 0.95, PLAIN, look)).map(([r, g, b, a]) => [r, g, b].map((v, i) => (v * a) / 255 + under[i]! * (1 - a / 255)));
        const [r, , b] = [0, 1, 2].map((i) => mean(seen.map((c) => c[i]!)));
        expect(b! - r!, `${name}, turned by ${turn.map((v) => v.toFixed(2)).join(", ")}`).toBeGreaterThan(45);
      }
    }
  }, 60_000);

  it("keeps its numbers white, in the light and in the shade", () => {
    const look = ice();
    for (const turn of TURNS) {
      for (const [r, , b, a] of spots(turn, draw(turn, null, 0, BLACK, look), true)) {
        expect(a).toBe(255);
        expect(Math.min(r, b)).toBeGreaterThan(225);
      }
    }
  }, 60_000);
});

describe("a gold die", () => {
  const gold = () => made("metal", [255, 199, 31, 1], [74, 42, 0, 1]);

  it("is gold on every side: never olive, never grey", () => {
    const look = gold();
    for (const turn of TURNS) {
      for (const [r, g, b, a] of spots(turn, draw(turn, null, 0, PLAIN, look))) {
        expect(a).toBe(255);
        expect(r).toBeGreaterThanOrEqual(g); // more green than red is olive
        expect(r - b).toBeGreaterThan(20);
      }
    }
  }, 60_000);

  // The solid die's shine is a small white dot: 1 to 3% of what you see.
  it("shines in every position: a gleam across it, not a dot", () => {
    const look = gold();
    for (const turn of TURNS) {
      const blues = spots(turn, draw(turn, null, 0.95, PLAIN, look)).map(([, , b]) => b).sort((x, y) => x - y);
      const body = blues[Math.floor(blues.length / 2)]!;
      expect(blues.filter((b) => b > body + 40).length / blues.length).toBeGreaterThan(0.05);
    }
  }, 60_000);

  it("shines yellow: the brightest spot is still gold, not white", () => {
    const look = gold();
    for (const turn of TURNS) {
      for (const [r, , b] of spots(turn, draw(turn, null, 0.95, PLAIN, look))) expect(r - b).toBeGreaterThan(60);
    }
  }, 60_000);

  it("keeps its numbers dark under the shine", () => {
    const look = gold();
    for (const turn of TURNS) {
      const reds = spots(turn, draw(turn, null, 0.95, BLACK, look), true).map(([r]) => r);
      expect(Math.max(...reds)).toBeLessThan(120);
    }
  }, 60_000);
});
