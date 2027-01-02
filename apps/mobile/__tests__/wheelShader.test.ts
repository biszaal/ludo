/**
 * The reward wheel's turning face, run through the same graphics library the
 * app ships, and the ready-made pictures round it.
 *
 * The face is a program the phone compiles, so a typo in it is not a type
 * error: it is a rim with a hole in it. This compiles it, paints a small one and
 * looks at it. The wheel's promise is that the wedge under the pointer is the
 * prize the server gave, so that is what most of this checks.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { wheelTarget, type Segment } from "../src/lib/spin";
import { METAL, wedgeColors, wedgePaint } from "../src/render/wheelPaint";
import { WHEEL_SKSL, wheelLooks, wheelUniforms } from "../src/render/wheelShader";
import { BULBS, LIGHTS, projectPolar } from "../src/render/wheelView";

/* eslint-disable @typescript-eslint/no-explicit-any */
let CK: any;
const require = createRequire(import.meta.url);

beforeAll(async () => {
  CK = await require("canvaskit-wasm/bin/canvaskit.js")({ locateFile: (f: string) => require.resolve(`canvaskit-wasm/bin/${f}`) });
}, 30_000);

const SEGMENTS: Segment[] = [
  { coins: 100, w: 1 },
  { gems: 5, w: 1 },
  { coins: 250, w: 1 },
  { coins: 500, w: 1 },
  { gems: 10, w: 1 },
  { coins: 10_000, w: 1, jackpot: true },
];

type RGB = [number, number, number];

/** The face on a stage this many pixels wide, with nothing written on it. */
function paintFace(o: { turn?: number; won?: number; lift?: number; segments?: Segment[]; stage?: number }) {
  const segments = o.segments ?? SEGMENTS;
  const stage = o.stage ?? 140;
  let problem = "";
  const effect = CK.RuntimeEffect.Make(WHEEL_SKSL, (e: string) => (problem = e));
  expect(problem).toBe("");
  const labels = CK.Shader.MakeColor(CK.TRANSPARENT, CK.ColorSpace.SRGB);
  const surface = CK.MakeSurface(stage, stage);
  const paint = new CK.Paint();
  const uniforms = wheelUniforms({
    middle: [stage / 2, stage / 2], stage, side: 64, turn: o.turn ?? 0, count: segments.length, gold: -1,
    won: o.won ?? -1, lift: o.lift ?? 0, glow: 0, look: { x: 0, y: 0, share: 1 }, metal: METAL.gold, paint: wedgePaint(segments),
  });
  expect(uniforms.length).toBe(effect.getUniformFloatCount());
  paint.setShader(effect.makeShaderWithChildren(uniforms, [labels]));
  surface.getCanvas().drawPaint(paint);
  const data = surface.makeImageSnapshot().readPixels(0, 0, {
    width: stage, height: stage, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB,
  }) as Uint8Array;
  surface.delete();
  const pixel = (x: number, y: number) => {
    const i = (Math.round(y * stage) * stage + Math.round(x * stage)) * 4;
    return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!] as const;
  };
  /** The colour a spot on the wheel came out, by distance and angle. */
  const at = (r: number, deg: number): RGB => {
    const s = projectPolar(r, deg, 0.04);
    const [a, b, c] = pixel(s.x, s.y);
    return [a, b, c];
  };
  return { at, pixel };
}

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
/** Which paint a colour is closest to, however light or dark it came out. */
function nearest(c: RGB, colors: string[]): string {
  const unit = (v: RGB) => v.map((x) => x / Math.hypot(...v));
  const dot = (hex: string) => unit(rgb(hex)).reduce((s, x, i) => s + x * unit(c)[i]!, 0);
  return [...new Set(colors)].sort((a, b) => dot(b) - dot(a))[0]!;
}

