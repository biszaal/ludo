/**
 * The die's picture worklet must not build Skia objects it could build once.
 *
 * `picture` is a useDerivedValue that re-records the whole die on every frame
 * any of its shared values moves: ~67 frames of tumble and ~17 frames of settle
 * squash per roll at 120Hz, inside an 8.3ms budget. Every Paint, Path, Shader,
 * MaskFilter or RRect constructed in there is a native allocation repeated on
 * each of those frames, and on 1.1.1 that was enough to make the spin judder on
 * a 120Hz Galaxy while every slower motion in the game stayed smooth.
 *
 * Anything that depends only on the skin and the size belongs in `kit`, built
 * once per skin. This test reads the worklet's source and
 * pins that, because a regression here is invisible in review and on a 60Hz
 * simulator — it only shows up as a feel on the fastest phones.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(fileURLToPath(new URL(`../src/components/${file}`, import.meta.url)), "utf8");

/** The body of the per-frame picture worklet, with line comments removed. */
function pictureWorklet(file = "Dice.tsx"): string {
  const source = read(file);
  const start = source.indexOf("const picture = useDerivedValue(() => {");
  const end = source.indexOf("return rec.finishRecordingAsPicture();", start);
  expect(start, "picture worklet not found — was it renamed?").toBeGreaterThan(-1);
  expect(end, "picture worklet end not found").toBeGreaterThan(start);
  return source.slice(start, end).replace(/\/\/.*$/gm, "");
}

const count = (body: string, needle: string) => body.split(needle).length - 1;

describe.each(["Dice.tsx", "FlatDie.tsx"])("%s picture worklet allocations", (file) => {
  it("builds no paints, paths, shaders or blur filters per frame", () => {
    const body = pictureWorklet(file);
    expect(count(body, "Skia.Paint(")).toBe(0);
    expect(count(body, "Skia.Path.Make(")).toBe(0);
    expect(count(body, "Skia.PathBuilder.")).toBe(0);
    expect(count(body, "Skia.Shader.")).toBe(0);
    expect(count(body, "Skia.MaskFilter.")).toBe(0);
  });

  it("builds no rounded rects per frame", () => {
    expect(count(pictureWorklet(file), "Skia.RRectXY(")).toBe(0);
  });

  it("builds only the two rects that genuinely change every frame", () => {
    // The recording bounds, and one that grows or shrinks as the die moves: the
    // ring a 3D die knocks out of the table, the shadow under a 2D one.
    expect(count(pictureWorklet(file), "Skia.XYWHRect(")).toBe(2);
  });
});

describe("the 3D die", () => {
  it("makes the die itself out of one shader, whatever it is doing", () => {
    // One drawing for the roll and the rest. A second one, for either, is how
    // the die came to change its looks as it landed.
    expect(count(pictureWorklet(), ".makeShaderWithChildren(")).toBe(1);
    expect(count(pictureWorklet(), "kit.die)")).toBe(1);
    expect(count(pictureWorklet(), "Skia.Matrix(")).toBe(1);
  });
});
