/**
 * The pawn's colouring, run through the same graphics library the app ships.
 *
 * It is a program the phone compiles, so a typo in it is not a type error: it
 * is a board with no pawns. This compiles it, paints one, and looks at it.
 */

import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { pawnBox } from "../src/render/pawnBox";
import { PAWN_SAMPLES, PAWN_SKSL, linearRGB } from "../src/render/pawnShader";
import { PAWN_LIGHT } from "../src/render/pieceLight";
import { teamColor } from "../src/theme";

/* eslint-disable @typescript-eslint/no-explicit-any */
let CK: any;
const require = createRequire(import.meta.url);

beforeAll(async () => {
  CK = await require("canvaskit-wasm/bin/canvaskit.js")({ locateFile: (f: string) => require.resolve(`canvaskit-wasm/bin/${f}`) });
}, 30_000);

const decode = (png: string) => CK.MakeImageFromEncoded(Buffer.from(png, "base64"));

function paintPawn(color: string, r = 8.9, dpr = 3) {
  const box = pawnBox(r, dpr);
  let problem = "";
  const effect = CK.RuntimeEffect.Make(PAWN_SKSL, (e: string) => (problem = e));
  expect(problem).toBe("");
  const light = decode(PAWN_LIGHT.png).makeShaderOptions(CK.TileMode.Decal, CK.TileMode.Decal, CK.FilterMode.Linear, CK.MipmapMode.None);
  const surface = CK.MakeSurface(box.pxWidth, box.pxHeight);
  const paint = new CK.Paint();
  paint.setShader(
    effect.makeShaderWithChildren([...linearRGB(color), PAWN_LIGHT.w, box.ratio, Math.min(PAWN_SAMPLES, Math.ceil(box.ratio))], [light]),
  );
  surface.getCanvas().drawPaint(paint);
  const data = surface.makeImageSnapshot().readPixels(0, 0, {
    width: box.pxWidth,
    height: box.pxHeight,
    colorType: CK.ColorType.RGBA_8888,
    alphaType: CK.AlphaType.Unpremul,
    colorSpace: CK.ColorSpace.SRGB,
  }) as Uint8Array;
  const at = (x: number, y: number) => {
    // Points from the pawn's spot, as the board places it.
    const px = Math.round((x - box.x) * dpr);
    const py = Math.round((y - box.y) * dpr);
    return [...data.slice((py * box.pxWidth + px) * 4, (py * box.pxWidth + px) * 4 + 4)] as [number, number, number, number];
  };
  return { box, data, at, r };
}

describe("the pawn, painted", () => {
  it("is solid in the middle and clear at the corners", () => {
    const { at, box, r } = paintPawn(teamColor.red);
    expect(at(0, 0)[3]).toBe(255);
    expect(at(0, -1.6 * r)[3]).toBe(255);
    expect(at(box.x + 1, box.y + 1)[3]).toBe(0);
  });

  it("comes out in the team's own colour", () => {
    for (const [name, hex] of Object.entries(teamColor)) {
      const { at, r } = paintPawn(hex);
      const [red, green, blue] = at(0.1 * r, 0);
      const strongest = Math.max(red, green, blue);
      const expected = { red: red, green: green, blue: blue, yellow: red }[name as "red"];
      expect(expected, name).toBe(strongest);
      if (name === "yellow") expect(green).toBeGreaterThan(blue * 1.5);
    }
  });

  it("is lit from the upper left: that side of the head is brighter", () => {
    const { at, r } = paintPawn(teamColor.blue);
    const bright = ([a, b, c]: number[]) => a! + b! + c!;
    expect(bright(at(-0.25 * r, -1.75 * r))).toBeGreaterThan(bright(at(0.4 * r, -1.25 * r)) * 1.3);
  });

  it("has no dark fringe where the piece meets the air", () => {
    // Shrinking the light must not mix the black outside into the rim: a yellow
    // edge that went grey is how that looks.
    const { data, box } = paintPawn("#FFFFFF");
    let faint = 0;
    let darkest = 255;
    for (let i = 0; i < box.pxWidth * box.pxHeight; i++) {
      const alpha = data[i * 4 + 3]!;
      if (alpha < 120 || alpha > 250) continue;
      faint++;
      darkest = Math.min(darkest, data[i * 4]!);
    }
    expect(faint).toBeGreaterThan(20);
    expect(darkest).toBeGreaterThan(60);
  });
});

describe("the pawn's light", () => {
  it("decodes at the size it says", () => {
    const pawn = decode(PAWN_LIGHT.png);
    expect([pawn.width(), pawn.height()]).toEqual([PAWN_LIGHT.w * 2, PAWN_LIGHT.h]);
  });
});
