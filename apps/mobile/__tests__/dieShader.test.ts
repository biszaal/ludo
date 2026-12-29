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
import { DIE_REACH, DIE_SKSL, dieUniforms, SHEET_COLUMNS, SHEET_ROWS, sideTiles } from "../src/render/dieShader";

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
function draw(turn: Turn, top: number | null = 5, polish = 0, tiles = sideTiles(top)) {
  const surface = CK.MakeSurface(SIDE, SIDE);
  const canvas = surface.getCanvas();
  const paint = new CK.Paint();
  paint.setShader(effect.makeShaderWithChildren(dieUniforms(...turn, tiles, HALF, 1, TILE, polish), [sheet]));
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
