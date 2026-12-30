/**
 * The writing on the reward wheel, as one picture laid over its face: each
 * wedge's amount with its coin or gem, or the picture of a special prize, and the
 * "Very rare" tag. Drawn once per wheel
 * into ordinary memory; the live face bends and lights it with everything else.
 */

import {
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TextAlign,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkPaint,
  type SkShader,
} from "@shopify/react-native-skia";
import type { Segment, WedgeItem } from "../lib/spin";
import { DIGIT_HEIGHT, DIGITS } from "./wheelDigits";
import { wedgeLabels, type WedgeLabel } from "./wheelPaint";

/** The picture's widest side, in pixels: every phone can take it. */
const MAX_SIDE = 1024;

const fill = (color: string): SkPaint => {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
};
const line = (color: string, width: number): SkPaint => {
  const p = fill(color);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setStrokeJoin(StrokeJoin.Round);
  p.setStrokeCap(StrokeCap.Round);
  return p;
};
/** Top to bottom, from y0 to y1. */
const fade = (y0: number, y1: number, from: string, to: string): SkPaint => {
  const p = fill(from);
  p.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: y0 }, { x: 0, y: y1 }, [Skia.Color(from), Skia.Color(to)], null, TileMode.Clamp));
  return p;
};
const shape = (points: readonly (readonly [number, number])[]) =>
  Skia.Path.MakeFromSVGString(`M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`);
const STAR = shape(Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 - Math.PI / 2;
  const r = i % 2 ? 0.48 : 1;
  return [r * Math.cos(a), r * Math.sin(a)] as const;
}));

function star(canvas: SkCanvas, y: number, r: number, color: string): void {
  if (!STAR) return;
  canvas.save();
  canvas.translate(0, y);
  canvas.scale(r, r);
  canvas.drawPath(STAR, fill(color));
  canvas.drawPath(STAR, line(color, 0.16));
  canvas.restore();
}

/** A coin of radius 1 about (0, 0). */
export function drawCoin(canvas: SkCanvas): void {
  canvas.drawCircle(0, 0.16, 1, fill("#8A4B00"));
  canvas.drawCircle(0, 0, 1, fade(-1, 1, "#FFE27A", "#E08A00"));
  canvas.drawCircle(0, 0, 0.78, fade(-1, 1, "#D98200", "#FFD24A"));
  canvas.drawCircle(0, 0.03, 0.72, fade(-0.7, 0.7, "#FFD23A", "#FFAE0A"));
  star(canvas, 0.05, 0.46, "#C97600");
  star(canvas, -0.02, 0.46, "#FFF1B0");
  const glint = line("rgba(255,255,255,0.75)", 0.12);
  canvas.drawArc(Skia.XYWHRect(-0.88, -0.88, 1.76, 1.76), -149, 49, false, glint);
}

const P = { a: [-0.52, -0.78], b: [0.52, -0.78], c: [1, -0.18], d: [-1, -0.18], e: [0, 0.96], f: [-0.36, -0.18], g: [0.36, -0.18], h: [0, -0.78] } as const;
const FACETS = [
  [[P.a, P.d, P.f], "#7C6BFF"], [[P.a, P.h, P.f], "#C9BEFF"], [[P.h, P.g, P.f], "#A394FF"], [[P.h, P.b, P.g], "#DAD2FF"],
  [[P.b, P.c, P.g], "#8E7DFF"], [[P.d, P.f, P.e], "#4B36D8"], [[P.f, P.g, P.e], "#7A66FF"], [[P.g, P.c, P.e], "#3A27B8"],
] as const;

/** A cut gem of radius 1 about (0, 0). */
export function drawGem(canvas: SkCanvas): void {
  for (const [points, color] of FACETS) {
    const path = shape(points);
    if (!path) continue;
    canvas.drawPath(path, fill(color));
    canvas.drawPath(path, line(color, 0.03)); // closes the hairline between two facets
  }
  const outline = shape([P.a, P.b, P.c, P.e, P.d]);
  if (outline) canvas.drawPath(outline, line("#EDE9FF", 0.1));
}

/** The amount, its middle at (0, y). */
function amount(canvas: SkCanvas, l: WedgeLabel, y: number): void {
  const k = l.size / 1000;
  const digits = [...l.text].flatMap((c) => DIGITS[c] ?? []);
  const wide = digits.reduce((w, d) => w + d.advance, 0);
  const edge = line(l.edge, 240);
  const ink = fill(l.ink);
  // All the edges first, so that no digit's edge covers its neighbour.
  for (const [paint, drop] of [[edge, l.size * 0.05], [ink, 0]] as const) {
    canvas.save();
    canvas.translate((-wide * k) / 2, y + (DIGIT_HEIGHT * k) / 2 + drop);
    canvas.scale(k, k);
    for (const d of digits) {
      const path = Skia.Path.MakeFromSVGString(d.path);
      if (path) canvas.drawPath(path, paint);
      canvas.translate(d.advance, 0);
    }
    canvas.restore();
  }
}