describe("the wheel's face, painted", () => {
  it("is solid on the face and clear outside it", () => {
    const { at, pixel } = paintFace({});
    expect(Math.max(...at(0.4, 0))).toBeGreaterThan(60);
    const inside = projectPolar(0.5, 120, 0.04);
    expect(pixel(inside.x, inside.y)[3]).toBe(255);
    expect(pixel(0.03, 0.03)[3]).toBe(0);
    expect(pixel(0.97, 0.97)[3]).toBe(0);
  });

  it("puts every wedge in its own colour, clockwise from the top", () => {
    const colors = wedgeColors(SEGMENTS);
    const { at } = paintFace({});
    colors.forEach((c, i) => expect(nearest(at(0.45, i * 60), colors), `wedge ${i}`).toBe(c));
  });

  it("brings the server's prize under the pointer, whichever way it turned", () => {
    const colors = wedgeColors(SEGMENTS);
    for (const dir of [1, -1] as const) {
      for (let i = 0; i < SEGMENTS.length; i++) {
        const turn = wheelTarget(i, SEGMENTS.length, 137, 2, dir);
        const { at } = paintFace({ turn, stage: 90 });
        expect(nearest(at(0.45, 0), colors), `wedge ${i}, ${dir}`).toBe(colors[i]);
      }
    }
  });

  it("draws every wheel size the server can send", () => {
    for (const n of [4, 8, 10, 12]) {
      const segments = Array.from({ length: n }, (_, i) => ({ coins: 10 * (i + 1), w: 1 }));
      const colors = wedgeColors(segments);
      const { at } = paintFace({ segments, stage: 110 });
      colors.forEach((c, i) => expect(nearest(at(0.5, (i * 360) / n), colors), `${n} wedges, wedge ${i}`).toBe(c));
    }
  });

  it("dims every wedge but the one that won", () => {
    const before = paintFace({});
    const after = paintFace({ won: 0, lift: 1 });
    const light = (c: RGB) => c[0] + c[1] + c[2];
    for (const deg of [60, 120, 180, 240, 300]) expect(light(after.at(0.45, deg)), `${deg}`).toBeLessThan(light(before.at(0.45, deg)) * 0.85);
    expect(light(after.at(0.45, 0))).toBeGreaterThan(light(before.at(0.45, 0)) * 0.9);
  });
});

describe("the looks a frame is made of", () => {
  it("add up to one whole picture, centred on the pixel", () => {
    for (const moving of [true, false]) {
      const looks = wheelLooks(moving, 3);
      expect(looks).toHaveLength(moving ? 1 : 4);
      expect(looks.reduce((sum, l) => sum + l.share, 0)).toBe(1);
      for (const side of ["x", "y"] as const) expect(looks.reduce((sum, l) => sum + l[side], 0)).toBeCloseTo(0);
    }
  });

  it("are not a loop in the program, which cheap phones took over a second to build", () => {
    const main = WHEEL_SKSL.slice(WHEEL_SKSL.indexOf("half4 main"));
    expect(main).not.toContain("for (");
    expect(main.match(/look\(/g)).toHaveLength(1);
  });
});

describe("the ready-made pictures", () => {
  const load = (name: string) => CK.MakeImageFromEncoded(readFileSync(join(__dirname, "../assets/images/wheel", `${name}.webp`)));

  it("has a frame, a pointer, bulbs and a tile picture for every metal", () => {
    for (const metal of ["bronze", "silver", "gold"]) {
      for (const part of ["frame", "pointer", "lights", "mini"]) expect(load(`${part}-${metal}`), `${part}-${metal}`).not.toBeNull();
    }
    for (const part of ["mini-muted", "rays", "shade"]) expect(load(part), part).not.toBeNull();
  });

  it("lays the bulbs out as the drawing code reads them", () => {
    const lights = load("lights-gold");
    expect(lights.width() / LIGHTS.across).toBe(lights.height() / Math.ceil(BULBS / LIGHTS.across));
  });

  it("leaves the frame open where the face turns", () => {
    // Hub and wedges are the live part: a frame that covered them would hide it.
    const frame = load("frame-gold");
    const alphaAt = (x: number, y: number) =>
      (frame.readPixels(Math.floor(x * frame.width()), Math.floor(y * frame.height()), {
        width: 1, height: 1, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB,
      }) as Uint8Array)[3]!;
    const rim = projectPolar(0.95, 90, 0.05);
    expect(alphaAt(rim.x, rim.y)).toBeGreaterThan(250);
    for (const deg of [0, 60, 120, 180, 240, 300]) {
      const wedge = projectPolar(0.45, deg, 0.04);
      expect(alphaAt(wedge.x, wedge.y), `${deg}`).toBe(0);
    }
  });
});