/** The tag in the player's language, in the phone's own letters. A phone that
 *  cannot set them still marks the prize, with three stars. */
function tag(canvas: SkCanvas, t: NonNullable<WedgeLabel["tag"]>, words: string, unit: number): void {
  // Letters are laid out in pixels: type set at a size below 1 loses its shape.
  const px = (v: number) => v * unit;
  canvas.save();
  canvas.translate(0, -t.r);
  canvas.scale(1 / unit, 1 / unit);
  const pill = (width: number) => {
    const box = Skia.RRectXY(Skia.XYWHRect(-width / 2, -px(t.height) / 2, width, px(t.height)), px(t.height) / 2, px(t.height) / 2);
    canvas.drawRRect(box, fill("#1B1040"));
    canvas.drawRRect(box, line("#FFD45C", px(0.008)));
  };
  try {
    const set = (size: number) => {
      const builder = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Center, maxLines: 1 });
      builder.pushStyle({ color: Skia.Color("#FFE9A6"), fontSize: size, fontStyle: { weight: 700 } });
      const p = builder.addText(words).pop().build();
      p.layout(px(2));
      return p;
    };
    const room = px(t.width - 0.05);
    let p = set(px(0.062));
    if (p.getLongestLine() > room) p = set(px(0.062) * (room / p.getLongestLine()) * 0.98);
    pill(Math.min(px(t.width), p.getLongestLine() + px(0.05)));
    p.paint(canvas, -px(1), -p.getHeight() / 2);
  } catch {
    pill(px(0.26));
    for (const x of [-0.07, 0, 0.07]) {
      canvas.save();
      canvas.translate(px(x), 0);
      star(canvas, 0, px(0.024), "#FFE9A6");
      canvas.restore();
    }
  }
  canvas.restore();
}

export interface WheelLabels {
  shader: SkShader;
  /** The picture's width in its own pixels. */
  side: number;
}

let last: { key: string; made: WheelLabels | null } | null = null;

/** The special prizes' pictures (scripts/prize3d), once the phone has read them. */
export type PrizePictures = Partial<Record<WedgeItem, SkImage>>;

/** The picture for these prizes, `pixels` across at most. Null only if the
 *  phone has no memory for it. A special prize without its picture is left blank. */
export function wheelLabels(segments: readonly Segment[], veryRare: string, pixels: number, prizes: PrizePictures = {}): WheelLabels | null {
  const side = Math.min(MAX_SIDE, Math.ceil(pixels));
  const key = JSON.stringify([segments, veryRare, side, Object.keys(prizes)]);
  if (last?.key === key) return last.made;
  const surface = Skia.Surface.Make(side, side);
  let made: WheelLabels | null = null;
  if (surface) {
    const canvas = surface.getCanvas();
    const unit = side / 2;
    canvas.translate(unit, unit);
    canvas.scale(unit, unit);
    wedgeLabels(segments).forEach((l) => {
      if (l.text) amount(canvas, l, -l.textR);
      canvas.save();
      canvas.translate(0, -l.iconR);
      canvas.scale(l.iconSize, l.iconSize);
      if (l.icon === "gem") drawGem(canvas);
      else if (l.icon === "coin") drawCoin(canvas);
      else {
        const image = prizes[l.icon];
        if (image) canvas.drawImageRectOptions(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(-1, -1, 2, 2), FilterMode.Linear, MipmapMode.Linear, fill("#FFFFFF"));
      }
      canvas.restore();
      if (l.tag) tag(canvas, l.tag, veryRare, unit);
      canvas.rotate(360 / segments.length, 0, 0);
    });
    surface.flush();
    const image = surface.makeImageSnapshot();
    made = { side, shader: image.makeShaderOptions(TileMode.Decal, TileMode.Decal, FilterMode.Linear, MipmapMode.None) };
  }
  last = { key, made };
  return made;
}

let coin: SkImage | null = null;
let gem: SkImage | null = null;
/** One coin or gem, 1.2 radii to each edge of a square picture. */
export function pieceImage(kind: "coin" | "gem"): SkImage | null {
  const had = kind === "coin" ? coin : gem;
  if (had) return had;
  const side = 96;
  const surface = Skia.Surface.Make(side, side);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  canvas.translate(side / 2, side / 2);
  canvas.scale(side / 2.4, side / 2.4);
  (kind === "coin" ? drawCoin : drawGem)(canvas);
  surface.flush();
  const image = surface.makeImageSnapshot();
  if (kind === "coin") coin = image;
  else gem = image;
  return image;
}
